//! Ventana del programa: QR, enlace y estado, dibujados con GDI (la API grafica de Windows).
//!
//! Sin navegador ni librerias graficas: la ventana solo se redibuja cuando cambia algo
//! (se conecta el telefono, aparece o desaparece el cliente), asi que en reposo no gasta nada.

use std::ffi::c_void;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, AtomicPtr, AtomicU8, Ordering};
use std::sync::{Mutex, OnceLock};

use windows_sys::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows_sys::Win32::UI::HiDpi::{GetDpiForSystem, SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_SYSTEM_AWARE};
use windows_sys::Win32::UI::WindowsAndMessaging::*;

// ---- Colores (los mismos que la web) ----
const fn rgb(r: u8, g: u8, b: u8) -> COLORREF {
    r as u32 | (g as u32) << 8 | (b as u32) << 16
}
const ABYSS: COLORREF = rgb(6, 22, 29);
const DEEP: COLORREF = rgb(11, 37, 48);
const LINE: COLORREF = rgb(42, 90, 105);
const PARCH: COLORREF = rgb(242, 235, 219);
const MUTE: COLORREF = rgb(147, 173, 177);
const GOLD: COLORREF = rgb(220, 177, 90);
const GOLD_INK: COLORREF = rgb(36, 26, 4);
const HEX: COLORREF = rgb(95, 224, 234);
const BAN: COLORREF = rgb(240, 116, 97);

// ---- Medidas, en pixeles logicos (se escalan segun la pantalla) ----
const W: i32 = 720;
const H: i32 = 382;
const QR: (i32, i32, i32) = (28, 28, 300); // x, y, lado del panel del QR
const COL: i32 = 356; // inicio de la columna derecha
const COL_W: i32 = W - COL - 28;
const BUTTON: (i32, i32, i32, i32) = (COL, 206, 204, 44); // "Copiar enlace"
const ROTATE_BUTTON: (i32, i32, i32, i32) = (COL + 212, 206, COL_W - 212, 44); // "Nuevo enlace"
// Selector de modo, a la derecha del titulo
const WIFI_TAB: (i32, i32, i32, i32) = (W - 28 - 146, 33, 62, 28);
const INTERNET_TAB: (i32, i32, i32, i32) = (W - 28 - 80, 33, 80, 28);

// Confirmacion de "Nuevo enlace"
const PANEL: (i32, i32, i32, i32) = (110, 46, 500, 264);
const CANCEL_BUTTON: (i32, i32, i32, i32) = (138, 238, 150, 44);
const CONFIRM_BUTTON: (i32, i32, i32, i32) = (296, 238, 286, 44);

const DISPLAY: &str = "Bahnschrift SemiBold Condensed"; // viene con Windows; parecida a la de la web
const BODY: &str = "Segoe UI";
const MONO: &str = "Consolas";

// ---- Estado que se muestra ----
static URL: Mutex<String> = Mutex::new(String::new());
static CODE: Mutex<(usize, Vec<bool>)> = Mutex::new((0, Vec::new())); // lado del QR y sus modulos oscuros
static LINKS: Mutex<(String, String)> = Mutex::new((String::new(), String::new())); // enlace de Wi-Fi y de Internet
static HOOKS: OnceLock<Hooks> = OnceLock::new();
static INTERNET: AtomicBool = AtomicBool::new(false); // modo que se esta mostrando
static RELAY: AtomicBool = AtomicBool::new(false); // conectado al servidor puente

/// Lo que la ventana le pide al resto del programa.
pub struct Hooks {
    /// Genera enlaces nuevos (Wi-Fi, Internet) e invalida los anteriores.
    pub rotate: Box<dyn Fn() -> (String, String) + Send + Sync>,
    /// Activa o desactiva el modo Internet.
    pub set_internet: Box<dyn Fn(bool) + Send + Sync>,
}
static WINDOW: AtomicPtr<c_void> = AtomicPtr::new(null_mut());
static LEAGUE: AtomicU8 = AtomicU8::new(0); // 0 = buscando, 1 = detectado, 2 = no esta abierto
static PHONE: AtomicBool = AtomicBool::new(false);
static COPIED: AtomicBool = AtomicBool::new(false);
static CONFIRM: AtomicBool = AtomicBool::new(false); // se esta preguntando si crear un enlace nuevo

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn redraw() {
    let hwnd = WINDOW.load(Ordering::Relaxed);
    if !hwnd.is_null() {
        unsafe { InvalidateRect(hwnd, null(), 0) };
    }
}

