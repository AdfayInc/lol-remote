import { asset } from "../../api/lcu.js";
import { Button } from "../../components/Button.jsx";
import {
  allowedSubs,
  closeEditor,
  editor,
  mainSlots,
  pickRune,
  renamePage,
  runeData,
  savePage,
  statSlots,
  subSlots,
} from "../../state/runes.js";

function Rune({ item, selected, keystone, onPick }) {
  if (!item) return null;
  return (
    <button
      type="button"
      class={`perk ${selected ? "sel" : ""} ${keystone ? "key" : ""}`}
      aria-pressed={selected}
      aria-label={item.name}
      onClick={onPick}
    >
      <img src={asset(item.iconPath)} alt="" />
    </button>
  );
}

export function RuneEditor() {
  const ed = editor.value;
  const { styles, perks } = runeData.value;
  const subs = allowedSubs(ed.primary);

  return (
    <div class="view select">
      <label class="named">
        Nombre
        <span class="cut field">
          <input type="text" maxlength={24} value={ed.name} onInput={e => renamePage(e.currentTarget.value)} />
        </span>
      </label>

      <section class="tree">
        <h2 class="sub">Rama principal</h2>
        <div class="perks">
          {styles.map(s => (
            <Rune key={s.id} item={s} selected={s.id === ed.primary} onPick={() => pickRune("primary", s.id)} />
          ))}
        </div>
        {mainSlots(ed.primary).map((slot, i) => (
          <div class="perks" key={i}>
            {slot.perks.map(id => (
              <Rune key={id} item={perks[id]} selected={ed.prim[i] === id} keystone={i === 0} onPick={() => pickRune("prim", i, id)} />
            ))}
          </div>
        ))}
      </section>

      <section class="tree">
        <h2 class="sub">Rama secundaria</h2>
        <p class="lead">Elige dos runas de filas distintas.</p>
        <div class="perks">
          {styles
            .filter(s => subs.includes(s.id))
            .map(s => (
              <Rune key={s.id} item={s} selected={s.id === ed.sub} onPick={() => pickRune("sub", s.id)} />
            ))}
        </div>
        {subSlots(ed.sub).map((slot, i) => (
          <div class="perks" key={i}>
            {slot.perks.map(id => (
              <Rune
                key={id}
                item={perks[id]}
                selected={ed.sec.some(x => x.slot === i && x.perk === id)}
                onPick={() => pickRune("sec", i, id)}
              />
            ))}
          </div>
        ))}
      </section>

      <section class="tree">
        <h2 class="sub">Fragmentos</h2>
        {statSlots(ed.primary).map((slot, i) => (
          <div class="perks" key={i}>
            {slot.perks.map(id => (
              <Rune key={id} item={perks[id]} selected={ed.stats[i] === id} onPick={() => pickRune("stat", i, id)} />
            ))}
          </div>
        ))}
      </section>

      <div class="lockbar pair">
        <Button variant="quiet" onClick={closeEditor}>
          Cancelar
        </Button>
        <Button variant="gold" onClick={savePage}>
          Guardar página
        </Button>
      </div>
    </div>
  );
}
