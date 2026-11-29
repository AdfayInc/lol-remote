// Las 15 pruebas de docs/servidor-puente.md ("Como saber que esta terminado"),
// con el mismo numero, y algunas mas al final.

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, test } from "node:test";
import { ORIGIN, newRoom, openClient, openHost, pair, sleep, startBridge } from "./helpers.js";

let bridge;
async function start(env) {
  bridge = await startBridge(env);
  return bridge;
}
afterEach(async () => {
  await bridge?.stop();
  bridge = null;
});

const cidPrefix = (cid) => {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(cid);
  return buffer;
};

test("1. el PC crea la sala y un telefono con el token correcto entra", async () => {
  await start();
  const room = newRoom();
  const host = await openHost(bridge, room);
  assert.deepEqual(await host.next(), { t: "ready" });

  const phone = await openClient(bridge, room);
  assert.deepEqual(await phone.next(), { t: "ready" });

  const open = await host.next();
  assert.equal(open.t, "open");
  assert.ok(Number.isInteger(open.cid) && open.cid > 0 && open.cid <= 0xffffffff);
});

test("2. una trama del telefono llega al PC con su cid delante y el resto identico", async () => {
  await start();
  const { host, clients, cids } = await pair(bridge);
  const payload = randomBytes(4096);
  await clients[0].send(payload);

  const received = await host.next();
  assert.ok(Buffer.isBuffer(received));
  assert.equal(received.readUInt32BE(0), cids[0]);
  assert.ok(received.subarray(4).equals(payload));
});

test("3. una trama del PC llega solo al telefono de ese cid, sin los 4 bytes", async () => {
  await start();
  const { host, clients, cids } = await pair(bridge, 2);
  assert.notEqual(cids[0], cids[1]);
  const payload = randomBytes(2048);
  await host.send(Buffer.concat([cidPrefix(cids[1]), payload]));

  const received = await clients[1].next();
  assert.ok(Buffer.isBuffer(received));
  assert.ok(received.equals(payload));
  assert.ok(await clients[0].quiet(), "el otro telefono no debe recibir nada");

  // Un cid que no existe se descarta sin error.
  await host.send(Buffer.concat([cidPrefix(999_999), payload]));
  assert.ok(await clients[0].quiet());
  assert.equal(host.ws.readyState, host.ws.OPEN);
});

test("4. un telefono con token incorrecto se cierra con 4401 y el PC no se entera", async () => {
  await start();
  const room = newRoom();
  const host = await openHost(bridge, room);
  await host.next();

  const intruder = bridge.connect("client", room.room);
  await intruder.send({ t: "hello", auth: newRoom().clientAuth });
  assert.equal(await intruder.closeCode(), 4401);
  assert.ok(await host.quiet());
});

test("5. otro PC con distinto hostAuth sobre la misma sala se cierra con 4403", async () => {
  await start();
  const room = newRoom();
  const host = await openHost(bridge, room);
  await host.next();

  const other = bridge.connect("host", room.room);
  await other.send({ t: "hello", hostAuth: newRoom().hostAuth, clientAuth: room.clientAuthHash });
  assert.equal(await other.closeCode(), 4403);
  assert.equal(host.ws.readyState, host.ws.OPEN);
});

test("6. el mismo PC al reconectar sustituye a su conexion anterior y conserva los telefonos", async () => {
  await start();
  const { room, host, clients, cids } = await pair(bridge);

  const again = await openHost(bridge, room);
  assert.deepEqual(await again.next(), { t: "ready" });
  assert.equal(await host.closeCode(), 4409);
  // El PC recibe de nuevo los telefonos que siguen dentro.
  assert.deepEqual(await again.next(), { t: "open", cid: cids[0] });

  assert.equal(clients[0].ws.readyState, clients[0].ws.OPEN);
  const payload = randomBytes(64);
  await clients[0].send(payload);
  const received = await again.next();
  assert.equal(received.readUInt32BE(0), cids[0]);
  assert.ok(received.subarray(4).equals(payload));

  await again.send(Buffer.concat([cidPrefix(cids[0]), payload]));
  assert.ok((await clients[0].next()).equals(payload));
});

test("7. un telefono que entra sin PC conectado se cierra con 4404", async () => {
  await start();
  const phone = await openClient(bridge, newRoom());
  assert.equal(await phone.closeCode(), 4404);
});

test("8. al irse el PC sus telefonos se cierran con 4404 y la sala desaparece tras la gracia", async () => {
  await start({ ROOM_GRACE_MS: "300" });
  const { room, host, clients } = await pair(bridge, 2);

  host.ws.close();
  assert.equal(await clients[0].closeCode(), 4404);
  assert.equal(await clients[1].closeCode(), 4404);
  assert.equal(bridge.stats().rooms, 1, "la sala se conserva durante la gracia");

  // Durante la gracia la sala existe, pero sin PC: un telefono no puede entrar.
  const late = await openClient(bridge, room);
  assert.equal(await late.closeCode(), 4404);

  await sleep(450);
  assert.equal(bridge.stats().rooms, 0);
});