/// El cliente de League se ha detectado (true) o no esta abierto (false).
pub fn set_league(found: bool) {
    let state = if found { 1 } else { 2 };
    if LEAGUE.swap(state, Ordering::Relaxed) != state {
        redraw();
    }
}

/// El programa esta conectado (o no) al servidor puente del modo Internet.
pub fn set_relay(connected: bool) {
    if RELAY.swap(connected, Ordering::Relaxed) != connected {
        redraw();
    }
}

/// Un telefono ha entrado con el token correcto.
pub fn phone_connected() {
    if !PHONE.swap(true, Ordering::Relaxed) {
        redraw();
    }
}

/// Error que impide arrancar: se muestra en un cuadro de dialogo.
pub fn fatal(msg: &str) {
    unsafe { MessageBoxW(null_mut(), wide(msg).as_ptr(), wide("LoL Remote").as_ptr(), MB_OK | MB_ICONERROR) };
}

/// Pone en pantalla el enlace y el QR del modo elegido.
fn show_mode() {
    let links = LINKS.lock().unwrap().clone();
    set_url(if INTERNET.load(Ordering::Relaxed) { &links.1 } else { &links.0 });
}

fn set_url(url: &str) {
    *URL.lock().unwrap() = url.to_string();
    if let Ok(code) = qrcode::QrCode::new(url.as_bytes()) {
        let dark = code.to_colors().into_iter().map(|c| c == qrcode::Color::Dark).collect();
        *CODE.lock().unwrap() = (code.width(), dark);
    }
}

// ---------------------------------------------------------------- Dibujo

struct Painter {
    hdc: HDC,
    scale: f32,
}

impl Painter {
    fn px(&self, v: i32) -> i32 {
        (v as f32 * self.scale).round() as i32
    }

    unsafe fn polygon(&self, points: &[(i32, i32)], fill: COLORREF, edge: COLORREF) {
        let pts: Vec<POINT> = points.iter().map(|&(x, y)| POINT { x: self.px(x), y: self.px(y) }).collect();
        let brush = CreateSolidBrush(fill);
        let pen = CreatePen(PS_SOLID, self.px(1).max(1), edge);
        let old_brush = SelectObject(self.hdc, brush);
        let old_pen = SelectObject(self.hdc, pen);
        Polygon(self.hdc, pts.as_ptr(), pts.len() as i32);
        SelectObject(self.hdc, old_brush);
        SelectObject(self.hdc, old_pen);
        DeleteObject(brush);
        DeleteObject(pen);
    }

    /// Rectangulo con dos esquinas cortadas: el marco de la app.
    unsafe fn chamfer(&self, (x, y, w, h): (i32, i32, i32, i32), cut: i32, fill: COLORREF, edge: COLORREF) {
        let (r, b) = (x + w, y + h);
        self.polygon(&[(x + cut, y), (r, y), (r, b - cut), (r - cut, b), (x, b), (x, y + cut)], fill, edge);
    }

