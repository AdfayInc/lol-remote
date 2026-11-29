import { ArrowLeftRight } from "lucide-preact";
import { champIcon } from "../../../api/lcu.js";
import { Button } from "../../../components/Button.jsx";
import { POSITION_NAME, SWAP_KINDS } from "../../../lib/constants.js";
import { swap } from "../../../state/actions.js";
import { champName } from "../../../state/champSelect.js";
import { openSheet } from "../../../state/store.js";

// Como llamar a un compañero: su nombre si es visible, o su campeon o posicion si no.
export function whoIs(vm, cell) {
  const m = vm.team.find(x => x.cell === cell);
  return m?.name || champName(m?.id) || POSITION_NAME[m?.position] || "Tu compañero";
}

const face = m => (m.id ? { backgroundImage: `url("${champIcon(m.id)}")` } : undefined);

export function Teams({ vm }) {
  const canSwap = cell => vm.swaps.some(s => s.cellId === cell && s.state === "AVAILABLE");
  const bans = vm.myBans.length + vm.theirBans.length > 0;
  return (
    <div class="lineup">
      <div class="teams">
        <div class="team">
          {vm.team.map(m =>
            !m.me && canSwap(m.cell) ? (
              <button
                type="button"
                key={m.cell}
                class={`slot swappable ${m.locked ? "" : "intent"}`}
                style={face(m)}
                aria-label={`Intercambiar con ${whoIs(vm, m.cell)}`}
                onClick={() => openSheet("swap", { cell: m.cell })}
              >
                <ArrowLeftRight size={13} aria-hidden="true" />
              </button>
            ) : (
              <div key={m.cell} class={`slot ${m.me ? "me" : ""} ${m.locked ? "" : "intent"}`} style={face(m)} />
            ),
          )}
        </div>
        {/* El rival solo se ve en reclutamiento; en otros modos no hay nada que enseñar. */}
        {(vm.style === "draft" ? vm.enemy.length > 0 : vm.enemy.some(m => m.id)) && (
          <div class="team enemy">
            {vm.enemy.map(m => (
              <div key={m.cell} class={`slot ${m.locked ? "" : "intent"}`} style={face(m)} />
            ))}
          </div>
        )}
      </div>
      {bans && (
        <div class="bans">
          <span>Baneos</span>
          <div class="ban-list">
            {vm.myBans.map(id => (
              <img key={id} src={champIcon(id)} alt={champName(id)} />
            ))}
          </div>
          <div class="ban-list theirs">
            {vm.theirBans.map(id => (
              <img key={id} src={champIcon(id)} alt={champName(id)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Peticiones de intercambio que te han hecho o que has enviado.
export function SwapNotices({ vm }) {
  const active = vm.swaps.filter(s => s.state === "RECEIVED" || s.state === "SENT");
  if (!active.length) return null;
  return (
    <div class="stack">
      {active.map(s => {
        const who = whoIs(vm, s.cellId);
        return (
          <div class="cut notice" key={s.kind + s.id}>
            {s.state === "RECEIVED" ? (
              <>
                <p>
                  <b>{who}</b> {SWAP_KINDS[s.kind].wants}.
                </p>
                <div class="notice-actions">
                  <Button variant="quiet" onClick={() => swap(s.kind, s.id, "decline")}>
                    Rechazar
                  </Button>
                  <Button variant="hex" onClick={() => swap(s.kind, s.id, "accept")}>
                    Aceptar
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Esperando la respuesta de <b>{who}</b>…
                </p>
                <div class="notice-actions">
                  <Button variant="quiet" onClick={() => swap(s.kind, s.id, "cancel")}>
                    Cancelar petición
                  </Button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
