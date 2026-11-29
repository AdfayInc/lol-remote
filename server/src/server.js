// Un solo servidor HTTP: entrega la web y atiende los WebSocket del puente.

import { createServer } from "node:http";
import { createRelay } from "./relay.js";
import { createStaticHandler } from "./static.js";

export function createBridge(config, { log = () => {} } = {}) {
  const serveStatic = createStaticHandler(config);
  const relay = createRelay(config);

  const server = createServer(serveStatic);
  server.on("upgrade", relay.handleUpgrade);

  let statsTimer = null;
  let lastStats = "";
  if (config.statsIntervalMs > 0) {
    statsTimer = setInterval(() => {
      const stats = relay.stats();
      const text = JSON.stringify(stats);
      if (text === lastStats) return; // sin cambios no se escribe nada
      lastStats = text;
      log("stats", stats);
    }, config.statsIntervalMs);
    statsTimer.unref();
  }

  return {
    stats: relay.stats,
    listen(port = config.port, host) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          resolve(server.address().port);
        });
      });
    },
    close() {
      clearInterval(statsTimer);
      relay.shutdown();
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
