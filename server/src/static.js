// Archivos de la web (web/dist) y /healthz.
//
// Los archivos se leen una sola vez al arrancar y se sirven desde memoria: asi
// una peticion nunca toca el disco y no hay forma de salirse de la carpeta.

import { readdirSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".txt"]);

const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000",
};

// La misma politica que src/http.rs (constante CSP), con el WebSocket del dominio.
function contentPolicy(wsOrigin) {
  return (
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
    // worker-src: el service worker (/sw.js) que lleva las peticiones de la app por la conexion cifrada.
    `img-src 'self' data:; font-src data:; connect-src 'self' ${wsOrigin}; manifest-src 'self'; worker-src 'self'; ` +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  );
}

function loadFiles(dir) {
  const files = new Map();
  const walk = (current, prefix) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      const urlPath = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(full, urlPath);
      } else if (entry.isFile()) {
        const ext = extname(entry.name).toLowerCase();
        const body = readFileSync(full);
        const file = { body, type: TYPES[ext] ?? "application/octet-stream" };
        if (COMPRESSIBLE.has(ext) && body.length > 1024) {
          file.br = brotliCompressSync(body);
          file.gzip = gzipSync(body);
        }
        files.set(urlPath, file);
      }
    }
  };
  walk(dir, "");
  return files;
}

export function createStaticHandler(config) {
  const files = loadFiles(config.webDir);
  if (!files.has("/index.html")) {
    throw new Error(`No se encontro index.html en ${config.webDir}: compila antes la web`);
  }
  const csp = contentPolicy(config.wsOrigin);

  function send(req, res, status, headers, body) {
    res.writeHead(status, { ...BASE_HEADERS, ...headers, "Content-Length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
  }

  function plain(req, res, status, text, extra = {}) {
    send(
      req,
      res,
      status,
      { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra },
      Buffer.from(text),
    );
  }

  return function handle(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return plain(req, res, 405, "Metodo no permitido\n", { Allow: "GET, HEAD" });
    }

    let path;
    try {
      path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return plain(req, res, 400, "Peticion no valida\n");
    }

    if (path === "/healthz") return plain(req, res, 200, "ok\n");
    if (path === "/") path = "/index.html";

    const file = files.get(path);
    if (!file) return plain(req, res, 404, "No encontrado\n");

    const headers = { "Content-Type": file.type, Vary: "Accept-Encoding" };
    if (path === "/index.html") {
      headers["Cache-Control"] = "no-store";
      headers["Content-Security-Policy"] = csp;
    } else {
      headers["Cache-Control"] = "public, max-age=86400";
    }

    let body = file.body;
    const accepted = String(req.headers["accept-encoding"] ?? "");
    if (file.br && /\bbr\b/.test(accepted)) {
      body = file.br;
      headers["Content-Encoding"] = "br";
    } else if (file.gzip && /\bgzip\b/.test(accepted)) {
      body = file.gzip;
      headers["Content-Encoding"] = "gzip";
    }
    send(req, res, 200, headers, body);
  };
}

export { BASE_HEADERS };
