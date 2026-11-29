// Modo Internet: conexion cifrada de extremo a extremo con tu PC, a traves del servidor puente.
//
// El secreto llega en el enlace del QR, tras `#` (el navegador no envia esa parte a ningun
// servidor). De el salen la sala, el token para entrar y la clave de cifrado. El servidor ve
// pasar bytes que no puede leer ni fabricar. El formato esta descrito en src/relay.rs.

import { signal } from "@preact/signals";

// null = modo Wi-Fi. En modo Internet: "connecting" | "pc-offline" | "denied" | "unsupported" | "ready".
export const remote = signal(null);

const text = new TextEncoder();
const HELLO_CLIENT = 1;
const HELLO_HOST = 2;
const DATA = 3;

const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const toB64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = n => crypto.getRandomValues(new Uint8Array(n));
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

async function hkdf(ikm, salt, info, bytes) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: text.encode(info) }, key, bytes * 8);
  return new Uint8Array(bits);
}
const aesKey = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
const seal = (key, iv, data, aad) => crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, data).then(b => new Uint8Array(b));
const open = (key, iv, data, aad) => crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, key, data).then(b => new Uint8Array(b));

function counterNonce(counter) {
  const nonce = new Uint8Array(12);
  new DataView(nonce.buffer).setBigUint64(4, counter);
  return nonce;
}

// El secreto viene en el enlace; se guarda para que la app instalada o un marcador sigan valiendo.
function findSecret() {
  const inLink = /^#([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];
  try {
    if (inLink) localStorage.setItem("remote", inLink);
    // La pagina que sirve el propio PC (puerto 7878) es siempre modo Wi-Fi.
    return inLink || (location.port === "7878" ? null : localStorage.getItem("remote"));
  } catch {
    return inLink || null;
  }
}

let keys = null; // { room, auth, base }
let ws = null;
let session = null; // { send, recv, sent, received } con las claves y contadores de esta conexion
let inbox = Promise.resolve(); // descifrar es asincrono: se encadena para respetar el orden
let outbox = Promise.resolve();
let nextId = 1;
const pending = new Map(); // id -> { resolve, head, chunks, timer }

function failAll() {
  for (const p of pending.values()) {
    clearTimeout(p.timer);
    p.resolve({ s: 503 });
  }
  pending.clear();
}

function connect() {
  session = null;
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const socket = (ws = new WebSocket(`${scheme}://${location.host}/ws/v1/client?room=${keys.room}`));
  socket.binaryType = "arraybuffer";
  let cn = null;

  socket.onopen = () => socket.send(JSON.stringify({ t: "hello", auth: keys.auth }));

  socket.onmessage = event => {
    inbox = inbox.then(async () => {
      if (socket !== ws) return;
      if (typeof event.data === "string") {
        if (JSON.parse(event.data).t !== "ready") return;
        // El servidor nos dejo entrar: ahora el saludo cifrado con el PC.
        cn = random(16);
        const nonce = random(12);
        socket.send(join([HELLO_CLIENT], nonce, await seal(keys.base, nonce, cn, text.encode("lolremote/v1/ch"))));
        return;
      }

      const frame = new Uint8Array(event.data);
      if (frame[0] === HELLO_HOST && cn) {
        const both = await open(keys.base, frame.subarray(1, 13), frame.subarray(13), text.encode("lolremote/v1/hh"));
        // Debe devolver nuestro numero: si no, es una respuesta vieja o ajena.
        if (both.length !== 32 || !both.subarray(0, 16).every((b, i) => b === cn[i])) return;
        const okm = await hkdf(keys.raw, both, "lolremote/v1/session", 64);
        session = { send: await aesKey(okm.subarray(0, 32)), recv: await aesKey(okm.subarray(32)), sent: 0n, received: 0n };
        remote.value = "ready";
      } else if (frame[0] === DATA && session) {
        const counter = new DataView(frame.buffer, frame.byteOffset).getBigUint64(1);
        if (counter <= session.received) return; // repetida o desordenada
        const plain = await open(session.recv, counterNonce(counter), frame.subarray(9), new Uint8Array([DATA]));
        session.received = counter;
        onReply(plain);
      }
    }).catch(() => {}); // lo que no descifra se descarta
  };

  socket.onclose = event => {
    if (socket !== ws) return;
    session = null;
    failAll();
    // 4401: el enlace ya no vale (se pidio uno nuevo en el PC). No tiene sentido reintentar.
    if (event.code === 4401) return (remote.value = "denied");
    remote.value = event.code === 4404 ? "pc-offline" : "connecting";
    setTimeout(connect, 2500);
  };
}

