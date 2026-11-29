//! Servidor HTTP: controles de acceso, web incrustada y filtro de rutas hacia el cliente.
//!
//! Cada peticion pasa, en este orden, por:
//! 1. Origen de red: solo direcciones de la red local.
//! 2. Cabecera Host: debe ser una IP local (corta los ataques de "DNS rebinding").
//! 3. Bloqueo temporal de quien falla el token varias veces.
//! 4. Token de acceso (en la URL o en la cookie), comparado en tiempo constante.
//! 5. Cabecera Origin en las peticiones que cambian algo (corta el CSRF).
//! 6. Lista de rutas y metodos permitidos hacia el cliente de League.

use std::io::Read;
use std::net::IpAddr;
use std::time::{Duration, Instant};

use tiny_http::{Header, Method, Request, Response};

use crate::util::ct_eq;
use crate::{lcu, Ctx};

/// La web compilada (un unico archivo con JS, CSS y fuentes dentro).
const INDEX_HTML: &str = include_str!("../web/dist/index.html");

/// Archivos publicos: lo que el telefono necesita para tratarla como una app.
const PUBLIC: &[(&str, &str, &[u8])] = &[
    ("/manifest.webmanifest", "application/manifest+json", include_bytes!("../web/public/manifest.webmanifest")),
    ("/icon-192.png", "image/png", include_bytes!("../web/public/icon-192.png")),
    ("/icon-512.png", "image/png", include_bytes!("../web/public/icon-512.png")),
    ("/apple-touch-icon.png", "image/png", include_bytes!("../web/public/apple-touch-icon.png")),
];

// Metodos HTTP como bits, para la tabla de rutas.
const GET: u8 = 1;
const POST: u8 = 2;
const PUT: u8 = 4;
const PATCH: u8 = 8;
const DELETE: u8 = 16;

/// Unicas rutas del cliente que el telefono puede tocar, y con que metodos.
/// Lo que no aparece aqui (tienda, botin, ajustes, borrar amigos…) se rechaza.
const ROUTES: &[(&str, u8)] = &[
    ("/lol-gameflow/v1/", GET | POST),
    ("/lol-lobby/v2/", GET | POST | PUT | DELETE),
    ("/lol-lobby/v1/lobby/members/localMember/player-slots", GET | PUT),
    ("/lol-game-queues/v1/queues", GET),
    ("/lol-champions/v1/owned-champions-minimal", GET),
    ("/lol-matchmaking/v1/", GET | POST),
    ("/lol-champ-select/v1/", GET | POST | PATCH),
    ("/lol-perks/v1/", GET | POST | PUT | DELETE),
    ("/lol-game-data/assets/", GET),
    ("/lol-summoner/v1/current-summoner", GET),
    ("/lol-chat/v1/me", GET),
    ("/lol-chat/v1/friends", GET),
    ("/lol-chat/v1/conversations", GET | POST),
    ("/lol-item-sets/v1/item-sets/", GET | PUT),
];

/// Tras este numero de tokens incorrectos, esa direccion queda bloqueada un rato.
const MAX_FAILS: u32 = 10;
const BLOCK: Duration = Duration::from_secs(60);

/// La pagina solo puede cargar recursos propios y hablar con este servidor:
/// aunque algo consiguiera inyectar codigo, no podria enviar datos fuera.
const CSP: &str = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; \
                   img-src 'self' data:; font-src data:; connect-src 'self'; manifest-src 'self'; \
                   base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

pub fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name.as_bytes(), value.as_bytes()).unwrap()
}

pub fn respond(req: Request, status: u16, ctype: &str, body: Vec<u8>, extra: Vec<Header>) {
    let mut res = Response::from_data(body)
        .with_status_code(status)
        .with_header(header("Content-Type", ctype))
        .with_header(header("X-Content-Type-Options", "nosniff"))
        .with_header(header("X-Frame-Options", "DENY"))
        .with_header(header("Referrer-Policy", "no-referrer"));
    for h in extra {
        res = res.with_header(h);
    }
    let _ = req.respond(res);
}

