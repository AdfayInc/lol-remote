// Utilidades de las pruebas: arrancar el puente y simular al PC y al telefono.

import { createHash, hkdfSync, randomBytes } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { loadConfig } from "../src/config.js";
import { createBridge } from "../src/server.js";

export const ORIGIN = "https://remote.test";

const b64 = (buffer) => Buffer.from(buffer).toString("base64url");
const derive = (secret, label, length) =>
  b64(hkdfSync("sha256", secret, Buffer.alloc(0), `lolremote/v1/${label}`, length));

// Los mismos valores que derivan el PC y la web a partir del secreto del QR.
export function newRoom() {
  const secret = randomBytes(32);
  const client = derive(secret, "client", 32);
  return {
    room: derive(secret, "room", 16),
    hostAuth: derive(secret, "host", 32),
    clientAuth: client,
    clientAuthHash: b64(createHash("sha256").update(client).digest()),
  };
}

export async function startBridge(env = {}) {
  const webDir = mkdtempSync(join(tmpdir(), "lolremote-web-"));
  writeFileSync(join(webDir, "index.html"), "<!doctype html><title>LoL Remote</title>");
  writeFileSync(join(webDir, "manifest.webmanifest"), '{"name":"LoL Remote"}');
  mkdirSync(join(webDir, "sub"));
  writeFileSync(join(webDir, "sub", "icon.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const config = loadConfig({
    PUBLIC_ORIGIN: ORIGIN,
    PORT: "0",
    WEB_DIR: webDir,
    STATS_INTERVAL_MS: "0",
    ...env,
  });
  const bridge = createBridge(config);
  const port = await bridge.listen(0, "127.0.0.1");
  const peers = [];

  return {
    port,
    http: `http://127.0.0.1:${port}`,
    stats: bridge.stats,
    // Abre una conexion como PC ("host") o como telefono ("client").
    connect(role, room, { origin = ORIGIN, headers = {} } = {}) {
      const all = { ...headers };
      if (role === "client" && origin) all.Origin = origin;
      const peer = new Peer(
        new WebSocket(`ws://127.0.0.1:${port}/ws/v1/${role}?room=${room}`, { headers: all }),
      );
      peers.push(peer);
      return peer;
    },
    async stop() {
      for (const peer of peers) peer.ws.terminate();
      await bridge.close();
      rmSync(webDir, { recursive: true, force: true });
    },
  };
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Peer {
  constructor(ws) {
    this.ws = ws;
    this.inbox = [];
    this.waiting = [];
    this.closed = new Promise((resolve) => {
      ws.on("close", (code) => resolve(code));
      // Un rechazo antes de abrir el WebSocket llega como error HTTP.
      ws.on("unexpected-response", (_req, res) => resolve(`http ${res.statusCode}`));
      ws.on("error", () => {});
    });
    this.opened = new Promise((resolve) => {
      ws.on("open", () => resolve(true));
      this.closed.then(() => resolve(false));
    });
    ws.on("message", (data, isBinary) => {
      const message = isBinary ? data : JSON.parse(data.toString());
      const waiter = this.waiting.shift();
      if (waiter) waiter(message);
      else this.inbox.push(message);
    });
  }

  // Siguiente mensaje: objeto si es de control, Buffer si son datos.
  next(timeoutMs = 2_000) {
    if (this.inbox.length) return Promise.resolve(this.inbox.shift());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no llego ningun mensaje")), timeoutMs);
      this.waiting.push((message) => {
        clearTimeout(timer);
        resolve(message);
      });
    });
  }

  async send(data) {
    await this.opened;
    this.ws.send(typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data));
  }

  // Codigo de cierre, o falla si la conexion sigue abierta pasado el plazo.
  closeCode(timeoutMs = 2_000) {
    return Promise.race([
      this.closed,
      sleep(timeoutMs).then(() => {
        throw new Error("la conexion no se cerro");
      }),
    ]);
  }

  // Comprueba que no llega nada durante un rato.
  async quiet(ms = 150) {
    await sleep(ms);
    return this.inbox.length === 0;
  }
}

export async function openHost(bridge, room, options) {
  const host = bridge.connect("host", room.room, options);
  await host.send({ t: "hello", hostAuth: room.hostAuth, clientAuth: room.clientAuthHash });
  return host;
}

export async function openClient(bridge, room, options) {
  const client = bridge.connect("client", room.room, options);
  await client.send({ t: "hello", auth: room.clientAuth });
  return client;
}

// PC y telefonos ya emparejados, con los saludos consumidos.
export async function pair(bridge, phones = 1) {
  const room = newRoom();
  const host = await openHost(bridge, room);
  await host.next();
  const clients = [];
  const cids = [];
  for (let i = 0; i < phones; i++) {
    const client = await openClient(bridge, room);
    await client.next();
    cids.push((await host.next()).cid);
    clients.push(client);
  }
  return { room, host, clients, cids };
}
