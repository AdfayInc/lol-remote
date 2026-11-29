// Lo que acompaña al campeon en la seleccion: hechizos, aspecto y runas recomendadas.
import { signal } from "@preact/signals";
import { api } from "../api/lcu.js";
import { champName, select } from "./champSelect.js";
import { summoner } from "./store.js";
import { notify } from "./toast.js";

export const spells = signal(null); // { list: disponibles en este modo, byId: todos }
export const skins = signal(null); // aspectos del campeon actual, o { error }
export const recPages = signal(null); // paginas recomendadas, o { error }

let allSpells = null;
let game = null; // { mode, mapId } de la partida en curso
let loading = null;

export function resetLoadout() {
  game = null;
  loading = null;
  spells.value = null;
  skins.value = null;
  recPages.value = null;
}

async function gameInfo() {
  if (game) return game;
  let g = {};
  try {
    g = await api("GET", "/lol-gameflow/v1/session");
  } catch {}
  const queue = g.gameData?.queue || {};
  game = { mode: queue.gameMode || g.map?.gameMode || "CLASSIC", mapId: g.map?.id || queue.mapId || 11 };
  return game;
}

export function loadSpells() {
  return (loading ??= (async () => {
    try {
      allSpells ??= await api("GET", "/lol-game-data/assets/v1/summoner-spells.json");
      const [g, me] = await Promise.all([gameInfo(), summoner().catch(() => ({}))]);
      const level = me.summonerLevel || 30;
      spells.value = {
        byId: Object.fromEntries(allSpells.map(s => [s.id, s])),
        list: allSpells
          .filter(s => s.name && s.id < 1e9 && (s.gameModes || []).includes(g.mode) && s.summonerLevel <= level)
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    } catch {
      loading = null; // se reintenta en el siguiente refresco
    }
  })());
}

export async function loadSkins() {
  skins.value = null;
  try {
    const list = await api("GET", "/lol-champ-select/v1/skin-carousel-skins");
    const usable = s => !s.disabled && (s.unlocked || s.ownership?.owned || s.isBase);
    skins.value = list.filter(usable).map(s => ({
      id: s.id,
      name: s.name,
      tile: s.tilePath,
      chromas: (s.childSkins || []).filter(usable).map(c => ({ id: c.id, name: c.name, colors: c.colors || [] })),
    }));
  } catch (e) {
    skins.value = { error: e.message };
  }
}

export async function loadRecommended() {
  recPages.value = null;
  const me = select.peek()?.me;
  if (!me?.champion) return (recPages.value = { error: "Elige un campeón primero." });
  try {
    const { mapId } = await gameInfo();
    const position = (me.position || "none").toLowerCase();
    const pages = await api("GET", `/lol-perks/v1/recommended-pages/champion/${me.champion}/position/${position}/map/${mapId}`);
    recPages.value = pages.length ? pages : { error: "El cliente no tiene recomendaciones para este campeón." };
  } catch (e) {
    recPages.value = { error: e.message };
  }
}

// Recomendacion que espera a que elijas que pagina sustituir (cuando no quedan huecos).
export const replaceFor = signal(null);

const isOurs = p => p.isEditable && p.name.startsWith("Remote ");

// Guarda la recomendacion en una pagina y la deja activa. Por orden:
// 1. Si ya existe una pagina nuestra ("Remote …"), se reutiliza.
// 2. Si queda un hueco libre, se crea una nueva.
// 3. Si no, se pregunta cual sustituir (`replaceId`); nunca se pisa una tuya sin pedirlo.
export async function applyRecommended(page, replaceId) {
  const champion = select.peek()?.me.champion;
  const body = {
    name: ("Remote " + champName(champion)).slice(0, 24),
    primaryStyleId: page.primaryPerkStyleId,
    subStyleId: page.secondaryPerkStyleId,
    selectedPerkIds: page.perks.map(p => p.id),
    current: true,
  };
  try {
    const list = await api("GET", "/lol-perks/v1/pages");
    const target = replaceId ?? list.find(isOurs)?.id;
    if (target) {
      await api("PUT", "/lol-perks/v1/pages/" + target, body);
    } else {
      const inventory = await api("GET", "/lol-perks/v1/inventory").catch(() => null);
      if (inventory?.canAddCustomPage === false) return askReplace(page);
      try {
        await api("POST", "/lol-perks/v1/pages", body);
      } catch (e) {
        if (e.message.includes("Max")) return askReplace(page);
        throw e;
      }
    }
    replaceFor.value = null;
    notify("Runas aplicadas", true);
    return true;
  } catch (e) {
    notify(e.message);
    return false;
  }
}

function askReplace(page) {
  replaceFor.value = page;
  return false;
}
