# Servidor puente de LoL Remote: encargo de implementación

Este documento es el encargo completo para quien implemente el servidor. Está escrito para que no haga falta más contexto que este archivo y el repositorio.

## Qué es el proyecto y por qué hace falta un servidor

LoL Remote permite controlar el cliente de League of Legends desde el teléfono. Hoy funciona solo en la red local: un programa en el PC (`src/`, Rust) sirve una web móvil (`web/`, Preact) y reenvía al cliente de League una lista cerrada de peticiones. El teléfono habla directamente con el PC por HTTP.

Queremos que también funcione desde internet, con la web alojada en un dominio propio. Una web pública no puede llamar al PC de un usuario, así que hace falta una pieza intermedia: un **servidor puente** al que se conectan los dos lados y que pasa los mensajes de uno a otro.

```
Teléfono ──wss──▶ servidor puente ◀──wss── programa del PC ──▶ cliente de League
```

Tu trabajo es ese servidor. El programa del PC y la web se adaptarán después en este mismo repositorio para hablar el protocolo que se define aquí, así que **el protocolo de este documento es un contrato**: si necesitas cambiar algo, dilo en tu informe en vez de cambiarlo en silencio.

## El principio que manda sobre todo lo demás

**El servidor no debe poder leer ni fabricar órdenes.** Por él pasará el control de cuentas de League de otras personas. Si alguien lo compromete, el daño tiene que quedarse en "el servicio deja de funcionar", nunca en "el atacante controla a los usuarios".

Eso se consigue con cifrado de extremo a extremo entre el teléfono y el PC. Para el servidor, los datos son bytes opacos: los reenvía sin interpretarlos. No implementas el cifrado; solo tienes que no estorbarlo ni necesitar nunca el contenido.

De ahí salen varias decisiones que verás más abajo y que no son negociables:

- No hay cuentas, contraseñas ni base de datos. Todo el estado vive en memoria y se pierde al reiniciar, y está bien que así sea.
- No se registra el contenido de los mensajes, ni los identificadores de sala, ni los tokens.
- El servidor nunca conoce el secreto de una sala, solo valores derivados de él que no sirven para descifrar.

## Cómo se emparejan un PC y un teléfono (contexto)

Esto lo hacen el PC y la web, no tú, pero explica de dónde salen los valores que recibes.

1. El PC genera un secreto `S` de 32 bytes aleatorios.
2. Muestra un QR con `https://<dominio>/#<S en base64url>`. La parte tras `#` nunca viaja al servidor: el navegador no la envía.
3. Los dos lados derivan de `S`, con HKDF-SHA256 (sal vacía), cuatro valores:

| Etiqueta (`info`) | Tamaño | Para qué | ¿Lo ve el servidor? |
|---|---|---|---|
| `lolremote/v1/room` | 16 bytes | Identificador de la sala | Sí |
| `lolremote/v1/host` | 32 bytes | Demuestra que eres el PC de esa sala | Sí, al conectar el PC |
| `lolremote/v1/client` | 32 bytes | Demuestra que eres un teléfono autorizado | Sí, al conectar el teléfono |
| `lolremote/v1/key` | 32 bytes | Clave de cifrado de los datos | **Nunca** |

Todos los valores viajan como texto en base64url sin relleno: 22 caracteres para la sala, 43 para los tokens.

Conocer la sala y los tokens permite entrar en la sala, pero no leer ni escribir nada válido, porque sin la clave el otro extremo descarta el mensaje. Los tokens existen para que un desconocido no pueda ocupar o saturar una sala ajena.

## El protocolo

Dos puntos de entrada WebSocket, solo por TLS:

- `wss://<dominio>/ws/v1/host?room=<sala>` para el programa del PC.
- `wss://<dominio>/ws/v1/client?room=<sala>` para el teléfono.

Hay dos tipos de trama. Las de **texto** son mensajes de control en JSON y son las únicas que el servidor interpreta. Las **binarias** son datos cifrados que el servidor reenvía sin mirar.

### Conexión del PC

El primer mensaje, de texto, debe llegar en menos de 5 segundos:

```json
{ "t": "hello", "hostAuth": "<token host, 43 caracteres>", "clientAuth": "<SHA-256 del token client, en base64url>" }
```

