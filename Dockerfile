# Servidor puente de LoL Remote: un proceso de Node que entrega la web y
# atiende los WebSocket. Ver docs/servidor-puente.md y server/README.md.

# 1) Compila la web (web/dist).
FROM node:22-alpine AS web
WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# 2) Solo las dependencias de produccion del servidor.
FROM node:22-alpine AS deps
WORKDIR /build/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# 3) Imagen final: el servidor y la web ya compilada.
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=80
WORKDIR /app
COPY --from=deps /build/server/node_modules server/node_modules
COPY server/package.json server/
COPY server/src server/src
COPY --from=web /build/web/dist web/dist
USER node
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["node", "server/src/main.js"]
