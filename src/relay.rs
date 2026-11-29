//! Modo Internet: conexion saliente al servidor puente, con cifrado de extremo a extremo.
//!
//! El servidor solo mueve bytes entre este programa y los telefonos (ver
//! docs/servidor-puente.md). Todo lo que viaja por el va cifrado con una clave que
//! sale del secreto del codigo QR y que el servidor nunca ve, asi que no puede leer
//! las peticiones ni inventarlas. Ademas, cada peticion pasa por la misma lista de
//! rutas permitidas que en Wi-Fi (`http::route_allowed`).
//!
//! Formato, dentro de cada trama binaria (tras los 4 bytes de `cid` del servidor):
//!
//! - `0x01` saludo del telefono: nonce(12) + AES-GCM(clave, cn)             (cn: 16 bytes al azar)
//! - `0x02` saludo del PC:       nonce(12) + AES-GCM(clave, cn || hn)       (hn: 16 bytes al azar)
//! - `0x03` datos:               contador(8) + AES-GCM(clave de sesion, mensaje)
//!
//! Las claves de sesion salen de la clave y de `cn || hn`, que son nuevos en cada
//! conexion: una trama grabada antes no vale en otra sesion, y dentro de una sesion
//! el contador solo puede crecer. Asi el servidor tampoco puede repetir ordenes.
//!
//! Mensaje en claro: tipo(1) + id(4) + resto
//! - `1` peticion:  largo(1) + metodo, largo(2) + ruta, cuerpo
//! - `2` respuesta: estado(2) + numero de trozos(2) + tipo de contenido
//! - `3` trozo del cuerpo de la respuesta

use std::collections::HashMap;
use std::io::ErrorKind;
use std::net::TcpStream;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{mpsc, Arc};
use std::time::Duration;

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use hkdf::Hkdf;
use sha2::{Digest, Sha256};
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{Message, WebSocket};

use crate::util::{b64url, random};
use crate::{http, lcu, ui, Ctx};

/// Servidor puente por defecto. `LOLREMOTE_RELAY` lo cambia (para pruebas en local).
const DEFAULT_RELAY: &str = "https://lolremote.adfay.io";

const HELLO_CLIENT: u8 = 1;
const HELLO_HOST: u8 = 2;
const DATA: u8 = 3;
const CHUNK: usize = 256 * 1024; // muy por debajo del limite de 1 MiB por trama del servidor
const MAX_IN_FLIGHT: usize = 32;

type Socket = WebSocket<MaybeTlsStream<TcpStream>>;

pub fn relay_origin() -> String {
    std::env::var("LOLREMOTE_RELAY")
        .ok()
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| DEFAULT_RELAY.to_string())
        .trim_end_matches('/')
        .to_string()
}

/// Enlace que va en el codigo QR. El secreto va tras `#`, que el navegador no envia al servidor.
pub fn link(secret: &[u8; 32]) -> String {
    format!("{}/#{}", relay_origin(), b64url(secret))
}

fn derive(ikm: &[u8], salt: Option<&[u8]>, info: &str, out: &mut [u8]) {
    Hkdf::<Sha256>::new(salt, ikm).expand(info.as_bytes(), out).expect("HKDF");
}

struct Keys {
    room: String,
    host: String,
    client_auth: String,
    key: [u8; 32],
}

fn keys(secret: &[u8; 32]) -> Keys {
    let (mut room, mut host, mut client, mut key) = ([0u8; 16], [0u8; 32], [0u8; 32], [0u8; 32]);
    derive(secret, None, "lolremote/v1/room", &mut room);
    derive(secret, None, "lolremote/v1/host", &mut host);
    derive(secret, None, "lolremote/v1/client", &mut client);
    derive(secret, None, "lolremote/v1/key", &mut key);
    Keys {
        room: b64url(&room),
        host: b64url(&host),
        // El servidor compara con el SHA-256 del token tal como se lo enviara el telefono: como texto.
        client_auth: b64url(&Sha256::digest(b64url(&client).as_bytes())),
        key,
    }
}

struct Session {
    from_phone: Aes256Gcm,
    to_phone: Aes256Gcm,
    received: u64,
    sent: u64,
}

struct Reply {
    cid: u32,
    id: u32,
    status: u16,
    ctype: String,
    body: Vec<u8>,
}

fn counter_nonce(counter: u64) -> [u8; 12] {
    let mut nonce = [0u8; 12];
    nonce[4..].copy_from_slice(&counter.to_be_bytes());
    nonce
}

fn set_read_timeout(ws: &mut Socket, ms: u64) {
    let timeout = Some(Duration::from_millis(ms));
    let _ = match ws.get_mut() {
        MaybeTlsStream::Plain(s) => s.set_read_timeout(timeout),
        MaybeTlsStream::NativeTls(s) => s.get_mut().set_read_timeout(timeout),
        _ => Ok(()),
    };
}