// Respuesta: tipo 2 = cabecera (estado, numero de trozos, tipo), tipo 3 = trozo del cuerpo.
function onReply(plain) {
  const view = new DataView(plain.buffer, plain.byteOffset);
  const p = pending.get(view.getUint32(1));
  if (!p) return;
  if (plain[0] === 2) {
    p.head = { s: view.getUint16(5), n: view.getUint16(7), t: new TextDecoder().decode(plain.subarray(9)) };
  } else if (plain[0] === 3 && p.head) {
    p.chunks.push(plain.subarray(5));
  }
  if (p.head && p.chunks.length >= p.head.n) {
    clearTimeout(p.timer);
    pending.delete(view.getUint32(1));
    p.resolve({ s: p.head.s, t: p.head.t, body: join(...p.chunks).buffer });
  }
}

// Envia una peticion a tu PC y devuelve { s: estado, t: tipo, body: ArrayBuffer }.
function request(method, path, body) {
  if (!session) return Promise.resolve({ s: 503 });
  const id = nextId++;
  const m = text.encode(method);
  const p = text.encode(path);
  const head = new Uint8Array(8 + m.length);
  const view = new DataView(head.buffer);
  head[0] = 1;
  view.setUint32(1, id);
  head[5] = m.length;
  head.set(m, 6);
  view.setUint16(6 + m.length, p.length);
  const plain = join(head, p, body ? text.encode(body) : new Uint8Array());

  const used = session;
  const socket = ws;
  const counter = ++used.sent; // el numero se reserva ya; el cifrado puede terminar despues
  outbox = outbox
    .then(async () => {
      const sealed = await seal(used.send, counterNonce(counter), plain, new Uint8Array([DATA]));
      const frame = new Uint8Array(9 + sealed.length);
      frame[0] = DATA;
      new DataView(frame.buffer).setBigUint64(1, counter);
      frame.set(sealed, 9);
      if (socket === ws && socket.readyState === WebSocket.OPEN) socket.send(frame);
    })
    .catch(() => {});

  return new Promise(resolve => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ s: 503 });
    }, 15000);
    pending.set(id, { resolve, head: null, chunks: [], timer });
  });
}

// Espera a que la conexion cifrada este lista antes de pedir nada. En Wi-Fi no espera.
// Sin esto, lo que se pide nada mas abrir la pagina saldria antes de tiempo y fallaria.
export function whenReady() {
  if (remote.value !== "connecting") return Promise.resolve();
  return new Promise(done => {
    const timer = setTimeout(finish, 6000);
    const stop = remote.subscribe(state => state !== "connecting" && finish());
    function finish() {
      clearTimeout(timer);
      stop?.();
      done();
    }
  });
}

// Arranca el modo Internet si la pagina se abrio con un enlace de ese modo.
// Devuelve false en modo Wi-Fi, donde no hace nada.
export async function startRemote() {
  const secret = findSecret();
  if (!secret) return false;
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    remote.value = "unsupported";
    return true;
  }
  remote.value = "connecting";

  // El service worker redirige hacia aqui las peticiones a /lcu/… de toda la app.
  navigator.serviceWorker.addEventListener("message", event => {
    if (event.data?.t !== "lcu") return;
    request(event.data.m, event.data.p, event.data.b).then(r => event.ports[0].postMessage(r, r.body ? [r.body] : []));
  });
  await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise(done => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
  }

  const raw = fromB64url(secret);
  const none = new Uint8Array();
  const [room, client, key] = await Promise.all([
    hkdf(raw, none, "lolremote/v1/room", 16),
    hkdf(raw, none, "lolremote/v1/client", 32),
    hkdf(raw, none, "lolremote/v1/key", 32),
  ]);
  keys = { room: toB64url(room), auth: toB64url(client), raw: key, base: await aesKey(key) };
  connect();
  return true;
}