- Si la sala no existe, se crea guardando `SHA-256(hostAuth)` y `clientAuth`.
- Si la sala existe y `SHA-256(hostAuth)` coincide, es el mismo PC que se reconecta: la conexión nueva sustituye a la antigua, que se cierra con el código 4409. Los teléfonos conectados se mantienen.
- Si la sala existe y no coincide, se cierra con 4403.

Respuesta en caso de éxito: `{ "t": "ready" }`.

Fíjate en que el PC entrega el *hash* del token de los teléfonos, no el token. Así el servidor puede comprobar a un teléfono sin haber conocido su token antes.

### Conexión del teléfono

Primer mensaje, también en menos de 5 segundos:

```json
{ "t": "hello", "auth": "<token client, 43 caracteres>" }
```

- Si la sala no existe o su PC no está conectado, se cierra con 4404. El teléfono reintentará por su cuenta.
- Si `SHA-256(auth)` no coincide con el `clientAuth` de la sala, se cierra con 4401.
- Si coincide, el servidor le asigna un identificador de conexión `cid` (entero sin signo de 32 bits, único dentro de la sala, nunca 0) y responde `{ "t": "ready" }`.

Al PC se le avisa con `{ "t": "open", "cid": 7 }` cuando entra un teléfono y con `{ "t": "close", "cid": 7 }` cuando se va.

Todas las comparaciones de tokens y hashes deben hacerse en tiempo constante.

### Datos

- **Teléfono → PC**: el teléfono envía una trama binaria. El servidor la entrega al PC anteponiendo 4 bytes con el `cid` del remitente (big-endian).
- **PC → teléfono**: el PC envía una trama binaria cuyos 4 primeros bytes son el `cid` de destino. El servidor quita esos 4 bytes y entrega el resto a ese teléfono. Si el `cid` no existe, la trama se descarta sin error.

Un teléfono nunca recibe datos de otro teléfono, ni puede dirigirse a otra sala.

### Desconexiones

- Si el PC se desconecta, se cierran sus teléfonos con 4404 y la sala se conserva 60 segundos por si vuelve. Pasado ese tiempo se borra.
- Cada 30 segundos el servidor envía un ping WebSocket. Una conexión que no responde en 75 segundos se cierra.

### Códigos de cierre

| Código | Significado |
|---|---|
| 4400 | Mensaje mal formado o inesperado |
| 4401 | Token de teléfono incorrecto |
| 4403 | La sala pertenece a otro PC |
| 4404 | La sala no existe o su PC no está conectado |
| 4408 | No llegó el `hello` a tiempo |
| 4409 | Sustituida por una conexión nueva del mismo PC |
| 4413 | Trama demasiado grande |
| 4429 | Demasiados mensajes o conexiones |
| 4503 | Servidor lleno |

## Límites

Son valores de partida. Hazlos configurables por variables de entorno, con estos valores por defecto.

| Límite | Valor | Motivo |
|---|---|---|
| Tamaño máximo de trama | 1 MiB | El PC parte los mensajes mayores; no hace falta más |
| Teléfonos por sala | 4 | Uso personal; más es sospechoso |
| Conexiones por IP | 20 | Frena abusos sin molestar a quien comparte red |
| Mensajes por conexión | 60 por segundo, con ráfaga de 120 | La web pregunta el estado una vez por segundo y pide muchas imágenes al cargar |
| Salas en total | 10 000 | Tope de memoria |
| Mensajes pendientes por conexión | 256, o 8 MiB | Si un extremo no lee, se le cierra en vez de acumular memoria |

Al superar un límite, cierra con el código que corresponda. No encoles sin tope ni intentes "aguantar".

## Archivos de la web

El mismo servidor entrega la web, que son archivos estáticos generados en `web/dist` con `npm run build` dentro de `web/`.

- `/` devuelve `index.html`. Sirve también el resto de archivos de esa carpeta.
- `/healthz` devuelve `200` con un texto corto, sin datos de uso.
- Cabeceras en todas las respuestas: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, y `Strict-Transport-Security` con un año.
- Política de contenido para `index.html`: la misma que hay en `src/http.rs` (constante `CSP`), cambiando `connect-src 'self'` por `connect-src 'self' wss://<dominio>`.
- `index.html` con `Cache-Control: no-store`. Los demás archivos pueden cachearse un día.

