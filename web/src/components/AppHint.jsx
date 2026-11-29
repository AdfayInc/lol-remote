import { X } from "lucide-preact";
import { useState } from "preact/hooks";
import { canFullscreen, fullscreen, isIOS, standalone, toggleFullscreen } from "../lib/device.js";
import { Button } from "./Button.jsx";

function dismissed() {
  try {
    return localStorage.getItem("hint") === "1";
  } catch {
    return false;
  }
}

// Explica, una sola vez, como usarla a pantalla completa. Desaparece al cerrarla
// o en cuanto ya se esta usando asi.
export function AppHint() {
  const [hidden, setHidden] = useState(dismissed);
  if (hidden || standalone || fullscreen.value || !(isIOS || canFullscreen)) return null;

  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem("hint", "1");
    } catch {}
  };

  return (
    <div class="invites">
      <div class="cut notice hint-box">
        <button type="button" class="icon-btn" aria-label="Cerrar aviso" onClick={close}>
          <X size={20} />
        </button>
        {isIOS ? (
          <p>
            <b>Úsala como una app.</b> Toca Compartir en Safari y elige «Añadir a pantalla de inicio». Se abrirá a pantalla completa.
          </p>
        ) : (
          <>
            <p>
              <b>Úsala a pantalla completa.</b> Para tenerla siempre a mano, añádela a la pantalla de inicio desde el menú del navegador.
            </p>
            <div class="notice-actions">
              <Button variant="hex" onClick={toggleFullscreen}>
                Pantalla completa
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
