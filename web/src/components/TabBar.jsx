import { Backpack, Gem, Swords, Users } from "lucide-preact";
import { conversations, isUnread } from "../state/social.js";
import { closeSheet, tab } from "../state/store.js";

const TABS = [
  ["game", "Partida", Swords],
  ["friends", "Amigos", Users],
  ["runes", "Runas", Gem],
  ["items", "Objetos", Backpack],
];

export function TabBar() {
  const unread = conversations.value.some(isUnread);
  return (
    <nav class="tabs">
      {TABS.map(([id, label, Icon]) => (
        <button
          type="button"
          aria-current={tab.value === id ? "page" : undefined}
          onClick={() => {
            closeSheet(); // un panel abierto pertenece a la pestaña que se deja
            tab.value = id;
          }}
        >
          <span class="tab-icon">
            <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
            {id === "friends" && unread && <i class="badge" aria-label="Mensajes sin leer" />}
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}
