import { X } from "lucide-preact";
import { closeSheet } from "../state/store.js";

// Panel que sube desde abajo, para elegir algo sin salir de la pantalla.
export function Sheet({ title, children }) {
  return (
    <div class="sheet-wrap" onClick={e => e.target === e.currentTarget && closeSheet()}>
      <div class="sheet" role="dialog" aria-label={title}>
        <header class="sheet-head">
          <h2 class="sub">{title}</h2>
          <button type="button" class="icon-btn" aria-label="Cerrar" onClick={closeSheet}>
            <X size={22} />
          </button>
        </header>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}
