// Colas que el cliente ofrece ahora mismo y como se elige campeon en cada una.
import { signal } from "@preact/signals";
import { api } from "../api/lcu.js";
import { QUEUE_NAME } from "../lib/constants.js";

export const queues = signal(null); // [{ id, name, style, group }] o null si aun no se sabe

// Las cuatro formas de elegir campeon que existen en el cliente.
export const PICK_STYLE = {
  draft: { label: "Reclutamiento", hint: "Baneos y elección por turnos" },
  blind: { label: "Selección simultánea", hint: "Todos eligen a la vez" },
  random: { label: "Campeón aleatorio", hint: "Te toca un campeón al azar y puedes cambiarlo" },
  lobby: { label: "Elección en la sala", hint: "Eliges campeón y posición antes de buscar" },
};

function styleOf(q) {
  if (q.showQuickPlaySlotSelection) return "lobby";
  const pick = q.pickMode || "";
  if (pick.includes("Draft")) return "draft";
  if (pick.includes("AllRandom")) return "random";
  return "blind";
}

function groupOf(q) {
  if (q.category === "VersusAi") return "Contra la IA";
  if (q.gameSelectModeGroup === "kSummonersRift") return "Grieta del Invocador";
  if (q.gameSelectModeGroup === "kARAM") return "ARAM";
  return "Otros modos";
}
const GROUP_ORDER = ["Grieta del Invocador", "ARAM", "Otros modos", "Contra la IA"];

let loading = null;
export function loadQueues() {
  return (loading ??= (async () => {
    try {
      const all = await api("GET", "/lol-game-queues/v1/queues");
      queues.value = all
        .filter(q => q.queueAvailability === "Available" && q.isVisible && !q.isCustom && q.gameMode !== "TFT" && q.name)
        .sort((a, b) => GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b)) || b.gameSelectPriority - a.gameSelectPriority)
        .map(q => ({ id: q.id, name: q.name, ranked: !!q.isRanked, style: styleOf(q), group: groupOf(q) }));
    } catch {
      loading = null; // se reintenta en el siguiente refresco
    }
  })());
}

export const queueName = id => queues.value?.find(q => q.id === id)?.name || QUEUE_NAME[id] || "";
