// Configuracion del servidor: todo sale de variables de entorno, con los
// valores por defecto de docs/servidor-puente.md.

import { BlockList, isIP } from "node:net";
import { fileURLToPath } from "node:url";

const DEFAULT_WEB_DIR = fileURLToPath(new URL("../../web/dist", import.meta.url));

function integer(env, name, fallback, min = 1) {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`${name} debe ser un entero mayor o igual que ${min}`);
  }
  return value;
}

function publicOrigin(raw) {
  if (!raw) throw new Error("Falta PUBLIC_ORIGIN (por ejemplo https://remote.ejemplo.com)");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("PUBLIC_ORIGIN no es una direccion valida");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("PUBLIC_ORIGIN debe empezar por https:// (o http:// en pruebas locales)");
  }
  return url;
}

// Lista de rangos (CIDR) o direcciones sueltas, separados por comas o espacios.
function trustedProxies(raw) {
  const entries = (raw ?? "").split(/[\s,]+/).filter(Boolean);
  if (entries.length === 0) return null;
  const list = new BlockList();
  for (const entry of entries) {
    const [address, prefix] = entry.split("/");
    const family = isIP(address);
    if (family === 0) throw new Error(`TRUSTED_PROXY: "${entry}" no es una direccion valida`);
    const type = family === 4 ? "ipv4" : "ipv6";
    if (prefix === undefined) {
      list.addAddress(address, type);
      continue;
    }
    const bits = Number(prefix);
    if (!Number.isInteger(bits) || bits < 0 || bits > (family === 4 ? 32 : 128)) {
      throw new Error(`TRUSTED_PROXY: "${entry}" tiene un prefijo no valido`);
    }
    list.addSubnet(address, bits, type);
  }
  return list;
}

export function loadConfig(env = process.env) {
  const origin = publicOrigin(env.PUBLIC_ORIGIN);
  return {
    port: integer(env, "PORT", 80, 0),
    // Origen exacto que debe traer la cabecera Origin del navegador.
    publicOrigin: origin.origin,
    // Mismo sitio por WebSocket, para la politica de contenido.
    wsOrigin: `${origin.protocol === "https:" ? "wss:" : "ws:"}//${origin.host}`,
    trustedProxies: trustedProxies(env.TRUSTED_PROXY),
    webDir: env.WEB_DIR || DEFAULT_WEB_DIR,

    // Limites.
    maxFrameBytes: integer(env, "MAX_FRAME_BYTES", 1024 * 1024),
    maxClientsPerRoom: integer(env, "MAX_CLIENTS_PER_ROOM", 4),
    maxConnsPerIp: integer(env, "MAX_CONNS_PER_IP", 20),
    msgRate: integer(env, "MSG_RATE", 60),
    msgBurst: integer(env, "MSG_BURST", 120),
    maxRooms: integer(env, "MAX_ROOMS", 10_000),
    maxPendingMsgs: integer(env, "MAX_PENDING_MSGS", 256),
    maxPendingBytes: integer(env, "MAX_PENDING_BYTES", 8 * 1024 * 1024),

    // Tiempos del protocolo. Son parte del contrato: solo se cambian en pruebas.
    helloTimeoutMs: integer(env, "HELLO_TIMEOUT_MS", 5_000),
    roomGraceMs: integer(env, "ROOM_GRACE_MS", 60_000),
    pingIntervalMs: integer(env, "PING_INTERVAL_MS", 30_000),
    pongTimeoutMs: integer(env, "PONG_TIMEOUT_MS", 75_000),
    statsIntervalMs: integer(env, "STATS_INTERVAL_MS", 60_000, 0),
  };
}
