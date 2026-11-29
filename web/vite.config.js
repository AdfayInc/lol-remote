import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// En desarrollo, /lcu se reenvia al lol-remote.exe que ya este abierto,
// usando el mismo token que guarda en %APPDATA%\lol-remote\token.txt.
function token() {
  try {
    return readFileSync(join(process.env.APPDATA ?? "", "lol-remote", "token.txt"), "utf8").trim();
  } catch {
    return "";
  }
}

export default defineConfig({
  // Todo (JS, CSS, fuentes) acaba dentro de dist/index.html, que el .exe incrusta.
  plugins: [preact(), viteSingleFile()],
  build: { target: "es2020" },
  server: {
    host: true,
    proxy: {
      "/lcu": { target: "http://127.0.0.1:7878", headers: { Cookie: `k=${token()}` } },
    },
  },
});
