// Arranque del servidor puente de LoL Remote.

import { loadConfig } from "./config.js";
import { createBridge } from "./server.js";

// Registro por la salida estandar: arranques, paradas, errores y contadores.
function log(event, data = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...data }));
}

let config;
try {
  config = loadConfig();
} catch (error) {
  log("config_error", { message: error.message });
  process.exit(1);
}

let bridge;
try {
  bridge = createBridge(config, { log });
  const port = await bridge.listen();
  log("start", { port, origin: config.publicOrigin, trustedProxy: Boolean(config.trustedProxies) });
} catch (error) {
  log("start_error", { message: error.message });
  process.exit(1);
}

let stopping = false;
async function stop(signal) {
  if (stopping) return;
  stopping = true;
  log("stop", { signal, ...bridge.stats() });
  setTimeout(() => process.exit(0), 5_000).unref();
  await bridge.close();
  process.exit(0);
}
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));

// Un fallo inesperado no debe dejar el proceso a medias: se anota y Docker lo reinicia.
process.on("uncaughtException", (error) => {
  log("error", { message: error.message, stack: error.stack });
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  log("error", { message: String(reason?.message ?? reason) });
  process.exit(1);
});
