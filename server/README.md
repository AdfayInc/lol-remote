# Servidor puente

Pasa mensajes entre el teléfono y el programa del PC cuando no están en la misma red, y entrega la web. El protocolo y las decisiones de diseño están en [`docs/servidor-puente.md`](../docs/servidor-puente.md); aquí solo se explica cómo configurarlo, probarlo y actualizarlo.

Es un único proceso de Node, sin base de datos ni disco: las salas viven en memoria y se pierden al reiniciar. Los datos van cifrados de extremo a extremo y el servidor los reenvía sin leerlos.

## Configuración

Todas las variables son de ejecución y van en `.env`, en la raíz del repositorio (hay un `.env.example`).

| Variable | Por defecto | Para qué |
|---|---|---|
| `PUBLIC_ORIGIN` | obligatoria | Dirección pública, p. ej. `https://remote.ejemplo.com`. Va en la política de contenido, y los teléfonos cuya cabecera `Origin` no coincida se rechazan |
| `TRUSTED_PROXY` | vacía | Rangos (CIDR) desde los que llega el proxy. Solo desde ahí se acepta `X-Forwarded-For` |
| `PORT` | `80` | Puerto dentro del contenedor |
| `MAX_FRAME_BYTES` | `1048576` | Tamaño máximo de trama |
| `MAX_CLIENTS_PER_ROOM` | `4` | Teléfonos por sala |
| `MAX_CONNS_PER_IP` | `20` | Conexiones por IP |
| `MSG_RATE` / `MSG_BURST` | `60` / `120` | Mensajes por segundo y ráfaga, por conexión |
| `MAX_ROOMS` | `10000` | Salas en total |
| `MAX_PENDING_MSGS` / `MAX_PENDING_BYTES` | `256` / `8388608` | Mensajes pendientes de entregar a una conexión |

`TRUSTED_PROXY` importa: detrás de un proxy, sin ella todos los usuarios cuentan como una sola IP y se bloquean entre sí al llegar a 20 conexiones. Con Docker, el proxy del host llega al contenedor desde la puerta de enlace de la red del compose; se ve con:

```sh
docker network inspect lol-remote_default -f '{{(index .IPAM.Config 0).Gateway}}'
```

## Probarlo en local

Hace falta Node 22.

```sh
cd server
npm install
npm test
```

Las pruebas arrancan el servidor en un puerto libre y simulan al PC y al teléfono. Las 15 primeras son las del encargo, con el mismo número.

Para levantarlo a mano, compila antes la web (`npm install && npm run build` dentro de `web/`) y luego:

```sh
PUBLIC_ORIGIN=http://localhost:8080 PORT=8080 npm start
```

## Desplegarlo y actualizarlo

En el servidor se despliega con `dknew`: clona el repositorio, bloquea el puerto 4900 en el cortafuegos, pide el `.env` y levanta el `compose.yml` de la raíz. Si se le pide, deja configurado el despliegue automático: cada cambio en `main` reconstruye y reinicia el contenedor.

Al reiniciar se cierran todas las conexiones y se pierden las salas. El PC y los teléfonos se reconectan solos y la sala se vuelve a crear con el mismo código QR.

Para cambiar una variable: `dknew`, el nombre del proyecto y la opción 3.

## Registros

`docker logs lol-remote` muestra una línea JSON por arranque, parada o error, y cada minuto, si algo ha cambiado, los contadores: salas, conexiones de PC y de teléfono, y cierres por código. Nunca aparecen salas, tokens, contenido ni direcciones IP.

## Estructura

| Archivo | Contenido |
|---|---|
| `src/main.js` | Arranque, señales y registro |
| `src/config.js` | Variables de entorno |
| `src/server.js` | Servidor HTTP: une la web y el puente |
| `src/relay.js` | Salas, saludo, reenvío de tramas y límites |
| `src/static.js` | Archivos de la web, `/healthz` y cabeceras |
| `src/ip.js` | IP real del cliente detrás del proxy |
| `test/` | Pruebas con clientes simulados |

La única dependencia es [`ws`](https://github.com/websockets/ws).
