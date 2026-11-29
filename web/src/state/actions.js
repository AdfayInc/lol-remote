// Todo lo que el telefono le puede pedir al cliente.
import { api, Offline } from "../api/lcu.js";
import { markSelected, patchMe, select } from "./champSelect.js";
import { tick } from "./poll.js";
import { lobby } from "./store.js";
import { notify } from "./toast.js";

// Ejecuta una accion, avisa si falla y refresca el estado.
export async function act(fn) {
  try {
    await fn();
  } catch (e) {
    if (!(e instanceof Offline)) notify(e.message);
  }
  tick();
}

export const createLobby = queueId => act(() => api("POST", "/lol-lobby/v2/lobby", { queueId }));
export const leaveLobby = () => act(() => api("DELETE", "/lol-lobby/v2/lobby"));
export const startSearch = () => act(() => api("POST", "/lol-lobby/v2/lobby/matchmaking/search"));
export const cancelSearch = () => act(() => api("DELETE", "/lol-lobby/v2/lobby/matchmaking/search"));
export const acceptMatch = () => act(() => api("POST", "/lol-matchmaking/v1/ready-check/accept"));
export const declineMatch = () => act(() => api("POST", "/lol-matchmaking/v1/ready-check/decline"));
export const reconnect = () => act(() => api("POST", "/lol-gameflow/v1/reconnect"));
export const playAgain = () => act(() => api("POST", "/lol-lobby/v2/play-again"));

export function setPositions(first, second) {
  const l = lobby.peek();
  if (l) {
    lobby.value = {
      ...l,
      localMember: { ...l.localMember, firstPositionPreference: first, secondPositionPreference: second },
    };
  }
  return act(() =>
    api("PUT", "/lol-lobby/v2/lobby/members/localMember/position-preferences", {
      firstPreference: first,
      secondPreference: second,
    }),
  );
}

export function chooseChamp(id) {
  const action = select.peek()?.action;
  if (!action) return;
  markSelected(id);
  return act(() => api("PATCH", `/lol-champ-select/v1/session/actions/${action.id}`, { championId: id }));
}
export function lockChamp() {
  const action = select.peek()?.action;
  if (action) return act(() => api("POST", `/lol-champ-select/v1/session/actions/${action.id}/complete`));
}

// Hechizos: si eliges el que ya tienes en el otro hueco, se intercambian.
export function setSpell(slot, id) {
  const me = select.peek()?.me;
  if (!me) return;
  let { spell1, spell2 } = me;
  if (slot === 1) {
    if (id === spell2) spell2 = spell1;
    spell1 = id;
  } else {
    if (id === spell1) spell1 = spell2;
    spell2 = id;
  }
  patchMe({ spell1, spell2 });
  return act(() => api("PATCH", "/lol-champ-select/v1/session/my-selection", { spell1Id: spell1, spell2Id: spell2 }));
}
export function setSkin(id) {
  patchMe({ skin: id });
  return act(() => api("PATCH", "/lol-champ-select/v1/session/my-selection", { selectedSkinId: id }));
}
// kind: "champion-swaps" | "pick-order-swaps" | "position-swaps" · verb: request | accept | decline | cancel
export const swap = (kind, id, verb) => act(() => api("POST", `/lol-champ-select/v1/session/${kind}/${id}/${verb}`));

export const swapBench = id => act(() => api("POST", `/lol-champ-select/v1/session/bench/swap/${id}`));
export const reroll = () => act(() => api("POST", "/lol-champ-select/v1/session/my-selection/reroll"));
