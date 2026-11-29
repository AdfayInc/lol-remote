import { Gem, Shirt } from "lucide-preact";
import { asset } from "../../../api/lcu.js";
import { loadRecommended, loadSkins, replaceFor, spells } from "../../../state/loadout.js";
import { loadPages } from "../../../state/runes.js";
import { openSheet } from "../../../state/store.js";

function SpellButton({ slot, id }) {
  const spell = spells.value?.byId[id];
  return (
    <button
      type="button"
      class="spell"
      aria-label={`Cambiar hechizo ${slot}: ${spell?.name || "sin elegir"}`}
      onClick={() => openSheet("spell", { slot })}
    >
      {spell && <img src={asset(spell.iconPath)} alt="" />}
    </button>
  );
}

// Hechizos, aspecto y runas: lo que llevas ademas del campeon.
export function Loadout({ vm }) {
  return (
    <div class="loadout">
      <SpellButton slot={1} id={vm.me.spell1} />
      <SpellButton slot={2} id={vm.me.spell2} />
      {vm.allowSkins && (
        <button
          type="button"
          class="cut chip tool"
          onClick={() => {
            loadSkins();
            openSheet("skin");
          }}
        >
          <Shirt size={18} aria-hidden="true" />
          Aspecto
        </button>
      )}
      <button
        type="button"
        class="cut chip tool"
        onClick={() => {
          replaceFor.value = null;
          loadPages();
          loadRecommended();
          openSheet("runes");
        }}
      >
        <Gem size={18} aria-hidden="true" />
        Runas
      </button>
    </div>
  );
}
