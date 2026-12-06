//! Utilidades: base64, token de acceso e IP local.

use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::net::UdpSocket;
use std::path::PathBuf;

use windows_sys::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};

pub fn base64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (b[0] as u32) << 16 | (b[1] as u32) << 8 | b[2] as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

const B64URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/// Base64 apto para direcciones web, sin relleno.
pub fn b64url(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (b[0] as u32) << 16 | (b[1] as u32) << 8 | b[2] as u32;
        out.push(B64URL[(n >> 18) as usize & 63] as char);
        out.push(B64URL[(n >> 12) as usize & 63] as char);
        if chunk.len() > 1 {
            out.push(B64URL[(n >> 6) as usize & 63] as char);
        }
        if chunk.len() > 2 {
            out.push(B64URL[n as usize & 63] as char);
        }
    }
    out
}

fn b64url_decode(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in text.bytes() {
        let v = B64URL.iter().position(|&x| x == c)? as u32;
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    Some(out)
}

/// Comparacion en tiempo constante.
pub fn ct_eq(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Bytes aleatorios del generador criptografico de Windows.
pub fn random<const N: usize>() -> [u8; N] {
    let mut bytes = [0u8; N];
    let status = unsafe { BCryptGenRandom(std::ptr::null_mut(), bytes.as_mut_ptr(), N as u32, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if status != 0 {
        // No deberia ocurrir. Respaldo: RandomState, que tambien se siembra desde el sistema.
        for (i, chunk) in bytes.chunks_mut(8).enumerate() {
            let mut h = RandomState::new().build_hasher();
            h.write_u64(i as u64);
            let word = h.finish().to_le_bytes();
            chunk.copy_from_slice(&word[..chunk.len()]);
        }
    }
    bytes
}

/// Token nuevo de 128 bits para el enlace de la red local.
pub fn new_token() -> String {
    random::<16>().iter().map(|b| format!("{b:02x}")).collect()
}

fn data_file(name: &str) -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("lol-remote")
        .join(name)
}

fn token_file() -> PathBuf {
    data_file("token.txt")
}

fn write_data(name: &str, text: &str) {
    let file = data_file(name);
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::write(file, text);
}

/// Secreto del modo Internet (256 bits). De el salen la sala, los tokens y la clave de cifrado.
pub fn load_or_create_secret() -> [u8; 32] {
    let saved = std::fs::read_to_string(data_file("remote.key")).ok();
    if let Some(bytes) = saved.and_then(|t| b64url_decode(t.trim())) {
        if let Ok(secret) = <[u8; 32]>::try_from(bytes.as_slice()) {
            return secret;
        }
    }
    new_secret()
}

pub fn new_secret() -> [u8; 32] {
    let secret = random::<32>();
    write_data("remote.key", &b64url(&secret));
    secret
}

/// Modo al arrancar. Por defecto Internet (enlace con el dominio, que funciona desde
/// cualquier red); solo Wi-Fi si el usuario lo eligio a proposito la ultima vez.
pub fn load_internet_mode() -> bool {
    !std::fs::read_to_string(data_file("mode.txt")).is_ok_and(|t| t.trim() == "wifi")
}

pub fn save_internet_mode(on: bool) {
    write_data("mode.txt", if on { "internet" } else { "wifi" });
}

/// Guarda el token en la carpeta del usuario (solo su cuenta de Windows puede leerla).
pub fn save_token(token: &str) {
    let file = token_file();
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::write(file, token);
}

pub fn load_or_create_token() -> String {
    if let Ok(t) = std::fs::read_to_string(token_file()) {
        let t = t.trim();
        if t.len() >= 32 && t.chars().all(|c| c.is_ascii_alphanumeric()) {
            return t.to_string();
        }
    }
    let t = new_token();
    save_token(&t);
    t
}

pub fn local_ip() -> Option<String> {
    // No envia ningun paquete: solo pregunta al SO que interfaz usaria.
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("8.8.8.8:80").ok()?;
    Some(s.local_addr().ok()?.ip().to_string())
}
