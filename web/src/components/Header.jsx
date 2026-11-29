import { Maximize, Minimize } from "lucide-preact";
import { PHASE_LABEL } from "../lib/constants.js";
import { canFullscreen, fullscreen, toggleFullscreen } from "../lib/device.js";
import { online, phase } from "../state/store.js";

export function Header() {
  const on = online.value;
  const label = on === null ? "Conectando…" : !on ? "Sin conexión" : PHASE_LABEL[phase.value] || phase.value;
  const full = fullscreen.value;
  return (
    <header class="top">
      <span class="brand">LoL Remote</span>
      <span class={`status ${on ? "on" : ""}`}>
        <i aria-hidden="true" />
        {label}
      </span>
      {canFullscreen && (
        <button type="button" class="icon-btn" aria-label={full ? "Salir de pantalla completa" : "Pantalla completa"} onClick={toggleFullscreen}>
          {full ? <Minimize size={20} /> : <Maximize size={20} />}
        </button>
      )}
    </header>
  );
}
