// Direccion real del cliente, con o sin proxy delante.

import { isIP } from "node:net";

// "::ffff:1.2.3.4" es una direccion IPv4 vista por un socket IPv6.
function normalize(address) {
  if (!address) return "";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  return mapped ? mapped[1] : address.toLowerCase();
}

function isTrusted(list, address) {
  const family = isIP(address);
  if (family === 0) return false;
  return list.check(address, family === 4 ? "ipv4" : "ipv6");
}

// X-Forwarded-For solo cuenta si la conexion llega desde un proxy de confianza.
// Se lee de derecha a izquierda y se toma la primera direccion que no sea un
// proxy propio: lo que haya mas a la izquierda lo pudo escribir el cliente.
export function clientAddress(req, trustedProxies) {
  const remote = normalize(req.socket.remoteAddress);
  if (!trustedProxies || !isTrusted(trustedProxies, remote)) return remote;

  const hops = String(req.headers["x-forwarded-for"] ?? "")
    .split(",")
    .map((hop) => normalize(hop.trim()))
    .filter(Boolean);
  for (let i = hops.length - 1; i >= 0; i--) {
    if (isIP(hops[i]) === 0) break;
    if (!isTrusted(trustedProxies, hops[i])) return hops[i];
  }
  return remote;
}

// Clave para los limites por IP. En IPv6 se agrupa por /64, que es lo que suele
// tener un solo abonado: contar direcciones sueltas no limitaria nada.
export function limitKey(address) {
  if (isIP(address) !== 6) return address;
  const [head, tail = ""] = address.split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = address.includes("::")
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right]
    : left;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
