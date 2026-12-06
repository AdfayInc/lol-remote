# LoL Remote

Controla el cliente de League of Legends desde el teléfono: crear sala, buscar y aceptar partida, elegir campeón, runas, hechizos, amigos y chat, sin estar delante del PC.

Es un programa pequeño para Windows que abre una ventana con un código QR. Lo escaneas con el teléfono y se abre la web de control. Tiene dos modos:

- **Internet** (por defecto): funciona desde cualquier red, también con datos móviles, a través de un servidor puente. Todo va cifrado de extremo a extremo entre el teléfono y tu PC: el servidor no puede leer ni fabricar órdenes.
- **Wi-Fi**: el teléfono habla directamente con tu PC en la red local. No interviene ningún servidor.

## Qué puedes hacer

- **Antes de la partida**: elegir cola, cambiar de modo, roles, invitar amigos, aceptar invitaciones, buscar y aceptar partida (también automáticamente).
- **Selección de campeón**: elegir y banear, hechizos, aspecto y cromas, runas propias o recomendadas, intercambios con compañeros, banca y "volver a tirar" en ARAM. La pantalla se adapta a cada modo: reclutamiento, selección simultánea, aleatorio o Partida Casual.
- **Amigos**: ver quién está conectado y chatear.
- **Runas**: crear, editar, activar y borrar páginas.
- **Objetos**: crear y editar conjuntos de objetos, que luego aparecen en la tienda del juego.

No hace nada dentro de la partida. Comprar objetos o elegir aumentos desde fuera del juego exigiría simular entradas, que es lo que prohíben las reglas de Riot.

## Cómo usarlo

Descarga `lolRemote.exe` desde la [última versión](https://github.com/AdfayInc/lol-remote/releases/latest). No necesita instalación; para quitarlo, borra el archivo.

1. Abre League of Legends.
2. Abre `lolRemote.exe`.
3. Si Windows pregunta por el firewall, permite el acceso en redes privadas.
4. Escanea el código QR con el teléfono, conectado a la misma Wi-Fi.

Para usarlo a pantalla completa, añade la página a la pantalla de inicio del teléfono.

Si prefieres que no intervenga ningún servidor, elige **Wi-Fi** en la ventana y escanea ese código con el teléfono en la misma red. El programa solo se conecta al servidor mientras el modo Internet esté elegido, y recuerda tu elección.

Si crees que alguien más ha visto tu código, pulsa **Nuevo enlace** en la ventana: los anteriores, de los dos modos, dejan de funcionar al instante.

## Compilar

Hace falta [Rust](https://rustup.rs) y [Node.js](https://nodejs.org). La web se compila primero, porque el programa la lleva dentro:

```powershell
cd web
npm install
npm run build
cd ..
cargo build --release
```

El resultado queda en `target\release\lolRemote.exe`.

### Trabajar en la web sin abrir el juego

```powershell
cd web
npm run dev
```

Abre `http://localhost:5173/?mock=ChampSelect` para usar un cliente simulado. Valores de `mock`: `None`, `Lobby`, `Matchmaking`, `ReadyCheck`, `ChampSelect`, `InProgress`, `Reconnect`, `EndOfGame`, `Offline`. Se puede combinar con `&mode=blind` o `&mode=aram`, con `&queue=480` y con `&tab=friends|runes|items`.

Sin `?mock`, el servidor de desarrollo reenvía las llamadas al `lolRemote.exe` que esté abierto.

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/` | El programa de Windows, en Rust |
| `src/http.rs` | Controles de acceso y lista de rutas permitidas |
| `src/lcu.rs` | Detección del cliente y reenvío de peticiones |
| `src/relay.rs` | Modo Internet: conexión con el servidor puente y cifrado de extremo a extremo |
| `src/relay.rs` | Modo Internet: conexión con el servidor puente y cifrado de extremo a extremo |
| `src/ui.rs` | La ventana (QR, enlace, estado) |
| `web/` | La web del teléfono: Vite, Preact y signals |
| `web/src/state/` | Estado, bucle de sondeo y acciones |
| `web/src/views/` | Pantallas: partida, amigos, runas, objetos |
| `web/src/remote/` | Lado del teléfono del modo Internet |
| `web/src/remote/` | Lado del teléfono del modo Internet |
| `web/src/dev/` | Cliente simulado para desarrollo |
| `server/` | Servidor puente (Node), con su `Dockerfile` y `compose.yml` en la raíz |
| `server/` | Servidor puente (Node), con su `Dockerfile` y `compose.yml` en la raíz |

## Seguridad

- Solo acepta conexiones de la red local.
- Cada dispositivo necesita el enlace con su clave de 128 bits, que va en el código QR.
- Solo se reenvía al cliente una lista cerrada de rutas y operaciones. Quedan fuera la tienda, el botín, los ajustes de la cuenta y borrar amigos.
- Rechaza peticiones hechas desde otras páginas web y bloquea durante un minuto a quien falla la clave diez veces.

En modo Wi-Fi la conexión entre el teléfono y el PC va sin cifrar, como cualquier servicio en una red local. Úsalo así en tu red de casa, no en una Wi-Fi pública o compartida.

En modo Internet todo va cifrado con una clave que solo tienen tu teléfono y tu PC (viaja en el código QR y nunca llega al servidor). Cada conexión usa claves nuevas y los mensajes van numerados, así que el servidor tampoco puede repetir una orden antigua. La lista de rutas permitidas es la misma y se aplica en tu PC. El formato está descrito en [src/relay.rs](src/relay.rs) y el servidor en [docs/servidor-puente.md](docs/servidor-puente.md).

## Privacidad

LoL Remote no recopila datos ni tiene cuentas, analítica o telemetría. Se comunica con el cliente de League de tu propio PC y con los dispositivos que tú conectes escaneando el código. En el modo Internet, que es el que viene elegido, se conecta al servidor puente (`lolremote.adfay.io`), que reenvía datos cifrados que no puede leer y no guarda nada. En el modo Wi-Fi no se conecta a ningún servidor.

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Committers and reviewers: [AdfayInc](https://github.com/AdfayInc)
- Approvers: [AdfayInc](https://github.com/AdfayInc)

Las versiones publicadas se compilan desde este repositorio con [GitHub Actions](.github/workflows/release.yml), en máquinas de GitHub, y cada firma se aprueba a mano. Solo se firman archivos generados a partir de este código.

## Licencia

[MIT](LICENSE).

## Aviso

LoL Remote no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie involucrado oficialmente en la producción o gestión de League of Legends. League of Legends y Riot Games son marcas comerciales o marcas registradas de Riot Games, Inc.

Usa la API local del cliente, que Riot no documenta ni garantiza: puede dejar de funcionar con cualquier actualización.