La web actual todavía no sabe hablar con el servidor puente; eso se añadirá después. Tu parte es que los archivos se sirvan bien y que el WebSocket funcione según el protocolo.

## Despliegue

El servidor de destino despliega con Docker a través de la herramienta `dknew` (`/usr/local/bin/dknew`), que clona el repositorio, levanta su `compose`, le asigna dominio y configura el flujo de despliegue. Esta sección se ajusta a lo que `dknew` exige; si al leer el script ves que pide algo distinto, manda lo que diga el script y cuéntamelo en el informe.

### Qué tipo de aplicación es

Un único contenedor con un proceso de Node que hace dos cosas en el mismo puerto: entrega archivos estáticos y atiende conexiones WebSocket de larga duración. No usa base de datos ni volúmenes, y no guarda nada en disco.

### Lo que `dknew` necesita en el repositorio

- **`compose.yml` y `Dockerfile` en la raíz** del repositorio. Sin `compose` en la raíz, `dknew` se detiene.
- **Puerto de host fijo**, escrito como número literal. Usa `"4900:80"`: el contenedor escucha en el 80 y el host publica el 4900. Ese puerto está libre; los ocupados son 22, 53, 80, 443, 3000, 3306, 4173, 4782, 4821, 5432, 5433, 6543, 20241, 25507, 25511, 25512, 41233 y 54329. Confirma que sigue libre antes de desplegar.
- **`container_name: lol-remote`**, para no chocar con los otros contenedores del servidor.
- **`env_file: [.env]`** en el servicio y un **`.env.example`** en la raíz con todas las variables y sus valores por defecto. El `.env` real no se sube: ya está en `.gitignore`.
- **`restart: unless-stopped`**.

### La imagen

El servidor tiene unos 5,6 GB libres, así que la imagen debe ser pequeña.

- Base `node:22-alpine` y compilación en varias etapas: una etapa compila la web (`npm ci` y `npm run build` dentro de `web/`), otra instala solo las dependencias de producción del servidor, y la final copia `web/dist` y el servidor.
- Añade un `.dockerignore` que deje fuera `target/`, `node_modules/`, `web/dist/`, `.git/` y `src/`. La carpeta `target/` del programa de Windows pesa cientos de megas y no hace falta para nada.
- El proceso corre con el usuario `node`, no como root. El sistema de archivos del contenedor puede ser de solo lectura (`read_only: true`), porque no se escribe nada.
- Incluye un `HEALTHCHECK` contra `/healthz`.

### Variables

Todas son de ejecución y van en `.env`. **No hace falta ninguna variable de compilación** (`VITE_*`): la web deducirá la dirección del WebSocket a partir de la página en la que está cargada, así que la misma imagen sirve para cualquier dominio. Si al implementar ves que necesitas una, es señal de que algo se ha acoplado de más; avísame.

| Variable | Por defecto | Para qué |
|---|---|---|
| `PORT` | `80` | Puerto dentro del contenedor |
| `PUBLIC_ORIGIN` | (obligatoria) | Dirección pública, p. ej. `https://remote.ejemplo.com`. Se usa en la política de contenido y para rechazar WebSockets cuya cabecera `Origin` no coincida |
| `TRUSTED_PROXY` | (vacía) | Rango de direcciones desde el que se acepta `X-Forwarded-For` |
| Los límites de la tabla anterior | Los indicados | Ajuste sin recompilar |

### Detrás del proxy del servidor

El dominio y el certificado los pone el proxy que gestiona `dknew`, no este contenedor. Hay tres cosas que comprobar ahí, porque son las que suelen fallar con WebSockets:

- **Que el proxy deja pasar la conexión WebSocket** (cabeceras `Upgrade` y `Connection`) y no la corta por inactividad antes de los 30 segundos del ping.
- **La IP real del cliente**. Con Docker, el proxy llega al contenedor desde la puerta de enlace de la red de Docker, no desde `127.0.0.1`. Acepta `X-Forwarded-For` solo si la conexión viene del rango indicado en `TRUSTED_PROXY`; en cualquier otro caso usa la dirección del socket. Sin esto, los límites por IP se pueden burlar o, peor, todos los usuarios cuentan como una sola IP y se bloquean entre sí.
- **Que el puerto 4900 no es alcanzable desde internet** saltándose el proxy. `dknew` lo bloquea en el cortafuegos; verifica desde fuera que es así.

