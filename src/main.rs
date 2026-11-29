//! lol-remote: puente minimo entre el telefono y el cliente de League (LCU).
//!
//! - Sirve una web movil en la red local (puerto 7878).
//! - Reenvia solo las rutas permitidas a la API local del cliente.
//! - No hace nada mientras ningun telefono esta conectado (cero trabajo en reposo).
//!
//! Modulos:
//! - `http`: autenticacion, web incrustada y rutas permitidas.
//! - `lcu`:  deteccion del cliente y reenvio de peticiones.
//! - `ui`:   la ventana del programa (QR, enlace y estado).
//! - `util`: token, base64, IP local.
//!
//! La web vive en `web/` y se compila a `web/dist/index.html` (ver build.rs).

// Programa de ventana: no abre una consola al arrancar.
#![windows_subsystem = "windows"]
// El ejecutable se llama lolRemote, que no sigue la convencion de nombres de Rust.
#![allow(non_snake_case)]

mod http;
mod lcu;
mod ui;
mod util;

use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

use tiny_http::Server;

const PORT: u16 = 7878;

pub struct Ctx {
    /// Token de acceso actual. Cambia si el usuario pide un enlace nuevo.
    pub token: RwLock<String>,
    /// Tokens incorrectos por direccion: (cuantos, cuando fue el ultimo).
    pub fails: Mutex<HashMap<IpAddr, (u32, Instant)>>,
    pub agent: ureq::Agent,
    pub creds: Mutex<Option<lcu::Creds>>,
    pub last_detect: Mutex<Option<Instant>>,
}

fn main() {
    // Uso interno: dibuja la ventana en un archivo para revisar el diseño.
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 3 && args[1] == "--snapshot" {
        let scale = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(1.0);
        let _ = ui::snapshot(&args[2], scale, args.get(4).is_some_and(|a| a == "confirm"));
        return;
    }

    let token = util::load_or_create_token();

    let tls = native_tls::TlsConnector::builder()
        .danger_accept_invalid_certs(true) // el cliente usa un certificado autofirmado en 127.0.0.1
        .build()
        .expect("TLS");
    let agent = ureq::AgentBuilder::new()
        .tls_connector(Arc::new(tls))
        .timeout(Duration::from_secs(8))
        .build();

    let server = match Server::http(("0.0.0.0", PORT)) {
        Ok(s) => Arc::new(s),
        Err(e) => {
            return ui::fatal(&format!(
                "No se pudo abrir el puerto {PORT}: {e}\n\n¿Ya hay otra copia de LoL Remote abierta? Ciérrala y vuelve a intentarlo."
            ));
        }
    };

    let ip = util::local_ip().unwrap_or_else(|| "127.0.0.1".into());
    let link = move |token: &str| format!("http://{ip}:{PORT}/?k={token}");
    let url = link(&token);

    let ctx = Arc::new(Ctx {
        token: RwLock::new(token),
        fails: Mutex::new(HashMap::new()),
        agent,
        creds: Mutex::new(None),
        last_detect: Mutex::new(None),
    });

    for _ in 0..4 {
        let server = server.clone();
        let ctx = ctx.clone();
        std::thread::spawn(move || loop {
            match server.recv() {
                Ok(req) => http::handle(req, &ctx),
                Err(_) => break,
            }
        });
    }

    // Una unica comprobacion al arrancar, para que la ventana diga si League esta abierto.
    // Despues solo se vuelve a buscar cuando un telefono lo pide.
    {
        let ctx = ctx.clone();
        std::thread::spawn(move || lcu::detect_now(&ctx));
    }

    // "Nuevo enlace": cambia el token. El anterior deja de valer al instante,
    // asi que cualquier telefono (o intruso) que lo tuviera queda fuera.
    let rotate = {
        let ctx = ctx.clone();
        move || {
            let token = util::new_token();
            util::save_token(&token);
            *ctx.token.write().unwrap() = token.clone();
            link(&token)
        }
    };

    // La ventana ocupa el hilo principal; al cerrarla termina el programa.
    ui::run(&url, Box::new(rotate));
}
