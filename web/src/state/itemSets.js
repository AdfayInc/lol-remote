// Conjuntos de objetos: la lista de compra que luego aparece en la tienda del juego.
import { signal } from "@preact/signals";
import { api, Offline } from "../api/lcu.js";
import { fold } from "../lib/format.js";
import { loadChamps } from "./champSelect.js";
import { summoner } from "./store.js";
import { notify } from "./toast.js";

export const itemSets = signal(null);
export const itemSetsError = signal(null);
export const items = signal(null); // { store: [los que se pueden comprar], byId: todos }
export const setEditor = signal(null); // conjunto en edicion, o null si se ve la lista

let raw = null; // respuesta completa del cliente, para devolverla intacta al guardar
let path = "";

// crypto.randomUUID no existe en http://192.168.x.x (no es un contexto seguro).
function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function loadItems() {
  if (items.peek()) return;
  const all = await api("GET", "/lol-game-data/assets/v1/items.json");
  const slim = all.map(i => ({ id: i.id, name: i.name, key: fold(i.name), price: i.priceTotal, icon: i.iconPath, buy: i.inStore && i.displayInItemSets && !!i.name && i.priceTotal > 0 }));
  items.value = {
    byId: Object.fromEntries(slim.map(i => [i.id, i])),
    store: slim.filter(i => i.buy).sort((a, b) => b.price - a.price || a.name.localeCompare(b.name)),
  };
}

export async function loadItemSets() {
  try {
    const me = await summoner();
    path = `/lol-item-sets/v1/item-sets/${me.summonerId}/sets`;
    const [data] = await Promise.all([api("GET", path), loadItems(), loadChamps()]);
    raw = data;
    itemSets.value = data.itemSets || [];
    itemSetsError.value = null;
  } catch (e) {
    itemSetsError.value = e instanceof Offline ? "Cliente no detectado. Abre League en tu PC." : e.message;
  }
}

async function saveAll(list, done) {
  try {
    await api("PUT", path, { ...raw, itemSets: list, timestamp: Date.now() });
    notify(done, true);
    await loadItemSets();
    return true;
  } catch (e) {
    notify(e instanceof Offline ? "Cliente no detectado" : e.message);
    return false;
  }
}

const newBlock = type => ({ type, hideIfSummonerSpell: "", showIfSummonerSpell: "", items: [] });

export function openSetEditor(set) {
  if (!itemSets.peek()) return notify("Cliente no detectado");
  setEditor.value = set
    ? structuredClone(set)
    : {
        uid: uuid(),
        title: "Mi conjunto",
        mode: "any",
        map: "any",
        type: "custom",
        sortrank: 0,
        startedFrom: "blank",
        associatedChampions: [],
        associatedMaps: [],
        preferredItemSlots: [],
        blocks: [newBlock("Inicio"), newBlock("Objetos principales")],
      };
}
export const closeSetEditor = () => (setEditor.value = null);

// Aplica un cambio sobre una copia, para que la pantalla se repinte.
function edit(fn) {
  const next = structuredClone(setEditor.peek());
  fn(next);
  setEditor.value = next;
}
export const renameSet = title => edit(s => (s.title = title));
export const addBlock = () => edit(s => s.blocks.push(newBlock("Nuevo bloque")));
export const renameBlock = (b, type) => edit(s => (s.blocks[b].type = type));
export const removeBlock = b => edit(s => s.blocks.splice(b, 1));
export const removeItem = (b, i) => edit(s => s.blocks[b].items.splice(i, 1));
export const addItem = (b, id) =>
  edit(s => {
    const list = s.blocks[b].items;
    const same = list.find(x => x.id === String(id));
    if (same) same.count++;
    else list.push({ id: String(id), count: 1 });
  });
export const toggleChampion = id =>
  edit(s => {
    const list = s.associatedChampions || [];
    s.associatedChampions = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
  });

export async function saveSet() {
  const set = setEditor.peek();
  set.title = set.title.trim() || "Mi conjunto";
  const list = itemSets.peek();
  const next = list.some(s => s.uid === set.uid) ? list.map(s => (s.uid === set.uid ? set : s)) : [...list, set];
  if (await saveAll(next, "Conjunto guardado")) closeSetEditor();
}

export async function deleteSet(uid) {
  if (!confirm("¿Borrar este conjunto de objetos?")) return;
  await saveAll(itemSets.peek().filter(s => s.uid !== uid), "Conjunto borrado");
}
