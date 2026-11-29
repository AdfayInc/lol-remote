import { effect, signal } from "@preact/signals";
import { api } from "../api/lcu.js";

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const TABS = ["game", "friends", "runes", "items"];
const wanted = new URLSearchParams(location.search).get("tab");

export const online = signal(null); // null = todavia conectando
export const phase = signal(null); // fase de gameflow del cliente
// Pestaña visible. Se puede abrir directamente en otra con ?tab=runes, ?tab=friends…
export const tab = signal(TABS.includes(wanted) ? wanted : "game");

// Panel inferior abierto: { id, ...datos } o null.
export const sheet = signal(null);
export const openSheet = (id, data) => (sheet.value = { id, ...data });
export const closeSheet = () => (sheet.value = null);

export const lobby = signal(null);
export const search = signal(null);
export const ready = signal(null);

export const autoAccept = signal(stored("auto") === "1");
effect(() => {
  try {
    localStorage.setItem("auto", autoAccept.value ? "1" : "0");
  } catch {}
});

// Datos de la cuenta: se piden una sola vez.
let me;
export const summoner = () =>
  (me ??= api("GET", "/lol-summoner/v1/current-summoner").catch(e => {
    me = null;
    throw e;
  }));
