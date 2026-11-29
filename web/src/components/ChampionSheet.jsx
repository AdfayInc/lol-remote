import { useState } from "preact/hooks";
import { champIcon } from "../api/lcu.js";
import { fold } from "../lib/format.js";
import { champs } from "../state/champSelect.js";
import { SearchField } from "./SearchField.jsx";
import { Sheet } from "./Sheet.jsx";

// Panel para elegir campeon con buscador. `only` (un Set) limita la lista, p. ej. a los que tienes.
export function ChampionSheet({ title, only, isSelected, onPick }) {
  const [q, setQ] = useState("");
  const key = fold(q.trim());
  const list = (champs.value || []).filter(c => (!only || only.has(c.id)) && (!key || c.key.includes(key)));
  return (
    <Sheet title={title}>
      <SearchField value={q} onInput={setQ} placeholder="Buscar campeón" />
      <div class="grid">
        {list.map(c => (
          <button
            type="button"
            key={c.id}
            class={`champ ${isSelected(c.id) ? "sel" : ""}`}
            aria-pressed={isSelected(c.id)}
            onClick={() => onPick(c.id)}
          >
            <img loading="lazy" src={champIcon(c.id)} alt="" />
            <span>{c.name}</span>
          </button>
        ))}
        {!list.length && <p class="lead">{champs.value ? "Ningún campeón coincide." : "Cargando campeones…"}</p>}
      </div>
    </Sheet>
  );
}
