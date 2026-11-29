//! Cliente de League (LCU): deteccion de puerto y contraseña, y reenvio de peticiones.

use std::io::Read;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use tiny_http::{Method, Request};

use crate::http::{header, json, respond};
use crate::util::base64;
use crate::Ctx;

#[derive(Clone)]
pub struct Creds {
    port: u16,
    auth: String,
}

pub fn proxy(req: Request, ctx: &Ctx, method: &Method, target: &str, body: &[u8]) {
    let m = match method {
        Method::Get => "GET",
        Method::Post => "POST",
        Method::Put => "PUT",
        Method::Patch => "PATCH",
        Method::Delete => "DELETE",
        _ => return json(req, 405, r#"{"error":"method"}"#),
    };
    let (status, ctype, data) = call(ctx, m, target, body);
    let cache = if target.starts_with("/lol-game-data/assets/") && status == 200 {
        "private, max-age=86400"
    } else {
        "no-store"
    };
    respond(req, status, &ctype, data, vec![header("Cache-Control", cache)]);
}

const OFFLINE: &[u8] = br#"{"error":"client_offline"}"#;

/// Hace la peticion al cliente de League y devuelve estado, tipo y cuerpo.
/// La usan tanto el servidor local (Wi-Fi) como el modo Internet.
pub fn call(ctx: &Ctx, m: &str, target: &str, body: &[u8]) -> (u16, String, Vec<u8>) {
    let json_type = || "application/json".to_string();
    let Some(creds) = get_creds(ctx) else {
        return (503, json_type(), OFFLINE.to_vec());
    };
    let url = format!("https://127.0.0.1:{}{}", creds.port, target);
    let mut r = ctx
        .agent
        .request(m, &url)
        .set("Authorization", &creds.auth)
        .set("Accept", "*/*");
    if !body.is_empty() {
        r = r.set("Content-Type", "application/json");
    }
    let result = if m == "GET" || (m == "DELETE" && body.is_empty()) {
        r.call()
    } else {
        r.send_bytes(body)
    };

    let resp = match result {
        Ok(resp) => resp,
        Err(ureq::Error::Status(_, resp)) => resp,
        Err(ureq::Error::Transport(_)) => {
            // El cliente se cerro o se reinicio: olvidar credenciales y redetectar despues.
            *ctx.creds.lock().unwrap() = None;
            crate::ui::set_league(false);
            return (503, json_type(), OFFLINE.to_vec());
        }
    };

    let status = resp.status();
    let ctype = resp.content_type().to_string();
    let mut data = Vec::new();
    let _ = resp.into_reader().take(16 * 1024 * 1024).read_to_end(&mut data);

    let ctype = if ctype.is_empty() { json_type() } else { ctype };
    // tiny_http no admite cuerpo en 204: lo convertimos en 200 vacio.
    let status = if status == 204 { 200 } else { status };
    (status, ctype, data)
}

/// Busca el cliente ahora (al arrancar), para mostrar su estado en la ventana.
pub fn detect_now(ctx: &Ctx) {
    let _ = get_creds(ctx);
}

fn get_creds(ctx: &Ctx) -> Option<Creds> {
    if let Some(c) = ctx.creds.lock().unwrap().clone() {
        return Some(c);
    }
    // Como mucho un escaneo de procesos cada 3 s, y solo si un telefono esta preguntando.
    {
        let mut last = ctx.last_detect.lock().unwrap();
        if last.is_some_and(|t| t.elapsed() < Duration::from_secs(3)) {
            return None;
        }
        *last = Some(Instant::now());
    }
    let found = detect();
    crate::ui::set_league(found.is_some());
    *ctx.creds.lock().unwrap() = found.clone();
    found
}

fn detect() -> Option<Creds> {
    let mut lock_dirs: Vec<PathBuf> = Vec::new();
    {
        let mut sys = sysinfo::System::new();
        sys.refresh_processes();
        for p in sys.processes().values() {
            let name = p.name();
            if !name.eq_ignore_ascii_case("LeagueClientUx.exe") && !name.eq_ignore_ascii_case("LeagueClientUx") {
                continue;
            }
            let cmd = p.cmd().join(" ");
            let port = arg_value(&cmd, "--app-port=").and_then(|v| v.parse::<u16>().ok());
            let pass = arg_value(&cmd, "--remoting-auth-token=");
            if let (Some(port), Some(pass)) = (port, pass) {
                return Some(make_creds(port, &pass));
            }
            if let Some(dir) = arg_value(&cmd, "--install-directory=") {
                lock_dirs.push(PathBuf::from(dir));
            }
            if let Some(dir) = p.exe().and_then(|e| e.parent()) {
                lock_dirs.push(dir.to_path_buf());
            }
        }
    }
    // Respaldo: archivo "lockfile" (p. ej. si el cliente corre como administrador).
    for d in ["C", "D", "E", "F"] {
        lock_dirs.push(PathBuf::from(format!("{d}:\\Riot Games\\League of Legends")));
    }
    for dir in lock_dirs {
        if let Ok(text) = std::fs::read_to_string(dir.join("lockfile")) {
            // LeagueClient:pid:puerto:password:https
            let parts: Vec<&str> = text.trim().split(':').collect();
            if parts.len() >= 5 {
                if let Ok(port) = parts[2].parse::<u16>() {
                    return Some(make_creds(port, parts[3]));
                }
            }
        }
    }
    None
}

fn arg_value(cmd: &str, key: &str) -> Option<String> {
    let start = cmd.find(key)? + key.len();
    let rest = &cmd[start..];
    let quoted_dir = key == "--install-directory=";
    let end = rest
        .find(|c: char| c == '"' || (!quoted_dir && c.is_whitespace()))
        .or_else(|| if quoted_dir { rest.find(" --") } else { None })
        .unwrap_or(rest.len());
    let v = rest[..end].trim();
    if v.is_empty() { None } else { Some(v.to_string()) }
}

fn make_creds(port: u16, pass: &str) -> Creds {
    Creds { port, auth: format!("Basic {}", base64(format!("riot:{pass}").as_bytes())) }
}
