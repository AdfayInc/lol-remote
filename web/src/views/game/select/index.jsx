import { Dices, Search } from "lucide-preact";
import { champIcon } from "../../../api/lcu.js";
import { Button } from "../../../components/Button.jsx";
import { fold } from "../../../lib/format.js";
import { chooseChamp, lockChamp, reroll, swapBench } from "../../../state/actions.js";
import { champName, champs, query, select } from "../../../state/champSelect.js";
import { PICK_STYLE, queueName } from "../../../state/queues.js";
import { sheet } from "../../../state/store.js";
import { Loadout } from "./Loadout.jsx";
import { RuneSheet, SkinSheet, SpellSheet, SwapSheet } from "./sheets.jsx";
import { SwapNotices, Teams } from "./Teams.jsx";

const SHEETS = { spell: SpellSheet, skin: SkinSheet, runes: RuneSheet, swap: SwapSheet };

// El mensaje principal depende de como se elige en este modo de juego.
function statusText(vm) {
  const { action, mode, style, others } = vm;
  if (action) {
    if (!action.isInProgress) return mode === "ban" ? "Prepara tu baneo" : "Declara tu campeón";
    if (mode === "ban") return "Te toca banear";
    // Con todos eligiendo a la vez no hay "turno": simplemente eliges.
    return style === "blind" ? "Elige tu campeón" : "Te toca elegir";
  }
  if (vm.finalizing) return "Preparando partida…";
  if (style === "random") return champName(vm.me.champion) || "Campeón aleatorio";
  if (others) {
    const who = others.ally ? "tu equipo" : "el rival";
    return others.type === "ban" ? `Banea ${who}` : `Elige ${who}`;
  }
  return "Esperando…";
}

function lockText(vm) {
  const name = champName(vm.sel);
  if (!vm.sel) return "Elige un campeón";
  if (!vm.action.isInProgress) return `${name}, espera tu turno`;
  return (vm.mode === "ban" ? "Banear " : "Fijar ") + name;
}

export function ChampSelect() {
  const vm = select.value;
  const list = champs.value;
  if (!vm || !list) {
    return (
      <div class="view">
        <div class="hero">
          <p class="lead">Cargando selección…</p>
        </div>
      </div>
    );
  }

  const { action, mode, taken, allowed, sel } = vm;
  const q = fold(query.value.trim());
  const visible = action
    ? list.filter(c => (!allowed || allowed.has(c.id)) && !taken.has(c.id) && (!q || c.key.includes(q)))
    : [];
  const OpenSheet = SHEETS[sheet.value?.id];

  return (
    <div class="view select">
      <div class="cs-bar">
        <span class={`cs-status ${action?.isInProgress ? "turn" : ""}`}>{statusText(vm)}</span>
        {vm.seconds !== null && <span class="cs-timer">{vm.seconds}</span>}
      </div>

      <p class="mode">
        <span>{queueName(vm.queueId)}</span>
        <span>{PICK_STYLE[vm.style].label}</span>
      </p>

      <SwapNotices vm={vm} />
      <Teams vm={vm} />

      {vm.bench && (
        <div class="bench">
          <p class="lead">Banca: toca un campeón para cambiarlo por el tuyo.</p>
          {vm.bench.length ? (
            <div class="bench-list">
              {vm.bench.map(id => (
                <button type="button" class="champ" key={id} onClick={() => swapBench(id)}>
                  <img src={champIcon(id)} alt={champName(id)} />
                </button>
              ))}
            </div>
          ) : (
            <p class="lead">Ahora mismo está vacía.</p>
          )}
          <Button disabled={!vm.rerolls} onClick={reroll}>
            <Dices size={20} aria-hidden="true" />
            Volver a tirar ({vm.rerolls})
          </Button>
        </div>
      )}

      <Loadout vm={vm} />

      {action && (
        <>
          <div class="cs-search">
            <label class="cut field">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                placeholder="Buscar campeón"
                autocomplete="off"
                value={query.value}
                onInput={e => (query.value = e.currentTarget.value)}
              />
            </label>
          </div>
          <div class="grid">
            {visible.map(c => (
              <button
                type="button"
                key={c.id}
                class={`champ ${c.id === sel ? "sel" : ""}`}
                aria-pressed={c.id === sel}
                onClick={() => chooseChamp(c.id)}
              >
                <img loading="lazy" src={champIcon(c.id)} alt="" />
                <span>{c.name}</span>
              </button>
            ))}
            {!visible.length && <p class="lead">Ningún campeón coincide.</p>}
          </div>
          <div class="lockbar">
            <Button variant={mode === "ban" ? "ban" : "gold"} disabled={!(action.isInProgress && sel)} onClick={lockChamp}>
              {lockText(vm)}
            </Button>
          </div>
        </>
      )}

      {OpenSheet && <OpenSheet vm={vm} {...sheet.value} />}
    </div>
  );
}