La cabecera `Origin` solo se comprueba en `/ws/v1/client`, que es la que abre un navegador. El programa del PC no es un navegador y no la envía.

### Registros

Solo arranques, paradas, errores y contadores agregados (salas activas, conexiones, cierres por código), por la salida estándar del contenedor. Nada de identificadores de sala, tokens, contenido ni direcciones IP completas.

### Lo que no debes hacer sin confirmación

Hay 28 contenedores más en ese servidor. No los toques, y dime en el informe qué convive con este: que un fallo en otra aplicación dé acceso a este proceso es un riesgo que hay que conocer.

Pregunta al dueño del servidor antes de: abrir puertos, cambiar la configuración de un proxy que ya sirva otros sitios, tocar registros DNS, instalar paquetes del sistema o borrar imágenes y volúmenes para ganar espacio.

### Visibilidad del repositorio

Este repositorio es **público** por decisión de su dueño. Las notas de `dknew` hablan de un repositorio privado. Comprueba en el script si eso es un requisito real o solo la costumbre; si de verdad lo exige, no cambies la visibilidad: avisa y que lo decida el dueño.

## Dónde poner el código

- El servidor, dentro de una carpeta nueva `server/`.
- En la raíz solo los archivos que `dknew` y Docker necesitan ahí: `compose.yml`, `Dockerfile`, `.dockerignore` y `.env.example`.
- Trabaja en una rama llamada `servidor` y fusiónala en `main` cuando las pruebas pasen, si `dknew` despliega desde `main`.
- No modifiques `src/` ni `web/`. Si ves algo ahí que choque con el protocolo, anótalo en el informe.
- Incluye en `server/README.md` cómo configurarlo, probarlo en local y actualizarlo.

## Cómo saber que está terminado

Escribe pruebas automáticas que arranquen el servidor y usen clientes WebSocket simulados para los dos papeles. El trabajo está hecho cuando estas pruebas pasan:

1. Un PC crea una sala y un teléfono con el token correcto entra; ambos reciben `ready` y el PC recibe `open`.
2. Una trama binaria del teléfono llega al PC con el `cid` correcto delante, y el resto de bytes idéntico.
3. Una trama del PC dirigida a un `cid` llega solo a ese teléfono, sin los 4 bytes, estando conectados dos teléfonos.
4. Un teléfono con token incorrecto se cierra con 4401 y el PC no recibe nada.
5. Un segundo PC con otro `hostAuth` sobre la misma sala se cierra con 4403.
6. El mismo PC reconectando sustituye a su conexión anterior (4409) y conserva a los teléfonos.
7. Un teléfono que entra sin PC conectado se cierra con 4404.
8. Al desconectarse el PC, sus teléfonos se cierran con 4404 y la sala desaparece pasado el tiempo de gracia.
9. Una conexión que no envía `hello` se cierra con 4408.
10. Una trama mayor que el límite se cierra con 4413.
11. Superar el ritmo de mensajes se cierra con 4429.
12. El quinto teléfono de una sala se rechaza.
13. `/healthz` responde 200 y `/` entrega `index.html` con las cabeceras indicadas.
14. Un WebSocket a `/ws/v1/client` con una cabecera `Origin` distinta de `PUBLIC_ORIGIN` se rechaza.
15. `X-Forwarded-For` se ignora cuando la conexión no viene de `TRUSTED_PROXY`.

Además de las pruebas, comprueba a mano el despliegue real: que el dominio responde por HTTPS, que el WebSocket conecta a través del proxy y que una sala funciona de extremo a extremo con los clientes simulados contra el servidor ya publicado.

## Qué necesito que me devuelvas

Un informe breve con:

- Qué dependencias elegiste y por qué, y el tamaño final de la imagen.
- El dominio y cómo quedó montado (proxy, contenedor, puerto, variables).
- El resultado de cada una de las 15 pruebas, y de la comprobación sobre el servidor publicado.
- Cualquier punto del protocolo que hayas tenido que interpretar o que creas que conviene cambiar, separado claramente de lo que implementaste tal cual.
- Qué más corre en ese servidor.
- Lo que haya quedado sin hacer o pendiente de confirmación.

Di con claridad qué has verificado y qué solo supones.
