import { signal } from "@preact/signals";
import { api } from "../api/lcu.js";
import { fold } from "../lib/format.js";

export const champs = signal(null); // [{ id, name, key }] ordenados por nombre
export const query = signal(""); // texto del buscador
export const select = signal(null); // estado de la seleccion listo para pintar

let byId = {};
const st = { mode: null, allowed: null, sel: 0, pending: 0 };

export const champName = id => byId[id]?.name ?? "";

export function resetSelect() {
  st.mode = null;
  st.allowed = null;
  st.sel = 0;
  st.pending = 0;
  query.value = "";
  select.value = null;
}

export async function loadChamps() {
  if (champs.peek()) return;
  const list = await api("GET", "/lol-game-data/assets/v1/champion-summary.json");
  const sorted = list
    .filter(c => c.id > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(c => ({ id: c.id, name: c.name, key: fold(c.name) }));
  byId = Object.fromEntries(sorted.map(c => [c.id, c]));
  champs.value = sorted;
}

// Los tres tipos de intercambio comparten forma; `kind` es el tramo de la ruta del cliente.
const swaps = (list, kind) => (list || []).filter(x => x.state !== "INVALID").map(x => ({ ...x, kind }));

export async function updateSelect() {
  await loadChamps();
  const s = await api("GET", "/lol-champ-select/v1/session");
  const local = s.localPlayerCellId;
  const all = (s.actions || []).flat();
  const mine = all.filter(
    a => a.actorCellId === local && !a.completed && (a.type === "pick" || a.type === "ban"),
  );
  const action = mine.find(a => a.isInProgress) || mine[0] || null;
  const mode = action ? action.type : null;

  // Baneos: segun el modo llegan en `bans` o solo como acciones completadas.
  const bans = s.bans || {};
  const banned = ally =>
    all.filter(a => a.type === "ban" && a.completed && a.championId && !!a.isAllyAction === ally).map(a => a.championId);
  const myBans = [...new Set([...(bans.myTeamBans || []), ...banned(true)])].filter(Boolean);
  const theirBans = [...new Set([...(bans.theirTeamBans || []), ...banned(false)])].filter(Boolean);

  // Campeones ya usados (fijados, baneados o en manos de otro jugador).
  const taken = new Set([...myBans, ...theirBans]);
  all.forEach(a => a.completed && a.championId && taken.add(a.championId));
  [...(s.myTeam || []), ...(s.theirTeam || [])].forEach(
    m => m.championId && m.cellId !== local && taken.add(m.championId),
  );

  if (mode && mode !== st.mode) {
    st.mode = mode;
    st.allowed = null;
    try {
      const kind = mode === "ban" ? "bannable" : "pickable";
      st.allowed = new Set(await api("GET", `/lol-champ-select/v1/${kind}-champion-ids`));
    } catch {}
  }
  if (!mode) st.mode = null;

  // Tras tocar un campeon confiamos 1,5 s en la eleccion local antes de volver a la del cliente.
  if (action && Date.now() >= st.pending) st.sel = action.championId || 0;

  const player = m => ({
    cell: m.cellId,
    me: m.cellId === local,
    id: m.championId || m.championPickIntent || 0,
    locked: !!m.championId,
    name: m.gameName || "",
    position: m.assignedPosition || "",
  });
  const self = (s.myTeam || []).find(m => m.cellId === local) || {};
  const t = s.timer || {};

  // Como se elige en esta partida, segun lo que trae la propia sesion.
  const style = s.benchEnabled ? "random" : all.some(a => a.type === "ban") || !s.hasSimultaneousPicks ? "draft" : "blind";
  // Si no es tu turno, de quien es (para decir "elige el rival", "banea tu equipo"…).
  const live = all.find(a => a.isInProgress && !a.completed && a.actorCellId !== local);

  select.value = {
    action,
    mode,
    style,
    queueId: s.queueId || 0,
    others: live ? { ally: !!live.isAllyAction, type: live.type } : null,
    taken,
    allowed: st.allowed,
    sel: action ? st.sel : 0,
    seconds: t.isInfinite ? null : Math.ceil((t.adjustedTimeLeftInPhase || 0) / 1000),
    finalizing: t.phase === "FINALIZATION",
    team: (s.myTeam || []).map(player),
    enemy: (s.theirTeam || []).map(player),
    myBans,
    theirBans,
    me: {
      champion: self.championId || self.championPickIntent || 0,
      position: self.assignedPosition || "",
      spell1: self.spell1Id || 0,
      spell2: self.spell2Id || 0,
      skin: self.selectedSkinId || 0,
    },
    allowSkins: s.allowSkinSelection !== false,
    swaps: [
      ...swaps(s.trades, "champion-swaps"),
      ...swaps(s.pickOrderSwaps, "pick-order-swaps"),
      ...swaps(s.positionSwaps, "position-swaps"),
    ],
    bench: s.benchEnabled ? (s.benchChampions || []).map(c => c.championId) : null,
    rerolls: s.rerollsRemaining || 0,
  };
}

export function markSelected(id) {
  st.sel = id;
  st.pending = Date.now() + 1500;
  const cur = select.peek();
  if (cur) select.value = { ...cur, sel: id };
}

// Cambio optimista de hechizos o aspecto, hasta que el cliente lo confirme.
export function patchMe(fields) {
  const cur = select.peek();
  if (cur) select.value = { ...cur, me: { ...cur.me, ...fields } };
}
