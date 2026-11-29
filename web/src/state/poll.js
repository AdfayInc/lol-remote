// Bucle principal: pregunta la fase al cliente una vez por segundo
// (solo con la pagina visible) y carga los datos de la pantalla actual.
import { batch } from "@preact/signals";
import { api, Offline } from "../api/lcu.js";
import { loadChamps, resetSelect, updateSelect } from "./champSelect.js";
import { loadSpells, resetLoadout } from "./loadout.js";
import { loadQueues } from "./queues.js";
import { loadOwned } from "./quickplay.js";
import { tickSocial } from "./social.js";
import { autoAccept, lobby, online, phase, ready, search, sheet, tab } from "./store.js";

const buzz = pattern => navigator.vibrate?.(pattern);

function onEnter(p) {
  sheet.value = null; // un panel abierto ya no corresponde a la pantalla nueva
  if (p === "Lobby") lobby.value = null;
  if (p === "Matchmaking") search.value = null;
  if (p === "ReadyCheck") {
    ready.value = null;
    buzz([300, 150, 300, 150, 300]);
  }
  if (p === "ChampSelect") {
    resetSelect();
    resetLoadout();
    buzz(200);
  }
  if (p === "ReadyCheck" || p === "ChampSelect") tab.value = "game";
}

async function loadPhaseData(p) {
  if (p === "Lobby") {
    const l = await api("GET", "/lol-lobby/v2/lobby");
    if (l.gameConfig?.showQuickPlaySlotSelection) {
      // Partida Casual: hacen falta los nombres de campeon y cuales puedes usar.
      loadChamps().catch(() => {});
      loadOwned();
    }
    lobby.value = l;
  } else if (p === "Matchmaking") search.value = await api("GET", "/lol-matchmaking/v1/search");
  else if (p === "ReadyCheck") {
    const r = await api("GET", "/lol-matchmaking/v1/ready-check");
    if (r.playerResponse === "None" && autoAccept.peek()) {
      await api("POST", "/lol-matchmaking/v1/ready-check/accept");
      return;
    }
    ready.value = r;
  } else if (p === "ChampSelect") {
    loadSpells(); // una sola vez por seleccion; no bloquea
    await updateSelect();
  }
}

let busy = false;
export async function tick() {
  if (busy) return;
  busy = true;
  try {
    const p = await api("GET", "/lol-gameflow/v1/gameflow-phase");
    if (p !== phase.peek()) onEnter(p);
    loadQueues(); // una sola vez; no bloquea
    try {
      // Amigos, chat e invitaciones se piden en paralelo con los datos de la fase.
      await Promise.all([loadPhaseData(p), tickSocial(p)]);
    } catch (e) {
      // Un fallo puntual al cambiar de fase no debe dejar la pantalla atascada.
      if (e instanceof Offline) throw e;
    }
    batch(() => {
      online.value = true;
      phase.value = p;
    });
  } catch (e) {
    if (e instanceof Offline) {
      batch(() => {
        online.value = false;
        phase.value = null;
      });
    }
  } finally {
    busy = false;
  }
}

export function startPolling() {
  setInterval(() => !document.hidden && tick(), 1000);
  document.addEventListener("visibilitychange", () => !document.hidden && tick());
  tick();
}