    unsafe fn diamond(&self, cx: i32, cy: i32, r: i32, color: COLORREF) {
        self.polygon(&[(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], color, color);
    }

    unsafe fn text(&self, s: &str, (x, y, w, h): (i32, i32, i32, i32), face: &str, size: i32, weight: i32, color: COLORREF, format: u32) {
        let font = CreateFontW(-self.px(size), 0, 0, 0, weight, 0, 0, 0, 1, 0, 0, 5, 0, wide(face).as_ptr());
        let old = SelectObject(self.hdc, font);
        SetBkMode(self.hdc, TRANSPARENT as _);
        SetTextColor(self.hdc, color);
        let mut rect = RECT { left: self.px(x), top: self.px(y), right: self.px(x + w), bottom: self.px(y + h) };
        let text = wide(s);
        DrawTextW(self.hdc, text.as_ptr(), -1, &mut rect, format | DT_NOPREFIX);
        SelectObject(self.hdc, old);
        DeleteObject(font);
    }

    unsafe fn qr(&self) {
        let (x, y, side) = QR;
        self.chamfer((x, y, side, side), 16, PARCH, PARCH);
        let code = CODE.lock().unwrap();
        let (n, dark) = (code.0 as i32, &code.1);
        if n == 0 {
            return;
        }
        // Modulos de tamaño entero (en pixeles reales) para que los bordes queden nitidos.
        // Se reservan 4 modulos de margen por lado, que es lo que pide el estandar para leerlo bien.
        let module = (self.px(side) / (n + 8)).max(1);
        let origin_x = self.px(x) + (self.px(side) - module * n) / 2;
        let origin_y = self.px(y) + (self.px(side) - module * n) / 2;
        let brush = CreateSolidBrush(ABYSS);
        for (i, _) in dark.iter().enumerate().filter(|(_, d)| **d) {
            let (col, row) = (i as i32 % n, i as i32 / n);
            let left = origin_x + col * module;
            let top = origin_y + row * module;
            FillRect(self.hdc, &RECT { left, top, right: left + module, bottom: top + module }, brush);
        }
        DeleteObject(brush);
    }

    unsafe fn status(&self, y: i32, color: COLORREF, label: &str) {
        self.diamond(COL + 6, y + 10, 5, color);
        self.text(label, (COL + 22, y, COL_W - 22, 22), BODY, 15, 400, if color == MUTE { MUTE } else { PARCH }, DT_SINGLELINE | DT_VCENTER);
    }

    /// Pantalla de confirmacion de "Nuevo enlace": sustituye al contenido mientras esta abierta.
    unsafe fn confirm(&self) {
        self.chamfer(PANEL, 16, DEEP, GOLD);
        let (x, y, w, _) = PANEL;
        self.text("¿Crear un enlace nuevo?", (x + 28, y + 22, w - 56, 40), DISPLAY, 32, 600, PARCH, DT_SINGLELINE | DT_VCENTER);
        self.text(
            "El enlace y el código QR actuales dejarán de funcionar. Hazlo si crees que alguien más los ha visto.\n\n\
             Después tendrás que volver a escanear el código con tu teléfono.",
            (x + 28, y + 72, w - 56, 90),
            BODY,
            15,
            400,
            PARCH,
            DT_WORDBREAK,
        );
        self.chamfer(CANCEL_BUTTON, 10, DEEP, LINE);
        self.text("Cancelar", CANCEL_BUTTON, DISPLAY, 21, 600, MUTE, DT_SINGLELINE | DT_VCENTER | DT_CENTER);
        self.chamfer(CONFIRM_BUTTON, 10, GOLD, GOLD);
        self.text("Crear enlace nuevo", CONFIRM_BUTTON, DISPLAY, 23, 600, GOLD_INK, DT_SINGLELINE | DT_VCENTER | DT_CENTER);
    }

    unsafe fn paint(&self) {
        let brush = CreateSolidBrush(ABYSS);
        FillRect(self.hdc, &RECT { left: 0, top: 0, right: self.px(W), bottom: self.px(H) }, brush);
        DeleteObject(brush);

        if CONFIRM.load(Ordering::Relaxed) {
            return self.confirm();
        }

        self.qr();

        // Cabecera
        self.diamond(COL + 8, 46, 8, HEX);
        self.text("LoL Remote", (COL + 26, 24, COL_W, 44), DISPLAY, 36, 600, GOLD, DT_SINGLELINE | DT_VCENTER);
        self.polygon(&[(COL, 76), (COL + COL_W, 76), (COL + COL_W, 77), (COL, 77)], LINE, LINE);
        // Selector de modo: el activo va en oro.
        let internet = INTERNET.load(Ordering::Relaxed);
        for (rect, label, on) in [(WIFI_TAB, "Wi-Fi", !internet), (INTERNET_TAB, "Internet", internet)] {
            self.chamfer(rect, 6, if on { DEEP } else { ABYSS }, if on { GOLD } else { LINE });
            self.text(label, rect, BODY, 13, 600, if on { GOLD } else { MUTE }, DT_SINGLELINE | DT_VCENTER | DT_CENTER);
        }
        self.text(
            if internet {
                "Escanea el código con tu teléfono. Funciona desde cualquier red, también con datos móviles."
            } else {
                "Escanea el código con tu teléfono, conectado a la misma red Wi-Fi que este PC."
            },
            (COL, 90, COL_W, 44),
            BODY,
            15,
            400,
            PARCH,
            DT_WORDBREAK,
        );

        // Enlace y boton de copiar
        self.chamfer((COL, 150, COL_W, 40), 8, DEEP, LINE);
        let url = URL.lock().unwrap().clone();
        self.text(&url, (COL + 14, 150, COL_W - 28, 40), MONO, 14, 400, HEX, DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);
        self.chamfer(BUTTON, 10, GOLD, GOLD);
        let label = if COPIED.load(Ordering::Relaxed) { "Enlace copiado" } else { "Copiar enlace" };
        self.text(label, BUTTON, DISPLAY, 23, 600, GOLD_INK, DT_SINGLELINE | DT_VCENTER | DT_CENTER);
        self.chamfer(ROTATE_BUTTON, 10, ABYSS, LINE);
        self.text("Nuevo enlace", ROTATE_BUTTON, DISPLAY, 21, 600, PARCH, DT_SINGLELINE | DT_VCENTER | DT_CENTER);

        // Estado
        match LEAGUE.load(Ordering::Relaxed) {
            1 => self.status(268, HEX, "Cliente de League detectado"),
            2 => self.status(268, BAN, "Abre League of Legends en este PC"),
            _ => self.status(268, MUTE, "Buscando el cliente de League…"),
        }
        if PHONE.load(Ordering::Relaxed) {
            self.status(294, HEX, "Teléfono conectado");
        } else {
            self.status(294, MUTE, "Esperando al teléfono…");
        }
        if !internet {
            self.status(320, MUTE, "Solo en tu red: no se conecta a internet");
        } else if RELAY.load(Ordering::Relaxed) {
            self.status(320, HEX, "Servidor conectado, con cifrado");
        } else {
            self.status(320, BAN, "Conectando con el servidor…");
        }
        self.text("Puedes minimizar esta ventana. Ciérrala para salir.", (COL, 352, COL_W, 18), BODY, 12, 400, MUTE, DT_SINGLELINE);
    }
}

// ---------------------------------------------------------------- Ventana

fn scale() -> f32 {
    unsafe { GetDpiForSystem() as f32 / 96.0 }
}

unsafe fn copy_url(hwnd: HWND) {
    let text = wide(&URL.lock().unwrap());
    if OpenClipboard(hwnd) == 0 {
        return;
    }
    EmptyClipboard();
    let mem = GlobalAlloc(GMEM_MOVEABLE, text.len() * 2);
    if !mem.is_null() {
        let dst = GlobalLock(mem) as *mut u16;
        if !dst.is_null() {
            std::ptr::copy_nonoverlapping(text.as_ptr(), dst, text.len());
            GlobalUnlock(mem);
            SetClipboardData(13 /* CF_UNICODETEXT */, mem);
        }
    }
    CloseClipboard();
    COPIED.store(true, Ordering::Relaxed);
    SetTimer(hwnd, 1, 1600, None); // vuelve a "Copiar enlace" pasado un momento
    InvalidateRect(hwnd, null(), 0);
}

/// Abre o cierra la pantalla de confirmacion.
unsafe fn ask_rotate(hwnd: HWND, open: bool) {
    CONFIRM.store(open, Ordering::Relaxed);
    InvalidateRect(hwnd, null(), 0);
}

/// Cambia el token: el enlace y el QR anteriores dejan de funcionar.
unsafe fn rotate_url(hwnd: HWND) {
    if let Some(hooks) = HOOKS.get() {
        *LINKS.lock().unwrap() = (hooks.rotate)();
        show_mode();
        PHONE.store(false, Ordering::Relaxed);
    }
    ask_rotate(hwnd, false);
}

fn over(lparam: LPARAM, (bx, by, bw, bh): (i32, i32, i32, i32)) -> bool {
    let s = scale();
    let x = ((lparam & 0xffff) as i16) as f32 / s;
    let y = (((lparam >> 16) & 0xffff) as i16) as f32 / s;
    x >= bx as f32 && x < (bx + bw) as f32 && y >= by as f32 && y < (by + bh) as f32
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_PAINT => {
            // Se dibuja en memoria y se copia de golpe, para que no parpadee.
            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let screen = BeginPaint(hwnd, &mut ps);
            let s = scale();
            let (w, h) = ((W as f32 * s).round() as i32, (H as f32 * s).round() as i32);
            let mem = CreateCompatibleDC(screen);
            let bitmap = CreateCompatibleBitmap(screen, w, h);
            let old = SelectObject(mem, bitmap);
            Painter { hdc: mem, scale: s }.paint();
            BitBlt(screen, 0, 0, w, h, mem, 0, 0, SRCCOPY);
            SelectObject(mem, old);
            DeleteObject(bitmap);
            DeleteDC(mem);
            EndPaint(hwnd, &ps);
            0
        }
        WM_ERASEBKGND => 1,
        WM_LBUTTONUP => {
            if CONFIRM.load(Ordering::Relaxed) {
                if over(lparam, CONFIRM_BUTTON) {
                    rotate_url(hwnd);
                } else if over(lparam, CANCEL_BUTTON) {
                    ask_rotate(hwnd, false);
                }
            } else if over(lparam, BUTTON) {
                copy_url(hwnd);
            } else if over(lparam, ROTATE_BUTTON) {
                ask_rotate(hwnd, true);
            } else if over(lparam, WIFI_TAB) || over(lparam, INTERNET_TAB) {
                let internet = over(lparam, INTERNET_TAB);
                if INTERNET.swap(internet, Ordering::Relaxed) != internet {
                    if let Some(hooks) = HOOKS.get() {
                        (hooks.set_internet)(internet);
                    }
                    show_mode();
                    PHONE.store(false, Ordering::Relaxed);
                    InvalidateRect(hwnd, null(), 0);
                }
            }
            0
        }
        WM_KEYDOWN => {
            // Esc cancela la confirmacion.
            if wparam == 0x1b && CONFIRM.load(Ordering::Relaxed) {
                ask_rotate(hwnd, false);
            }
            0
        }
        WM_MOUSEMOVE => {
            let (a, b) = if CONFIRM.load(Ordering::Relaxed) { (CONFIRM_BUTTON, CANCEL_BUTTON) } else { (BUTTON, ROTATE_BUTTON) };
            let tabs = !CONFIRM.load(Ordering::Relaxed) && (over(lparam, WIFI_TAB) || over(lparam, INTERNET_TAB));
            let cursor = if tabs || over(lparam, a) || over(lparam, b) { IDC_HAND } else { IDC_ARROW };
            SetCursor(LoadCursorW(null_mut(), cursor));
            0
        }
        WM_TIMER => {
            KillTimer(hwnd, 1);
            COPIED.store(false, Ordering::Relaxed);
            InvalidateRect(hwnd, null(), 0);
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

/// Abre la ventana y atiende sus mensajes hasta que el usuario la cierra.
pub fn run(wifi_url: &str, internet_url: &str, internet: bool, hooks: Hooks) {
    *LINKS.lock().unwrap() = (wifi_url.to_string(), internet_url.to_string());
    INTERNET.store(internet, Ordering::Relaxed);
    show_mode();
    let _ = HOOKS.set(hooks);
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_SYSTEM_AWARE);
        let instance = GetModuleHandleW(null());
        let class = wide("LolRemoteWindow");
        let icon = LoadIconW(instance, 1 as _); // el icono incrustado por build.rs
        let wc = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(wndproc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: instance,
            hIcon: icon,
            hCursor: null_mut(),
            hbrBackground: null_mut(),
            lpszMenuName: null(),
            lpszClassName: class.as_ptr(),
        };
        RegisterClassW(&wc);

        // Tamaño fijo, centrada en la pantalla.
        let s = scale();
        let style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
        let mut rect = RECT { left: 0, top: 0, right: (W as f32 * s).round() as i32, bottom: (H as f32 * s).round() as i32 };
        AdjustWindowRect(&mut rect, style, 0);
        let (w, h) = (rect.right - rect.left, rect.bottom - rect.top);
        let x = (GetSystemMetrics(SM_CXSCREEN) - w) / 2;
        let y = (GetSystemMetrics(SM_CYSCREEN) - h) / 2;
        let hwnd = CreateWindowExW(0, class.as_ptr(), wide("LoL Remote").as_ptr(), style, x, y, w, h, null_mut(), null_mut(), instance, null());
        if hwnd.is_null() {
            return fatal("No se pudo crear la ventana.");
        }

        // Barra de titulo oscura, del color de la ventana (lo segundo solo en Windows 11).
        let dark: i32 = 1;
        DwmSetWindowAttribute(hwnd, 20 /* DWMWA_USE_IMMERSIVE_DARK_MODE */, &dark as *const _ as _, 4);
        DwmSetWindowAttribute(hwnd, 35 /* DWMWA_CAPTION_COLOR */, &ABYSS as *const _ as _, 4);

        WINDOW.store(hwnd, Ordering::Relaxed);
        ShowWindow(hwnd, SW_SHOWDEFAULT);

        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}

/// Uso interno (`lolRemote.exe --snapshot archivo.bmp [escala] [confirm|internet]`): dibuja la ventana en un
/// archivo sin abrirla, para revisar el diseño.
pub fn snapshot(path: &str, scale: f32, view: &str) -> std::io::Result<()> {
    let confirm = view == "confirm";
    if view == "internet" {
        INTERNET.store(true, Ordering::Relaxed);
        RELAY.store(true, Ordering::Relaxed);
        set_url("https://lolremote.adfay.io/#q0V5Zr3mJ8sT1xYbN4cKd7Lw2PuHfA6gEoRiXtBvMzS");
    } else {
        set_url("http://192.168.1.20:7878/?k=0123456789abcdef0123456789abcdef");
    }
    LEAGUE.store(1, Ordering::Relaxed);
    CONFIRM.store(confirm, Ordering::Relaxed);
    let (w, h) = ((W as f32 * scale).round() as i32, (H as f32 * scale).round() as i32);
    let mut pixels = vec![0u8; (w * h * 4) as usize];
    let mut info: BITMAPINFO = unsafe { std::mem::zeroed() };
    info.bmiHeader = BITMAPINFOHEADER {
        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: w,
        biHeight: h,
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB as _,
        biSizeImage: pixels.len() as u32,
        biXPelsPerMeter: 0,
        biYPelsPerMeter: 0,
        biClrUsed: 0,
        biClrImportant: 0,
    };
    unsafe {
        let screen = GetDC(null_mut());
        let mem = CreateCompatibleDC(screen);
        let bitmap = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(mem, bitmap);
        Painter { hdc: mem, scale }.paint();
        SelectObject(mem, old);
        GetDIBits(mem, bitmap, 0, h as u32, pixels.as_mut_ptr() as _, &mut info, DIB_RGB_COLORS);
        DeleteObject(bitmap);
        DeleteDC(mem);
        ReleaseDC(null_mut(), screen);
    }
    let mut file = Vec::with_capacity(54 + pixels.len());
    file.extend_from_slice(b"BM");
    file.extend_from_slice(&(54 + pixels.len() as u32).to_le_bytes());
    file.extend_from_slice(&[0; 4]);
    file.extend_from_slice(&54u32.to_le_bytes());
    let header = unsafe { std::slice::from_raw_parts(&info.bmiHeader as *const _ as *const u8, 40) };
    file.extend_from_slice(header);
    file.extend_from_slice(&pixels);
    std::fs::write(path, file)
}