test("9. una conexion que no envia hello se cierra con 4408", async () => {
  await start({ HELLO_TIMEOUT_MS: "200" });
  const silentHost = bridge.connect("host", newRoom().room);
  const silentPhone = bridge.connect("client", newRoom().room);
  assert.equal(await silentHost.closeCode(), 4408);
  assert.equal(await silentPhone.closeCode(), 4408);
});

test("10. una trama mayor que el limite se cierra con 4413", async () => {
  await start({ MAX_FRAME_BYTES: "1024" });
  const { host, clients } = await pair(bridge);

  await clients[0].send(randomBytes(1024)); // justo en el limite: pasa
  assert.equal((await host.next()).length, 1028);

  await clients[0].send(randomBytes(1025));
  assert.equal(await clients[0].closeCode(), 4413);

  const next = await host.next();
  assert.equal(next.t, "close", "al PC solo le llega el aviso de que el telefono se fue");
});

test("11. superar el ritmo de mensajes se cierra con 4429", async () => {
  await start({ MSG_RATE: "5", MSG_BURST: "10" });
  const { clients } = await pair(bridge);
  for (let i = 0; i < 40; i++) await clients[0].send(Buffer.from([i]));
  assert.equal(await clients[0].closeCode(), 4429);
});

test("12. el quinto telefono de una sala se rechaza", async () => {
  await start();
  const { room, host, clients } = await pair(bridge, 4);
  const fifth = await openClient(bridge, room);
  assert.equal(await fifth.closeCode(), 4429);
  assert.ok(await host.quiet());
  for (const phone of clients) assert.equal(phone.ws.readyState, phone.ws.OPEN);
});