pub fn json(req: Request, status: u16, body: &str) {
    respond(
        req,
        status,
        "application/json",
        body.as_bytes().to_vec(),
        vec![header("Cache-Control", "no-store")],
    );
}

fn page(req: Request, status: u16, title: &str, text: &str) {
    let html = format!(
        "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>\
         <body style='font-family:sans-serif;background:#06161d;color:#f2ebdb;padding:32px'>\
         <h2>{title}</h2><p>{text}</p>"
    );
    respond(req, status, "text/html; charset=utf-8", html.into_bytes(), vec![header("Cache-Control", "no-store")]);
}

// ---------------------------------------------------------------- Controles

/// Direcciones de red local: este PC, redes privadas (192.168…, 10…, 172.16–31…),
/// enlace local y el rango 100.64/10 que usan las VPN de malla. Nunca internet.
fn is_local(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            v4.is_loopback() || v4.is_private() || v4.is_link_local() || (o[0] == 100 && (o[1] & 0xc0) == 64)
        }
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => is_local(IpAddr::V4(v4)),
            None => v6.is_loopback() || (v6.segments()[0] & 0xfe00) == 0xfc00 || (v6.segments()[0] & 0xffc0) == 0xfe80,
        },
    }
}

/// El navegador debe haber pedido una IP local o "localhost", no un nombre de dominio.
/// Una web maliciosa que apunte su dominio a este PC llega con su propio nombre y se rechaza.
fn host_ok(host: &str) -> bool {
    let name = match host.rfind(':') {
        Some(i) if !host.ends_with(']') => &host[..i],
        _ => host,
    };
    let name = name.trim_start_matches('[').trim_end_matches(']');
    name.eq_ignore_ascii_case("localhost") || name.parse::<IpAddr>().is_ok_and(is_local)
}

