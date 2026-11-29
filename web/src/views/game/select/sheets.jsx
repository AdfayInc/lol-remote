import { asset } from "../../../api/lcu.js";
import { Button } from "../../../components/Button.jsx";
import { Sheet } from "../../../components/Sheet.jsx";
import { SWAP_KINDS } from "../../../lib/constants.js";
import { setSkin, setSpell, swap } from "../../../state/actions.js";
import { Pencil } from "lucide-preact";
import { applyRecommended, recPages, replaceFor, skins, spells } from "../../../state/loadout.js";
import { activatePage, loadPages, pages, runeData } from "../../../state/runes.js";
import { closeSheet, tab } from "../../../state/store.js";
import { whoIs } from "./Teams.jsx";

export function SpellSheet({ vm, slot }) {
  const data = spells.value;
  const current = slot === 1 ? vm.me.spell1 : vm.me.spell2;
  const other = slot === 1 ? vm.me.spell2 : vm.me.spell1;
  return (
    <Sheet title={`Hechizo ${slot === 1 ? "izquierdo" : "derecho"}`}>
      {!data ? (
        <p class="lead">Cargando hechizos…</p>
      ) : (
        <div class="spell-grid">
          {data.list.map(s => (
            <button
              type="button"
              key={s.id}
              class={`pick ${s.id === current ? "sel" : ""}`}
              aria-pressed={s.id === current}
              onClick={() => {
                setSpell(slot, s.id);
                closeSheet();
              }}
            >
              <img src={asset(s.iconPath)} alt="" />
              <span>{s.name}</span>
              {s.id === other && <small>En el otro hueco</small>}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

const swatch = colors =>
  colors.length > 1 ? `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)` : colors[0] || "var(--mute)";

export function SkinSheet({ vm }) {
  const list = skins.value;
  const chosen = vm.me.skin;
  return (
    <Sheet title="Aspecto">
      {!list ? (
        <p class="lead">Cargando aspectos…</p>
      ) : list.error ? (
        <p class="lead">{list.error}</p>
      ) : !list.length ? (
        <p class="lead">Elige un campeón para ver sus aspectos.</p>
      ) : (
        <div class="skin-grid">
          {list.map(s => {
            const on = s.id === chosen || s.chromas.some(c => c.id === chosen);
            return (
              <div key={s.id} class={`skin ${on ? "sel" : ""}`}>
                <button type="button" aria-pressed={on} onClick={() => setSkin(s.id)}>
                  <img loading="lazy" src={asset(s.tile)} alt="" />
                  <span>{s.name}</span>
                </button>
                {on && s.chromas.length > 0 && (
                  <div class="chromas">
                    <button type="button" class={s.id === chosen ? "sel" : ""} aria-label="Sin croma" onClick={() => setSkin(s.id)} />
                    {s.chromas.map(c => (
                      <button
                        type="button"
                        key={c.id}
                        class={c.id === chosen ? "sel" : ""}
                        style={{ background: swatch(c.colors) }}
                        aria-label={c.name}
                        onClick={() => setSkin(c.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}

// Una de tus paginas, como fila tocable.
function OwnPage({ page, onPick, note }) {
  const data = runeData.value;
  const icon = data?.perks[(page.selectedPerkIds || [])[0]] || data?.styleById[page.primaryStyleId];
  const styles = [data?.styleById[page.primaryStyleId]?.name, data?.styleById[page.subStyleId]?.name].filter(Boolean).join(" + ");
  return (
    <button type="button" class={`cut row own-page ${page.current ? "cur" : ""}`} onClick={onPick}>
      {icon && <img src={asset(icon.iconPath)} alt="" />}
      <span class="row-text">
        <b>{page.name}</b>
        <small>{note || (page.current ? "Activa ahora" : styles)}</small>
      </span>
    </button>
  );
}

export function RuneSheet() {
  const recommended = recPages.value;
  const mine = pages.value;
  const pending = replaceFor.value;

  // Sin huecos libres: hay que elegir que pagina sustituir por la recomendada.
  if (pending) {
    const editable = (mine || []).filter(p => p.isEditable);
    return (
      <Sheet title="¿Qué página sustituyo?">
        <p class="lead">
          No te quedan huecos de página. Elige una para guardar en ella «{pending.perks[0].name}». Pasará a llamarse «Remote» y se
          reutilizará las próximas veces, así que no volveré a preguntar.
        </p>
        <div class="stack sheet-section">
          {editable.map(p => (
            <OwnPage
              key={p.id}
              page={p}
              note="Toca para sustituirla"
              onPick={async () => (await applyRecommended(pending, p.id)) && (loadPages(), closeSheet())}
            />
          ))}
          <Button variant="quiet" onClick={() => (replaceFor.value = null)}>
            Volver
          </Button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Runas">
      <h3 class="group">Tus páginas</h3>
      <div class="stack sheet-section">
        {!mine ? (
          <p class="lead">Cargando…</p>
        ) : (
          mine.map(p => <OwnPage key={p.id} page={p} onPick={() => activatePage(p.id)} />)
        )}
        <Button
          onClick={() => {
            closeSheet();
            tab.value = "runes";
          }}
        >
          <Pencil size={18} aria-hidden="true" />
          Crear o editar páginas
        </Button>
      </div>

      <h3 class="group">Recomendadas por el juego</h3>
      <div class="stack sheet-section">
        {!recommended ? (
          <p class="lead">Buscando recomendaciones…</p>
        ) : recommended.error ? (
          <p class="lead">{recommended.error}</p>
        ) : (
          recommended.map((page, i) => (
            <div class="cut rec" key={i}>
              <div class="rec-head">
                <img class="rec-key" src={asset(page.perks[0].iconPath)} alt="" />
                <b>{page.perks[0].name}</b>
              </div>
              <div class="rec-perks">
                {page.perks.slice(1).map(p => (
                  <img key={p.id} src={asset(p.iconPath)} alt={p.name} />
                ))}
              </div>
              <Button variant="gold" onClick={async () => (await applyRecommended(page)) && (loadPages(), closeSheet())}>
                Usar estas runas
              </Button>
            </div>
          ))
        )}
      </div>
    </Sheet>
  );
}

export function SwapSheet({ vm, cell }) {
  const options = vm.swaps.filter(s => s.cellId === cell && s.state === "AVAILABLE");
  return (
    <Sheet title={`Intercambiar con ${whoIs(vm, cell)}`}>
      {options.length ? (
        <div class="stack">
          {options.map(s => (
            <Button
              key={s.kind}
              onClick={() => {
                swap(s.kind, s.id, "request");
                closeSheet();
              }}
            >
              {SWAP_KINDS[s.kind].ask}
            </Button>
          ))}
        </div>
      ) : (
        <p class="lead">Ahora mismo no hay intercambios disponibles con este jugador.</p>
      )}
    </Sheet>
  );
}