test("13. /healthz responde 200 y / entrega index.html con las cabeceras indicadas", async () => {
  await start();
  const health = await fetch(`${bridge.http}/healthz`);
  assert.equal(health.status, 200);
  assert.equal((await health.text()).trim(), "ok");

  const index = await fetch(`${bridge.http}/`);
  assert.equal(index.status, 200);
  assert.match(await index.text(), /LoL Remote/);
  assert.match(index.headers.get("content-type"), /^text\/html/);
  assert.equal(index.headers.get("cache-control"), "no-store");
  assert.equal(
    index.headers.get("content-security-policy"),
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
      "img-src 'self' data:; font-src data:; connect-src 'self' wss://remote.test; manifest-src 'self'; worker-src 'self'; " +
      "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );

  const asset = await fetch(`${bridge.http}/sub/icon.png`);
  assert.equal(asset.status, 200);
  assert.equal(asset.headers.get("content-type"), "image/png");
  assert.equal(asset.headers.get("cache-control"), "public, max-age=86400");

  const missing = await fetch(`${bridge.http}/../../etc/passwd`);
  const escaped = await fetch(`${bridge.http}/%2e%2e%2f%2e%2e%2fetc%2fpasswd`);
  const post = await fetch(`${bridge.http}/`, { method: "POST" });
  assert.equal(missing.status, 404);
  assert.equal(escaped.status, 404);
  assert.equal(post.status, 405);

  for (const response of [health, index, asset, missing, post]) {
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(response.headers.get("strict-transport-security"), "max-age=31536000");
  }
});

test("14. un WebSocket de telefono con otro Origin se rechaza", async () => {
  await start();
  const room = newRoom();
  const host = await openHost(bridge, room);
  await host.next();

  const foreign = bridge.connect("client", room.room, { origin: "https://otro.test" });
  const missing = bridge.connect("client", room.room, { origin: null });
  assert.equal(await foreign.closeCode(), "http 403");
  assert.equal(await missing.closeCode(), "http 403");
  assert.ok(await host.quiet());

  // El programa del PC no es un navegador: entra sin Origin (lo hace openHost).
  const good = await openClient(bridge, room, { origin: ORIGIN });
  assert.deepEqual(await good.next(), { t: "ready" });
});

test("15. X-Forwarded-For se ignora si la conexion no viene de TRUSTED_PROXY", async () => {
  const from = (ip) => ({ headers: { "X-Forwarded-For": ip } });

  // Sin proxy de confianza: cambiar la cabecera no sirve para burlar el limite por IP.
  await start({ MAX_CONNS_PER_IP: "2" });
  const a = await openHost(bridge, newRoom(), from("198.51.100.1"));
  const b = await openHost(bridge, newRoom(), from("198.51.100.2"));
  assert.deepEqual(await a.next(), { t: "ready" });
  assert.deepEqual(await b.next(), { t: "ready" });
  const c = bridge.connect("host", newRoom().room, from("198.51.100.3"));
  assert.equal(await c.closeCode(), 4429);
  await bridge.stop();

  // Con el proxy de confianza, cada direccion de la cabecera cuenta por separado...
  await start({ MAX_CONNS_PER_IP: "2", TRUSTED_PROXY: "127.0.0.0/8" });
  const d = await openHost(bridge, newRoom(), from("198.51.100.1"));
  const e = await openHost(bridge, newRoom(), from("198.51.100.1"));
  const f = await openHost(bridge, newRoom(), from("198.51.100.2"));
  for (const host of [d, e, f]) assert.deepEqual(await host.next(), { t: "ready" });
  // ...y lo que el cliente escriba a la izquierda no cuenta: manda la ultima.
  const g = bridge.connect("host", newRoom().room, from("203.0.113.9, 198.51.100.1"));
  assert.equal(await g.closeCode(), 4429);
});

// ── Mas alla de las 15 ─────────────────────────────────────────────

test("el PC recibe close cuando un telefono se va", async () => {
  await start();
  const { host, clients, cids } = await pair(bridge);
  clients[0].ws.close();
  assert.deepEqual(await host.next(), { t: "close", cid: cids[0] });
});

test("el PC que vuelve dentro de la gracia recupera su sala", async () => {
  await start({ ROOM_GRACE_MS: "400" });
  const { room, host } = await pair(bridge, 0);
  host.ws.close();
  await host.closeCode();

  const back = await openHost(bridge, room);
  assert.deepEqual(await back.next(), { t: "ready" });
  await sleep(550);
  assert.equal(bridge.stats().rooms, 1, "la gracia se cancela al volver");

  const phone = await openClient(bridge, room);
  assert.deepEqual(await phone.next(), { t: "ready" });
});

test("mensajes mal formados o inesperados se cierran con 4400", async () => {
  await start();
  const room = newRoom();

  const badRoom = bridge.connect("host", "corta");
  assert.equal(await badRoom.closeCode(), 4400);

  const notJson = bridge.connect("host", room.room);
  await notJson.send("hola");
  assert.equal(await notJson.closeCode(), 4400);

  const shortToken = bridge.connect("host", room.room);
  await shortToken.send({ t: "hello", hostAuth: "abc", clientAuth: room.clientAuthHash });
  assert.equal(await shortToken.closeCode(), 4400);

  const binaryFirst = bridge.connect("host", room.room);
  await binaryFirst.send(Buffer.from([1, 2, 3]));
  assert.equal(await binaryFirst.closeCode(), 4400);

  const { host, clients } = await pair(bridge);
  await clients[0].send({ t: "hello", auth: "x" }); // texto despues del saludo
  assert.equal(await clients[0].closeCode(), 4400);
  await host.next(); // close del telefono
  await host.send(Buffer.from([0, 0])); // sin sitio para el cid
  assert.equal(await host.closeCode(), 4400);
});

test("no se crean mas salas que el maximo: 4503", async () => {
  await start({ MAX_ROOMS: "1" });
  const first = await openHost(bridge, newRoom());
  assert.deepEqual(await first.next(), { t: "ready" });
  const second = await openHost(bridge, newRoom());
  assert.equal(await second.closeCode(), 4503);
});

test("una sala en espera sigue contando para la IP que la creo", async () => {
  await start({ MAX_CONNS_PER_IP: "2", ROOM_GRACE_MS: "300" });
  for (let i = 0; i < 2; i++) {
    const host = await openHost(bridge, newRoom());
    await host.next();
    host.ws.close();
    await host.closeCode();
  }
  await sleep(50);
  const blocked = bridge.connect("host", newRoom().room);
  assert.equal(await blocked.closeCode(), 4429);

  await sleep(400);
  const allowed = await openHost(bridge, newRoom());
  assert.deepEqual(await allowed.next(), { t: "ready" });
});

test("una conexion que no responde al ping se corta", async () => {
  await start({ PING_INTERVAL_MS: "100", PONG_TIMEOUT_MS: "300" });
  const { host, clients } = await pair(bridge);

  // El telefono deja de responder a los ping; el PC sigue respondiendo.
  clients[0].ws._receiver.removeAllListeners("ping");
  clients[0].ws._receiver.on("ping", () => {});

  assert.equal((await host.next(3_000)).t, "close");
  assert.equal(host.ws.readyState, host.ws.OPEN);
});

test("a un destinatario que no lee se le cierra en vez de acumular", async () => {
  await start({ MAX_PENDING_BYTES: "65536", MSG_RATE: "100000", MSG_BURST: "100000" });
  const { host, clients, cids } = await pair(bridge);

  clients[0].ws._socket.pause(); // el telefono deja de leer
  const frame = Buffer.concat([cidPrefix(cids[0]), Buffer.alloc(32 * 1024)]);
  for (let i = 0; i < 400; i++) await host.send(frame);

  assert.equal((await host.next(6_000)).t, "close");
  assert.equal(host.ws.readyState, host.ws.OPEN);
});
