// El puente: salas en memoria y reenvio de tramas entre el PC y sus telefonos.
//
// Las tramas de texto son control (JSON) y son las unicas que se interpretan.
// Las binarias van cifradas de extremo a extremo: se reenvian sin mirarlas.
// Aqui no se registra nada: ni salas, ni tokens, ni contenido, ni direcciones.

import { createHash, timingSafeEqual } from "node:crypto";
import { WebSocketServer } from "ws";
import { clientAddress, limitKey } from "./ip.js";

const ROOM_RE = /^[A-Za-z0-9_-]{22}$/; // 16 bytes en base64url
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/; // 32 bytes en base64url

export const CLOSE = {
  BAD_MESSAGE: 4400,
  BAD_CLIENT_TOKEN: 4401,
  ROOM_TAKEN: 4403,
  NO_ROOM: 4404,
  HELLO_TIMEOUT: 4408,
  REPLACED: 4409,
  TOO_BIG: 4413,
  TOO_MANY: 4429,
  FULL: 4503,
};

// Si el otro lado no completa el cierre, se corta la conexion pasado este tiempo.
const CLOSE_GRACE_MS = 3_000;

const sha256 = (text) => createHash("sha256").update(text).digest();

export function createRelay(config) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: config.maxFrameBytes,
    perMessageDeflate: false, // los datos van cifrados: comprimirlos no sirve
  });

  const rooms = new Map(); // sala -> Room
  const conns = new Set();
  const perIp = new Map(); // clave de IP -> conexiones abiertas (y salas en espera)
  const closes = new Map(); // codigo de cierre -> veces, desde el arranque

  // ── Limite por IP ────────────────────────────────────────────────
  function acquireIp(key) {
    const count = perIp.get(key) ?? 0;
    if (count >= config.maxConnsPerIp) return false;
    perIp.set(key, count + 1);
    return true;
  }

  function releaseIp(key) {
    const count = (perIp.get(key) ?? 1) - 1;
    if (count > 0) perIp.set(key, count);
    else perIp.delete(key);
  }

  // ── Envio y cierre ───────────────────────────────────────────────
  function close(conn, code) {
    if (conn.closing) return;
    conn.closing = true;
    conn.closeCode = code;
    conn.ws.close(code);
    conn.killTimer = setTimeout(() => conn.ws.terminate(), CLOSE_GRACE_MS);
    conn.killTimer.unref();
  }

  // Si el destinatario no lee, se le cierra en vez de acumular memoria.
  function deliver(conn, data, binary) {
    if (conn.closing || conn.ws.readyState !== conn.ws.OPEN) return;
    if (
      conn.pending >= config.maxPendingMsgs ||
      conn.ws.bufferedAmount + data.length > config.maxPendingBytes
    ) {
      close(conn, CLOSE.TOO_MANY);
      return;
    }
    conn.pending++;
    conn.ws.send(data, { binary }, () => {
      conn.pending--;
    });
  }

  const control = (conn, message) => deliver(conn, JSON.stringify(message), false);

  // 60 mensajes por segundo con rafaga de 120 (por defecto).
  function withinRate(conn) {
    const now = Date.now();
    conn.tokens = Math.min(
      config.msgBurst,
      conn.tokens + ((now - conn.refilledAt) * config.msgRate) / 1000,
    );
    conn.refilledAt = now;
    if (conn.tokens < 1) return false;
    conn.tokens -= 1;
    return true;
  }

  // ── Saludo ───────────────────────────────────────────────────────
  function parseHello(data) {
    try {
      const message = JSON.parse(data.toString("utf8"));
      return message && typeof message === "object" && message.t === "hello" ? message : null;
    } catch {
      return null;
    }
  }

  function helloHost(conn, message) {
    const { hostAuth, clientAuth } = message;
    if (typeof hostAuth !== "string" || !TOKEN_RE.test(hostAuth)) return close(conn, CLOSE.BAD_MESSAGE);
    if (typeof clientAuth !== "string" || !TOKEN_RE.test(clientAuth)) return close(conn, CLOSE.BAD_MESSAGE);

    const hostHash = sha256(hostAuth);
    let room = rooms.get(conn.roomId);

    if (room) {
      if (!timingSafeEqual(room.hostHash, hostHash)) return close(conn, CLOSE.ROOM_TAKEN);
      if (room.host) {
        // El mismo PC se reconecta: la conexion nueva sustituye a la antigua.
        close(room.host, CLOSE.REPLACED);
      } else {
        // Volvio dentro del tiempo de gracia.
        clearTimeout(room.graceTimer);
        room.graceTimer = null;
        releaseIp(room.heldIp);
        room.heldIp = null;
      }
    } else {
      if (rooms.size >= config.maxRooms) return close(conn, CLOSE.FULL);
      room = {
        id: conn.roomId,
        hostHash,
        clientHash: Buffer.from(clientAuth, "base64url"),
        host: null,
        clients: new Map(), // cid -> conexion
        cidSeq: 0,
        graceTimer: null,
        heldIp: null,
      };
      rooms.set(room.id, room);
    }

    room.host = conn;
    conn.room = room;
    conn.ready = true;
    control(conn, { t: "ready" });
    // Tras una sustitucion, el PC recibe de nuevo los telefonos que siguen dentro.
    for (const cid of room.clients.keys()) control(conn, { t: "open", cid });
  }

  function nextCid(room) {
    do {
      room.cidSeq = (room.cidSeq % 0xffffffff) + 1; // 1 … 2^32-1, nunca 0
    } while (room.clients.has(room.cidSeq));
    return room.cidSeq;
  }

  function helloClient(conn, message) {
    const { auth } = message;
    if (typeof auth !== "string" || !TOKEN_RE.test(auth)) return close(conn, CLOSE.BAD_MESSAGE);

    const room = rooms.get(conn.roomId);
    if (!room || !room.host) return close(conn, CLOSE.NO_ROOM);
    if (!timingSafeEqual(room.clientHash, sha256(auth))) return close(conn, CLOSE.BAD_CLIENT_TOKEN);
    if (room.clients.size >= config.maxClientsPerRoom) return close(conn, CLOSE.TOO_MANY);

    conn.cid = nextCid(room);
    conn.cidPrefix = Buffer.alloc(4);
    conn.cidPrefix.writeUInt32BE(conn.cid);
    conn.room = room;
    conn.ready = true;
    room.clients.set(conn.cid, conn);
    control(conn, { t: "ready" });
    control(room.host, { t: "open", cid: conn.cid });
  }

  // ── Mensajes ─────────────────────────────────────────────────────
  function onMessage(conn, data, isBinary) {
    if (conn.closing) return;
    if (!withinRate(conn)) return close(conn, CLOSE.TOO_MANY);

    if (!conn.ready) {
      const message = isBinary ? null : parseHello(data);
      if (!message) return close(conn, CLOSE.BAD_MESSAGE);
      clearTimeout(conn.helloTimer);
      return conn.role === "host" ? helloHost(conn, message) : helloClient(conn, message);
    }

    // Tras el saludo solo se aceptan datos: no hay mas mensajes de control entrantes.
    if (!isBinary) return close(conn, CLOSE.BAD_MESSAGE);

    const room = conn.room;
    if (conn.role === "client") {
      // Telefono -> PC: se antepone el cid del remitente.
      if (room.host) deliver(room.host, Buffer.concat([conn.cidPrefix, data]), true);
      return;
    }

    // PC -> telefono: los 4 primeros bytes dicen a quien va.
    if (room.host !== conn) return;
    if (data.length < 4) return close(conn, CLOSE.BAD_MESSAGE);
    const target = room.clients.get(data.readUInt32BE(0));
    if (target) deliver(target, data.subarray(4), true);
  }

  function onClose(conn, code) {
    clearTimeout(conn.helloTimer);
    clearTimeout(conn.killTimer);
    conns.delete(conn);
    const shown = conn.closeCode ?? code;
    closes.set(shown, (closes.get(shown) ?? 0) + 1);

    const room = conn.room;
    if (room && conn.role === "client") {
      if (room.clients.get(conn.cid) === conn) {
        room.clients.delete(conn.cid);
        if (room.host) control(room.host, { t: "close", cid: conn.cid });
      }
    } else if (room && room.host === conn) {
      // Se fue el PC: fuera sus telefonos, y la sala espera por si vuelve.
      room.host = null;
      const phones = [...room.clients.values()];
      room.clients.clear();
      for (const phone of phones) close(phone, CLOSE.NO_ROOM);
      // La sala en espera sigue contando para la IP que la creo: si no, abrir y
      // cerrar conexiones bastaria para llenar el servidor de salas vacias.
      room.heldIp = conn.ipKey;
      room.graceTimer = setTimeout(() => {
        rooms.delete(room.id);
        releaseIp(room.heldIp);
      }, config.roomGraceMs);
      room.graceTimer.unref();
      return;
    }
    releaseIp(conn.ipKey);
  }

  // ── Conexiones nuevas ────────────────────────────────────────────
  function accept(ws, req, role, roomId) {
    const ipKey = limitKey(clientAddress(req, config.trustedProxies));
    const now = Date.now();
    const conn = {
      ws,
      role,
      ipKey,
      roomId,
      room: null,
      cid: 0,
      cidPrefix: null,
      ready: false,
      closing: false,
      closeCode: null,
      pending: 0,
      tokens: config.msgBurst,
      refilledAt: now,
      pingedAt: now,
      seenAt: now,
      helloTimer: null,
      killTimer: null,
    };

    // ws cierra con 1009 las tramas demasiado grandes; el protocolo pide 4413.
    const wsClose = ws.close.bind(ws);
    ws.close = (code, reason) => {
      if (code === 1009) {
        code = CLOSE.TOO_BIG;
        conn.closing = true;
        conn.closeCode = code;
      }
      wsClose(code, reason);
    };
    ws.on("error", () => {}); // ws ya cierra la conexion; aqui solo se evita la excepcion

    if (!acquireIp(ipKey)) {
      ws.on("close", () => clearTimeout(conn.killTimer));
      closes.set(CLOSE.TOO_MANY, (closes.get(CLOSE.TOO_MANY) ?? 0) + 1);
      return close(conn, CLOSE.TOO_MANY);
    }

    conns.add(conn);
    ws.on("pong", () => {
      conn.seenAt = Date.now();
    });
    ws.on("message", (data, isBinary) => onMessage(conn, data, isBinary));
    ws.on("close", (code) => onClose(conn, code));

    if (!roomId || !ROOM_RE.test(roomId)) return close(conn, CLOSE.BAD_MESSAGE);
    conn.helloTimer = setTimeout(() => close(conn, CLOSE.HELLO_TIMEOUT), config.helloTimeoutMs);
  }

  function reject(socket, status, text) {
    socket.on("error", () => {});
    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }

  function handleUpgrade(req, socket, head) {
    let url;
    try {
      url = new URL(req.url, "http://x");
    } catch {
      return reject(socket, 400, "Bad Request");
    }
    const role =
      url.pathname === "/ws/v1/host" ? "host" : url.pathname === "/ws/v1/client" ? "client" : null;
    if (!role) return reject(socket, 404, "Not Found");
    // Solo el telefono es un navegador: el programa del PC no envia Origin.
    if (role === "client" && req.headers.origin !== config.publicOrigin) {
      return reject(socket, 403, "Forbidden");
    }
    wss.handleUpgrade(req, socket, head, (ws) => accept(ws, req, role, url.searchParams.get("room")));
  }

  // ── Latido ───────────────────────────────────────────────────────
  // Ping cada 30 s; quien lleva 75 s sin responder se da por muerto.
  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const conn of conns) {
      if (now - conn.seenAt > config.pongTimeoutMs) {
        conn.closeCode ??= 1006;
        conn.ws.terminate();
      } else if (now - conn.pingedAt >= config.pingIntervalMs && conn.ws.readyState === conn.ws.OPEN) {
        conn.pingedAt = now;
        conn.ws.ping();
      }
    }
  }, Math.min(config.pingIntervalMs, 5_000));
  heartbeat.unref();

  // Solo contadores agregados: nada que identifique a nadie.
  function stats() {
    let hosts = 0;
    let clients = 0;
    for (const conn of conns) {
      if (conn.role === "host") hosts++;
      else clients++;
    }
    return { rooms: rooms.size, hosts, clients, closes: Object.fromEntries(closes) };
  }

  function shutdown() {
    clearInterval(heartbeat);
    for (const room of rooms.values()) clearTimeout(room.graceTimer);
    for (const conn of conns) {
      clearTimeout(conn.helloTimer);
      if (!conn.closing) close(conn, 1001);
    }
    wss.close();
  }

  return { handleUpgrade, stats, shutdown };
}
