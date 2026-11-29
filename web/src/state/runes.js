import { signal } from "@preact/signals";
import { api, Offline } from "../api/lcu.js";
import { notify } from "./toast.js";

export const runeData = signal(null); // { styles, styleById, perks }
export const pages = signal(null);
export const pagesError = signal(null);
export const editor = signal(null); // pagina en edicion, o null si se ve la lista

const D = () => runeData.peek();
const slotsOf = (styleId, type) => (D().styleById[styleId]?.slots || []).filter(s => s.type === type);
export const mainSlots = id => [...slotsOf(id, "kKeyStone"), ...slotsOf(id, "kMixedRegularSplashable")];
export const subSlots = id => slotsOf(id, "kMixedRegularSplashable");
export const statSlots = id => slotsOf(id, "kStatMod");

export const allowedSubs = primary =>
  D().styleById[primary].allowedSubStyles || D().styles.map(s => s.id).filter(i => i !== primary);

function pickSub(primary, wanted) {
  const allowed = allowedSubs(primary);
  return allowed.includes(wanted) ? wanted : allowed[0];
}

async function loadRuneData() {
  if (D()) return;
  const [styles, perks] = await Promise.all([api("GET", "/lol-perks/v1/styles"), api("GET", "/lol-perks/v1/perks")]);
  runeData.value = {
    styles,
    styleById: Object.fromEntries(styles.map(s => [s.id, s])),
    perks: Object.fromEntries(perks.map(p => [p.id, p])),
  };
}

export async function loadPages() {
  try {
    await loadRuneData();
    const list = await api("GET", "/lol-perks/v1/pages");
    pages.value = list.filter(p => p.isValid !== false || p.isEditable);
    pagesError.value = null;
  } catch (e) {
    pagesError.value = e instanceof Offline ? "Cliente no detectado. Abre League en tu PC." : e.message;
  }
}

export async function activatePage(id) {
  try {
    await api("PUT", "/lol-perks/v1/currentpage", id);
    notify("Página activada", true);
  } catch (e) {
    notify(e.message);
  }
  loadPages();
}

export async function deletePage(id) {
  if (!confirm("¿Borrar esta página de runas?")) return;
  try {
    await api("DELETE", "/lol-perks/v1/pages/" + id);
  } catch (e) {
    notify(e.message);
  }
  loadPages();
}

export function openEditor(page) {
  if (!D()) return notify("Cliente no detectado");
  const ed = { id: page ? page.id : null, name: page ? page.name : "Mi página", primary: 0, sub: 0, prim: [], sec: [], stats: [] };
  if (page && D().styleById[page.primaryStyleId] && D().styleById[page.subStyleId]) {
    const ids = page.selectedPerkIds || [];
    ed.primary = page.primaryStyleId;
    ed.sub = page.subStyleId;
    ed.prim = ids.slice(0, 4);
    ed.stats = ids.slice(6, 9);
    const ss = subSlots(ed.sub);
    ed.sec = ids
      .slice(4, 6)
      .map(id => ({ slot: ss.findIndex(s => s.perks.includes(id)), perk: id }))
      .filter(x => x.slot >= 0);
  } else {
    ed.primary = D().styles[0].id;
    ed.sub = pickSub(ed.primary, 0);
  }
  editor.value = ed;
}

export const closeEditor = () => (editor.value = null);
export const renamePage = name => (editor.value = { ...editor.peek(), name });

// kind: "primary" | "sub" (a = id de rama) · "prim" | "sec" | "stat" (a = fila, b = id de runa)
export function pickRune(kind, a, b) {
  const ed = { ...editor.peek() };
  if (kind === "primary") {
    ed.primary = a;
    ed.prim = [];
    const s = pickSub(a, ed.sub);
    if (s !== ed.sub) {
      ed.sub = s;
      ed.sec = [];
    }
  } else if (kind === "sub") {
    if (a !== ed.sub) {
      ed.sub = a;
      ed.sec = [];
    }
  } else if (kind === "prim") {
    ed.prim = [...ed.prim];
    ed.prim[a] = b;
  } else if (kind === "stat") {
    ed.stats = [...ed.stats];
    ed.stats[a] = b;
  } else if (kind === "sec") {
    // Dos runas secundarias, de filas distintas; la mas antigua sale si se elige una tercera.
    ed.sec = [...ed.sec.filter(x => x.slot !== a), { slot: a, perk: b }];
    if (ed.sec.length > 2) ed.sec.shift();
  }
  editor.value = ed;
}

export async function savePage() {
  const ed = editor.peek();
  const prim = Array.from({ length: mainSlots(ed.primary).length }, (_, i) => ed.prim[i]);
  const stats = Array.from({ length: statSlots(ed.primary).length }, (_, i) => ed.stats[i]);
  if (prim.some(x => !x) || ed.sec.length < 2 || stats.some(x => !x)) return notify("Faltan runas por elegir");

  const sec = [...ed.sec].sort((a, b) => a.slot - b.slot).map(x => x.perk);
  const body = {
    name: ed.name.trim() || "Mi página",
    primaryStyleId: ed.primary,
    subStyleId: ed.sub,
    selectedPerkIds: [...prim, ...sec, ...stats],
    current: true,
  };
  try {
    if (ed.id) await api("PUT", "/lol-perks/v1/pages/" + ed.id, body);
    else await api("POST", "/lol-perks/v1/pages", body);
    notify("Página guardada", true);
    closeEditor();
    loadPages();
  } catch (e) {
    notify(e.message.includes("Max") ? "No tienes espacio para más páginas" : e.message);
  }
}
