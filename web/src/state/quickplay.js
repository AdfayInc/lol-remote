// Partida Casual: el campeon y la posicion se eligen en la sala, en dos opciones.
import { signal } from "@preact/signals";
import { api } from "../api/lcu.js";
import { act } from "./actions.js";
import { lobby } from "./store.js";

export const owned = signal(null); // Set con los campeones que puedes usar (tuyos o gratuitos)

let loading = null;
export function loadOwned() {
  return (loading ??= (async () => {
    try {
      const list = await api("GET", "/lol-champions/v1/owned-champions-minimal");
      owned.value = new Set(list.filter(c => c.ownership?.owned || c.freeToPlay).map(c => c.id));
    } catch {
      loading = null;
    }
  })());
}

const EMPTY = { championId: 0, skinId: 0, positionPreference: "UNSELECTED", perks: "", spell1: 4, spell2: 7 };

export function slotsOf(l) {
  const list = l?.localMember?.playerSlots || [];
  return [0, 1].map(i => ({ ...EMPTY, ...list[i] }));
}

// Runas y hechizos recomendados para ese campeon, en el formato que guarda la sala.
async function recommended(championId, position) {
  try {
    const pos = position === "UNSELECTED" ? "none" : position.toLowerCase();
    const pages = await api("GET", `/lol-perks/v1/recommended-pages/champion/${championId}/position/${pos}/map/11`);
    const page = pages[0];
    if (!page) return {};
    const out = {
      perks: JSON.stringify({
        perkIds: page.perks.map(p => p.id),
        perkStyle: page.primaryPerkStyleId,
        perkSubStyle: page.secondaryPerkStyleId,
      }),
    };
    if (page.summonerSpellIds?.length === 2) [out.spell1, out.spell2] = page.summonerSpellIds;
    return out;
  } catch {
    return {};
  }
}

export async function setSlot(index, change) {
  const l = lobby.peek();
  if (!l) return;
  const slots = slotsOf(l);
  let next = { ...slots[index], ...change };
  if (change.championId) {
    // Campeon nuevo: aspecto base y las runas que recomienda el cliente para el.
    next = { ...next, skinId: change.championId * 1000, ...(await recommended(change.championId, next.positionPreference)) };
  }
  slots[index] = next;
  lobby.value = { ...l, localMember: { ...l.localMember, playerSlots: slots } };
  return act(() => api("PUT", "/lol-lobby/v1/lobby/members/localMember/player-slots", slots));
}