fn find_header<'a>(req: &'a Request, name: &'static str) -> Option<&'a str> {
    req.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

fn is_blocked(ctx: &Ctx, ip: IpAddr) -> bool {
    let mut fails = ctx.fails.lock().unwrap();
    match fails.get(&ip) {
        Some((n, since)) if *n >= MAX_FAILS => {
            if since.elapsed() < BLOCK {
                return true;
            }
            fails.remove(&ip);
            false
        }
        _ => false,
    }
}

fn note_failure(ctx: &Ctx, ip: IpAddr) {
    let mut fails = ctx.fails.lock().unwrap();
    if fails.len() > 256 {
        fails.retain(|_, (_, since)| since.elapsed() < BLOCK); // no dejar crecer la tabla
    }
    let entry = fails.entry(ip).or_insert((0, Instant::now()));
    if entry.1.elapsed() >= BLOCK {
        *entry = (0, Instant::now());
    }
    entry.0 += 1;
    entry.1 = Instant::now();
}

fn method_bit(m: &Method) -> u8 {
    match m {
        Method::Get => GET,
        Method::Post => POST,
        Method::Put => PUT,
        Method::Patch => PATCH,
        Method::Delete => DELETE,
        _ => 0,
    }
}

/// True si esa ruta del cliente (con o sin `?consulta`) admite ese metodo.
/// Es la unica puerta hacia League, la use el telefono por Wi-Fi o por Internet.
pub fn route_allowed(method: &str, target: &str) -> bool {
    let bit = match method {
        "GET" => GET,
        "POST" => POST,
        "PUT" => PUT,
        "PATCH" => PATCH,
        "DELETE" => DELETE,
        _ => 0,
    };
    let path = target.split('?').next().unwrap_or("");
    !path_is_sneaky(path) && ROUTES.iter().any(|(prefix, methods)| path.starts_with(prefix) && methods & bit != 0)
}

/// Rutas con trucos para salirse de la lista permitida: "..", barras invertidas,
/// caracteres de control o esas mismas cosas escondidas con codificacion %xx.
fn path_is_sneaky(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    path.contains("..")
        || path.contains('\\')
        || path.bytes().any(|b| b < 0x20 || b == 0x7f)
        || ["%2e", "%2f", "%5c", "%00", "%25"].iter().any(|s| lower.contains(s))
}

// ---------------------------------------------------------------- Peticiones

pub fn handle(mut req: Request, ctx: &Ctx) {
    // 1. Solo la red local.
    let Some(ip) = req.remote_addr().map(|a| a.ip()).filter(|ip| is_local(*ip)) else {
        return json(req, 403, r#"{"error":"network"}"#);
    };

    // 2. Host: una IP local, no un dominio.
    let host = find_header(&req, "Host").unwrap_or("").to_string();
    if !host_ok(&host) {
        return json(req, 403, r#"{"error":"host"}"#);
    }

    // 3. Demasiados tokens incorrectos desde esta direccion.
    if is_blocked(ctx, ip) {
        return page(req, 429, "Demasiados intentos", "Espera un minuto y vuelve a escanear el código QR.");
    }

    let full = req.url().to_string();
    let (path, query) = match full.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (full.clone(), String::new()),
    };

    // Icono y manifiesto de la app: no llevan nada privado y el telefono los pide
    // sin token al añadirla a la pantalla de inicio, asi que se sirven sin el.
    if let Some((_, ctype, data)) = PUBLIC.iter().find(|(p, _, _)| *p == path) {
        return respond(req, 200, ctype, data.to_vec(), vec![header("Cache-Control", "public, max-age=86400")]);
    }

    // 4. Token: en la URL (primera visita / marcador) o en la cookie.
    let token = ctx.token.read().unwrap().clone();
    let from_query: Vec<&str> = query.split('&').filter_map(|kv| kv.strip_prefix("k=")).collect();
    let cookies = find_header(&req, "Cookie").unwrap_or("").to_string();
    let from_cookie: Vec<&str> = cookies.split(';').filter_map(|c| c.trim().strip_prefix("k=")).collect();
    let authorized = from_query.iter().chain(&from_cookie).any(|v| ct_eq(v, &token));

    if !authorized {
        // Solo cuenta como intento fallido si se presento un token (y era incorrecto).
        if !from_query.is_empty() || !from_cookie.is_empty() {
            note_failure(ctx, ip);
        }
        return page(req, 401, "Acceso no autorizado", "Escanea el código QR que muestra LoL Remote en tu PC.");
    }
    crate::ui::phone_connected();

    // 5. Las peticiones que cambian algo deben venir de nuestra propia pagina.
    let method = req.method().clone();
    if method != Method::Get {
        if let Some(origin) = find_header(&req, "Origin") {
            if !origin.eq_ignore_ascii_case(&format!("http://{host}")) {
                return json(req, 403, r#"{"error":"origin"}"#);
            }
        }
    }

    if path == "/" {
        if method != Method::Get {
            return json(req, 405, r#"{"error":"method"}"#);
        }
        let cookie = format!("k={token}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Strict");
        respond(
            req,
            200,
            "text/html; charset=utf-8",
            INDEX_HTML.as_bytes().to_vec(),
            vec![
                header("Set-Cookie", &cookie),
                header("Cache-Control", "no-store"),
                header("Content-Security-Policy", CSP),
            ],
        );
        return;
    }

    if let Some(rest) = path.strip_prefix("/lcu") {
        // 6. Ruta y metodo deben estar en la lista.
        let bit = method_bit(&method);
        let allowed = !path_is_sneaky(rest) && ROUTES.iter().any(|(prefix, methods)| rest.starts_with(prefix) && methods & bit != 0);
        if !allowed {
            return json(req, 403, r#"{"error":"forbidden"}"#);
        }
        // No reenviamos nuestro propio token al cliente.
        let q: Vec<&str> = query.split('&').filter(|kv| !kv.is_empty() && !kv.starts_with("k=")).collect();
        let target = if q.is_empty() { rest.to_string() } else { format!("{rest}?{}", q.join("&")) };

        let mut body = Vec::new();
        let _ = req.as_reader().take(256 * 1024).read_to_end(&mut body);
        return lcu::proxy(req, ctx, &method, &target, &body);
    }

    json(req, 404, r#"{"error":"not_found"}"#);
}
