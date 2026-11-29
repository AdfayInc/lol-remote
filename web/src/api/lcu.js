// Cliente del puente: todo pasa por /lcu/<ruta del cliente de League>.
import { mockApi, mockAsset } from "../dev/mock.js";
import { whenReady } from "../remote/transport.js";

// Solo en `npm run dev` con ?mock=<fase> en la URL; en la build final se elimina.
const MOCK = import.meta.env.DEV && new URLSearchParams(location.search).has("mock");

export class Offline extends Error {}

export const asset = path => (MOCK ? mockAsset(path) : "/lcu" + path);
export const champIcon = id => asset(`/lol-game-data/assets/v1/champion-icons/${id}.png`);

export async function api(method, path, body) {
  if (MOCK) {
    return mockApi(method, path, body).catch(e => {
      throw e.status === 503 ? new Offline("offline") : e;
    });
  }

  await whenReady(); // modo Internet: no pedir nada hasta tener la conexion cifrada

  const opt = { method, headers: {} };
  if (body !== undefined) {
    opt.headers["Content-Type"] = "application/json";
    opt.body = JSON.stringify(body);
  }

  let r;
  try {
    r = await fetch("/lcu" + path, opt);
  } catch {
    throw new Offline("PC no disponible");
  }
  if (r.status === 503) throw new Offline("offline");
  if (r.status === 401) {
    location.reload();
    throw new Offline("auth");
  }

  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  if (!r.ok) {
    const e = new Error((data && data.message) || "Error " + r.status);
    e.status = r.status;
    throw e;
  }
  return data;
}
