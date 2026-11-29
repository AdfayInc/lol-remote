// Service worker del modo Internet.
//
// La app pide todo a /lcu/… (datos e imagenes), igual que en Wi-Fi. Aqui no hay un PC al
// otro lado de esa direccion, asi que este archivo intercepta esas peticiones y se las pasa
// a la pagina, que las envia cifradas a tu PC por el servidor puente (ver src/remote/).
// Asi el resto de la app no necesita saber en que modo esta.

const ASSETS = "lol-assets-v1"; // iconos del juego: no cambian y no son privados

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/lcu/")) return;
  event.respondWith(viaPage(event, url));
});

const offline = () =>
  new Response('{"error":"client_offline"}', { status: 503, headers: { "Content-Type": "application/json" } });

async function viaPage(event, url) {
  const request = event.request;
  const path = url.pathname.slice(4) + url.search;
  const cacheable = request.method === "GET" && path.startsWith("/lol-game-data/assets/");

  if (cacheable) {
    const hit = await caches.open(ASSETS).then(c => c.match(url.href));
    if (hit) return hit;
  }

  const page = (await self.clients.get(event.clientId)) || (await self.clients.matchAll({ type: "window" }))[0];
  if (!page) return offline();

  const body = request.method === "GET" || request.method === "HEAD" ? null : await request.text();
  const reply = await new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = e => resolve(e.data);
    setTimeout(() => resolve(null), 20000);
    page.postMessage({ t: "lcu", m: request.method, p: path, b: body }, [channel.port2]);
  });
  if (!reply || !reply.s) return offline();

  const response = new Response(reply.body && reply.body.byteLength ? reply.body : null, {
    status: reply.s,
    headers: { "Content-Type": reply.t || "application/json" },
  });
  if (cacheable && reply.s === 200) {
    const copy = response.clone();
    event.waitUntil(caches.open(ASSETS).then(c => c.put(url.href, copy)));
  }
  return response;
}
