import { AutoAccept } from "../../components/AutoAccept.jsx";
import { remote } from "../../remote/transport.js";
import { online } from "../../state/store.js";

// En modo Internet hay mas motivos para no tener conexion que "League esta cerrado".
const REMOTE = {
  connecting: ["Conectando con tu PC…", ""],
  "pc-offline": ["Tu PC no está conectado", "Abre lolRemote en tu PC y elige el modo Internet."],
  denied: ["Este enlace ya no es válido", "Escanea de nuevo el código QR que muestra lolRemote en tu PC."],
  unsupported: ["Este navegador no puede usar el modo Internet", "Ábrelo en Chrome o Safari, con una dirección que empiece por https."],
};

export function Offline() {
  const [title, lead] =
    REMOTE[remote.value] ||
    (online.value === null ? ["Conectando…", ""] : ["Cliente no detectado", "Abre League of Legends en tu PC. Se conecta solo."]);
  return (
    <div class="view">
      <div class="hero">
        <span class="beacon" aria-hidden="true" />
        <h1 class="title">{title}</h1>
        {lead && <p class="lead">{lead}</p>}
      </div>
      <div class="end">
        <AutoAccept />
      </div>
    </div>
  );
}
