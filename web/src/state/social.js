// Amigos, chat e invitaciones.
import { signal } from "@preact/signals";
import { api, Offline } from "../api/lcu.js";
import { END_PHASES } from "../lib/constants.js";
import { sheet, tab } from "./store.js";
import { notify } from "./toast.js";

export const friends = signal(null);
export const conversations = signal([]);
export const invites = signal([]); // invitaciones recibidas pendientes
export const sentInvites = signal([]); // invitaciones enviadas desde el lobby actual
export const chat = signal(null); // conversacion abierta: { id, name }
export const messages = signal(null);
export const seen = signal(loadSeen()); // id del ultimo mensaje leido por conversacion

let chatMe = null;
const enc = encodeURIComponent;

function loadSeen() {
  try {
    return JSON.parse(localStorage.getItem("seen")) || {};
  } catch {
    return {};
  }
}
function markSeen(id, lastId) {
  if (!lastId || seen.peek()[id] === lastId) return;
  seen.value = { ...seen.peek(), [id]: lastId };
  try {
    localStorage.setItem("seen", JSON.stringify(seen.peek()));
  } catch {}
}

export const isUnread = c => c.unreadMessageCount > 0 && !!c.lastMessage && c.lastMessage.id !== seen.value[c.id];
export const isMine = m => !!chatMe && (m.fromPid === chatMe.pid || m.fromId === chatMe.id);

// ---- Refrescos (los llama el bucle principal) ----

async function refreshInvites() {
  const list = (await api("GET", "/lol-lobby/v2/received-invitations")).filter(i => i.state === "Pending");
  const known = new Set(invites.peek().map(i => i.invitationId));
  if (list.some(i => !known.has(i.invitationId))) navigator.vibrate?.([200, 100, 200]);
  invites.value = list;
}

async function refreshFriends() {
  chatMe ??= await api("GET", "/lol-chat/v1/me");
  friends.value = await api("GET", "/lol-chat/v1/friends");
}

async function refreshConversations() {
  conversations.value = (await api("GET", "/lol-chat/v1/conversations")).filter(c => c.type === "chat");
}

async function refreshMessages() {
  const open = chat.peek();
  if (!open) return;
  const list = (await api("GET", `/lol-chat/v1/conversations/${enc(open.id)}/messages`)).filter(m => m.type !== "system");
  if (chat.peek()?.id !== open.id) return;
  messages.value = list;
  markSeen(open.id, list.at(-1)?.id);
}

let n = 0;
export async function tickSocial(p) {
  n++;
  const jobs = [];
  const idle = p === "None" || p === "Lobby" || END_PHASES.includes(p);
  if (idle) jobs.push(refreshInvites());
  else if (invites.peek().length) invites.value = [];

  if (tab.peek() === "friends") {
    if (!friends.peek() || n % 5 === 0) jobs.push(refreshFriends());
    if (chat.peek()) jobs.push(refreshMessages());
    else if (n % 3 === 0 || !conversations.peek().length) jobs.push(refreshConversations());
    if (p === "Lobby") jobs.push(api("GET", "/lol-lobby/v2/lobby/invitations").then(l => (sentInvites.value = l)));
  } else if (n % 10 === 1) {
    jobs.push(refreshConversations()); // para el aviso de mensajes sin leer en la pestaña
  }
  await Promise.allSettled(jobs);
}

// ---- Acciones ----

async function run(fn, done) {
  try {
    await fn();
    if (done) notify(done, true);
  } catch (e) {
    if (!(e instanceof Offline)) notify(e.message);
  }
}

export const acceptInvite = id => run(() => api("POST", `/lol-lobby/v2/received-invitations/${enc(id)}/accept`));
export const declineInvite = id =>
  run(async () => {
    await api("POST", `/lol-lobby/v2/received-invitations/${enc(id)}/decline`);
    invites.value = invites.peek().filter(i => i.invitationId !== id);
  });

export const inviteFriend = f =>
  run(async () => {
    const sent = await api("POST", "/lol-lobby/v2/lobby/invitations", [{ toSummonerId: f.summonerId, toPuuid: f.puuid }]);
    if (Array.isArray(sent)) sentInvites.value = [...sentInvites.peek(), ...sent];
  }, "Invitación enviada");

export async function openChat(f) {
  chat.value = { id: f.pid, name: f.gameName || f.name };
  messages.value = null;
  if (sheet.peek()) sheet.value = null;
  try {
    if (!conversations.peek().some(c => c.id === f.pid)) {
      await api("POST", "/lol-chat/v1/conversations", { id: f.pid, type: "chat" });
    }
    await refreshMessages();
  } catch (e) {
    if (!(e instanceof Offline)) notify(e.message);
  }
}
export const closeChat = () => (chat.value = null);

export async function sendMessage(body) {
  const open = chat.peek();
  if (!open || !body.trim()) return false;
  try {
    await api("POST", `/lol-chat/v1/conversations/${enc(open.id)}/messages`, { body: body.trim(), type: "chat" });
    await refreshMessages();
    return true;
  } catch (e) {
    notify(e instanceof Offline ? "Cliente no detectado" : e.message);
    return false;
  }
}
