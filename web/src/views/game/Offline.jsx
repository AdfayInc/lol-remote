import { AutoAccept } from "../../components/AutoAccept.jsx";
import { online } from "../../state/store.js";

export function Offline() {
  const connecting = online.value === null;
  return (
    <div class="view">
      <div class="hero">
        <span class="beacon" aria-hidden="true" />
        <h1 class="title">{connecting ? "Conectando…" : "Cliente no detectado"}</h1>
        {!connecting && <p class="lead">Abre League of Legends en tu PC. Se conecta solo.</p>}
      </div>
      <div class="end">
        <AutoAccept />
      </div>
    </div>
  );
}