/// Numero de conexion que trae un mensaje de control como `{"t":"close","cid":7}`.
fn control_cid(text: &str, kind: &str) -> Option<u32> {
    if !text.contains(&format!("\"t\":\"{kind}\"")) {
        return None;
    }
    let rest = &text[text.find("\"cid\":")? + 6..];
    rest.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().ok()
}

/// Arranca el hilo del modo Internet. Solo se conecta mientras el usuario lo tenga activado.
pub fn start(ctx: Arc<Ctx>) {
    std::thread::spawn(move || {
        let mut wait = 2u64;
        loop {
            if !ctx.internet.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(500));
                wait = 2;
                continue;
            }
            let connected = run(&ctx);
            ui::set_relay(false);
            // Si llego a conectar, reintenta pronto; si no, cada vez mas espaciado (hasta 30 s).
            wait = if connected { 2 } else { (wait * 2).min(30) };
            for _ in 0..wait * 2 {
                if !ctx.internet.load(Ordering::Relaxed) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(500));
            }
        }
    });
}

/// Una conexion completa con el servidor. Devuelve true si llego a quedar lista.
fn run(ctx: &Arc<Ctx>) -> bool {
    let generation = ctx.generation.load(Ordering::Relaxed);
    let k = keys(&ctx.secret.read().unwrap());
    let url = format!("{}/ws/v1/host?room={}", relay_origin().replacen("http", "ws", 1), k.room);

    let Ok((mut ws, _)) = tungstenite::connect(url.as_str()) else { return false };
    let hello = format!(r#"{{"t":"hello","hostAuth":"{}","clientAuth":"{}"}}"#, k.host, k.client_auth);
    if ws.send(Message::Text(hello)).is_err() {
        return false;
    }

    let base = Aes256Gcm::new_from_slice(&k.key).expect("clave");
    let (tx, rx) = mpsc::channel::<Reply>();
    let in_flight = Arc::new(AtomicUsize::new(0));
    let mut sessions: HashMap<u32, Session> = HashMap::new();
    let mut ready = false;
    set_read_timeout(&mut ws, 1000);

    loop {
        // "Nuevo enlace" o modo desactivado: cortar; el bucle de fuera decide si reconectar.
        if ctx.generation.load(Ordering::Relaxed) != generation || !ctx.internet.load(Ordering::Relaxed) {
            let _ = ws.close(None);
            return ready;
        }

        match ws.read() {
            Ok(Message::Text(text)) => {
                if text.contains("\"t\":\"ready\"") {
                    ready = true;
                    ui::set_relay(true);
                } else if let Some(cid) = control_cid(&text, "close") {
                    sessions.remove(&cid);
                }
            }
            Ok(Message::Binary(data)) => {
                if on_frame(ctx, &base, &k.key, &mut sessions, &tx, &in_flight, &data, &mut ws).is_err() {
                    return ready;
                }
            }
            Ok(Message::Close(_)) => return ready,
            Ok(_) => {}
            // Sin datos en este intervalo: es lo normal, se sigue.
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => {}
            Err(_) => return ready,
        }

        while let Ok(reply) = rx.try_recv() {
            if send_reply(&mut ws, &mut sessions, reply).is_err() {
                return ready;
            }
        }

        // Con telefonos conectados se mira a menudo si hay respuestas que enviar;
        // sin ninguno, una vez por segundo basta.
        set_read_timeout(&mut ws, if sessions.is_empty() { 1000 } else { 20 });
    }
}

#[allow(clippy::too_many_arguments)]
fn on_frame(
    ctx: &Arc<Ctx>,
    base: &Aes256Gcm,
    key: &[u8; 32],
    sessions: &mut HashMap<u32, Session>,
    tx: &mpsc::Sender<Reply>,
    in_flight: &Arc<AtomicUsize>,
    data: &[u8],
    ws: &mut Socket,
) -> Result<(), tungstenite::Error> {
    if data.len() < 5 {
        return Ok(());
    }
    let cid = u32::from_be_bytes([data[0], data[1], data[2], data[3]]);
    let (kind, rest) = (data[4], &data[5..]);

    if kind == HELLO_CLIENT {
        if rest.len() < 12 {
            return Ok(());
        }
        let opened = base.decrypt(Nonce::from_slice(&rest[..12]), Payload { msg: &rest[12..], aad: b"lolremote/v1/ch" });
        // Si no descifra, quien llama no tiene el secreto: se ignora sin responder.
        let Ok(cn) = opened else { return Ok(()) };
        if cn.len() != 16 {
            return Ok(());
        }
        let hn = random::<16>();
        let both = [cn.as_slice(), &hn].concat();
        let mut okm = [0u8; 64];
        derive(key, Some(&both), "lolremote/v1/session", &mut okm);
        sessions.insert(
            cid,
            Session {
                from_phone: Aes256Gcm::new_from_slice(&okm[..32]).expect("clave"),
                to_phone: Aes256Gcm::new_from_slice(&okm[32..]).expect("clave"),
                received: 0,
                sent: 0,
            },
        );
        let nonce = random::<12>();
        let Ok(sealed) = base.encrypt(Nonce::from_slice(&nonce), Payload { msg: &both, aad: b"lolremote/v1/hh" }) else {
            return Ok(());
        };
        let mut frame = cid.to_be_bytes().to_vec();
        frame.push(HELLO_HOST);
        frame.extend_from_slice(&nonce);
        frame.extend_from_slice(&sealed);
        ui::phone_connected();
        return ws.send(Message::Binary(frame));
    }

    if kind != DATA || rest.len() < 8 {
        return Ok(());
    }
    let Some(session) = sessions.get_mut(&cid) else { return Ok(()) };
    let counter = u64::from_be_bytes(rest[..8].try_into().unwrap());
    if counter <= session.received {
        return Ok(()); // repetida o desordenada
    }
    let opened = session.from_phone.decrypt(Nonce::from_slice(&counter_nonce(counter)), Payload { msg: &rest[8..], aad: &[DATA] });
    let Ok(plain) = opened else { return Ok(()) };
    session.received = counter;

    // Peticion: tipo(1) id(4) largo(1) metodo largo(2) ruta cuerpo
    if plain.len() < 8 || plain[0] != 1 {
        return Ok(());
    }
    let id = u32::from_be_bytes(plain[1..5].try_into().unwrap());
    let method_end = 6 + plain[5] as usize;
    if plain.len() < method_end + 2 {
        return Ok(());
    }
    let path_start = method_end + 2;
    let path_end = path_start + u16::from_be_bytes([plain[method_end], plain[method_end + 1]]) as usize;
    if plain.len() < path_end {
        return Ok(());
    }
    let (Ok(method), Ok(path)) = (std::str::from_utf8(&plain[6..method_end]), std::str::from_utf8(&plain[path_start..path_end])) else {
        return Ok(());
    };
    let (method, path, body) = (method.to_string(), path.to_string(), plain[path_end..].to_vec());

    let reply = |status: u16, body: &str| Reply { cid, id, status, ctype: "application/json".into(), body: body.as_bytes().to_vec() };
    if !http::route_allowed(&method, &path) {
        let _ = tx.send(reply(403, r#"{"error":"forbidden"}"#));
        return Ok(());
    }
    if in_flight.fetch_add(1, Ordering::Relaxed) >= MAX_IN_FLIGHT {
        in_flight.fetch_sub(1, Ordering::Relaxed);
        let _ = tx.send(reply(503, r#"{"error":"busy"}"#));
        return Ok(());
    }

    // La llamada a League puede tardar: se hace aparte para no frenar a los demas.
    let (ctx, tx, in_flight) = (ctx.clone(), tx.clone(), in_flight.clone());
    std::thread::spawn(move || {
        let (status, ctype, body) = lcu::call(&ctx, &method, &path, &body);
        in_flight.fetch_sub(1, Ordering::Relaxed);
        let _ = tx.send(Reply { cid, id, status, ctype, body });
    });
    Ok(())
}

fn send_reply(ws: &mut Socket, sessions: &mut HashMap<u32, Session>, reply: Reply) -> Result<(), tungstenite::Error> {
    // Si el telefono ya se fue, la respuesta no tiene a quien ir.
    let Some(session) = sessions.get_mut(&reply.cid) else { return Ok(()) };
    let chunks: Vec<&[u8]> = reply.body.chunks(CHUNK).collect();

    let mut head = vec![2u8];
    head.extend_from_slice(&reply.id.to_be_bytes());
    head.extend_from_slice(&reply.status.to_be_bytes());
    head.extend_from_slice(&(chunks.len() as u16).to_be_bytes());
    head.extend_from_slice(reply.ctype.as_bytes());

    let mut messages = vec![head];
    for chunk in chunks {
        let mut part = vec![3u8];
        part.extend_from_slice(&reply.id.to_be_bytes());
        part.extend_from_slice(chunk);
        messages.push(part);
    }

    for plain in messages {
        session.sent += 1;
        let sealed = session
            .to_phone
            .encrypt(Nonce::from_slice(&counter_nonce(session.sent)), Payload { msg: &plain, aad: &[DATA] })
            .map_err(|_| tungstenite::Error::AlreadyClosed)?;
        let mut frame = reply.cid.to_be_bytes().to_vec();
        frame.push(DATA);
        frame.extend_from_slice(&session.sent.to_be_bytes());
        frame.extend_from_slice(&sealed);
        ws.send(Message::Binary(frame))?;
    }
    Ok(())
}
