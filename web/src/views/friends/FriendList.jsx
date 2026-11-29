import { useState } from "preact/hooks";
import { asset } from "../../api/lcu.js";
import { conversations, friends, inviteFriend, isUnread, openChat, sentInvites } from "../../state/social.js";
import { online, phase } from "../../state/store.js";

const inLol = f => f.product === "league_of_legends" && f.availability !== "offline" && f.availability !== "mobile";

function statusOf(f) {
  if (f.availability === "offline") return "Desconectado";
  if (f.availability === "mobile") return "En el móvil";
  if (f.product !== "league_of_legends") return f.productName || "En otro juego";
  const g = f.lol?.gameStatus || "";
  if (g === "inGame") return "En partida";
  if (g === "championSelect") return "En selección de campeón";
  if (g === "inQueue") return "En cola";
  if (g.startsWith("hosting")) return "En una sala";
  if (f.availability === "away") return "Ausente";
  if (f.availability === "dnd") return "Ocupado";
  return "Conectado";
}

// Primero quien esta en League, luego el resto de conectados, al final los desconectados.
const rank = f => (inLol(f) ? 0 : f.availability === "offline" ? 2 : 1);
const nameOf = f => f.gameName || f.name || "";

function Friend({ f, unread, canInvite, invited }) {
  return (
    <div class={`cut friend ${inLol(f) ? "" : "dim"}`}>
      <button type="button" class="page-main" onClick={() => openChat(f)}>
        <img loading="lazy" src={asset(`/lol-game-data/assets/v1/profile-icons/${f.icon || 29}.jpg`)} alt="" />
        <span class="row-text">
          <b>{nameOf(f)}</b>
          <small class={inLol(f) ? "live" : ""}>{statusOf(f)}</small>
        </span>
        {unread && <i class="badge" aria-label="Mensajes sin leer" />}
      </button>
      {canInvite && (
        <button type="button" class="text-btn" disabled={invited} onClick={() => inviteFriend(f)}>
          {invited ? "Invitado" : "Invitar"}
        </button>
      )}
    </div>
  );
}

export function FriendList() {
  const [showOffline, setShowOffline] = useState(false);
  const list = friends.value;
  const inLobby = phase.value === "Lobby";

  if (!list) {
    return (
      <div class="view">
        <h1 class="title">Amigos</h1>
        <p class="lead">{online.value === false ? "Cliente no detectado. Abre League en tu PC." : "Cargando…"}</p>
      </div>
    );
  }

  const unread = new Set(conversations.value.filter(isUnread).map(c => c.id));
  const pending = new Set(sentInvites.value.filter(i => i.state === "Pending").map(i => i.toSummonerId));
  const sorted = [...list].sort(
    (a, b) => Number(unread.has(b.pid)) - Number(unread.has(a.pid)) || rank(a) - rank(b) || nameOf(a).localeCompare(nameOf(b)),
  );
  const offline = sorted.filter(f => f.availability === "offline" && !unread.has(f.pid));
  const shown = showOffline ? sorted : sorted.filter(f => !offline.includes(f));

  return (
    <div class="view">
      <div>
        <h1 class="title">Amigos</h1>
        <p class="lead">
          {inLobby ? "Toca un amigo para escribirle, o invítalo a tu sala." : "Toca un amigo para escribirle."}
        </p>
      </div>
      <div class="stack">
        {shown.map(f => (
          <Friend key={f.pid} f={f} unread={unread.has(f.pid)} canInvite={inLobby && inLol(f)} invited={pending.has(f.summonerId)} />
        ))}
        {!shown.length && <p class="lead">No hay amigos conectados ahora.</p>}
      </div>
      {offline.length > 0 && (
        <button type="button" class="text-btn wide" onClick={() => setShowOffline(!showOffline)}>
          {showOffline ? "Ocultar desconectados" : `Mostrar desconectados (${offline.length})`}
        </button>
      )}
    </div>
  );
}
