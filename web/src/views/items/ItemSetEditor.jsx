import { Plus, Trash2 } from "lucide-preact";
import { useState } from "preact/hooks";
import { asset } from "../../api/lcu.js";
import { Button } from "../../components/Button.jsx";
import { ChampionSheet } from "../../components/ChampionSheet.jsx";
import { SearchField } from "../../components/SearchField.jsx";
import { Sheet } from "../../components/Sheet.jsx";
import { fold } from "../../lib/format.js";
import { champName } from "../../state/champSelect.js";
import {
  addBlock,
  addItem,
  closeSetEditor,
  items,
  removeBlock,
  removeItem,
  renameBlock,
  renameSet,
  saveSet,
  setEditor,
  toggleChampion,
} from "../../state/itemSets.js";
import { openSheet, sheet } from "../../state/store.js";

function ItemPicker({ block }) {
  const [q, setQ] = useState("");
  const set = setEditor.value;
  const key = fold(q.trim());
  const list = items.value.store.filter(i => !key || i.key.includes(key));
  const inBlock = id => set.blocks[block]?.items.find(x => x.id === String(id))?.count || 0;
  return (
    <Sheet title={`Añadir a ${set.blocks[block]?.type || "bloque"}`}>
      <SearchField value={q} onInput={setQ} placeholder="Buscar objeto" />
      <div class="item-grid">
        {list.map(i => (
          <button type="button" key={i.id} class={`pick ${inBlock(i.id) ? "sel" : ""}`} onClick={() => addItem(block, i.id)}>
            <img loading="lazy" src={asset(i.icon)} alt="" />
            {inBlock(i.id) > 0 && <em>{inBlock(i.id)}</em>}
            <span>{i.name}</span>
            <small>{i.price}</small>
          </button>
        ))}
        {!list.length && <p class="lead">Ningún objeto coincide.</p>}
      </div>
    </Sheet>
  );
}

export function ItemSetEditor() {
  const set = setEditor.value;
  const champions = set.associatedChampions || [];
  const open = sheet.value;

  return (
    <div class="view select">
      <label class="named">
        Nombre
        <span class="cut field">
          <input type="text" maxlength={40} value={set.title} onInput={e => renameSet(e.currentTarget.value)} />
        </span>
      </label>

      <button type="button" class="cut row" onClick={() => openSheet("champions")}>
        <span class="row-text">
          <b>{champions.length ? champions.map(champName).join(", ") : "Todos los campeones"}</b>
          <small>Toca para elegir con qué campeones aparece</small>
        </span>
      </button>

      {set.blocks.map((block, b) => (
        <section class="block" key={b}>
          <div class="block-head">
            <span class="cut field">
              <input
                type="text"
                maxlength={40}
                aria-label="Nombre del bloque"
                value={block.type}
                onInput={e => renameBlock(b, e.currentTarget.value)}
              />
            </span>
            <button type="button" class="icon-btn del" aria-label={`Borrar el bloque ${block.type}`} onClick={() => removeBlock(b)}>
              <Trash2 size={18} />
            </button>
          </div>
          <div class="block-items">
            {block.items.map((it, i) => {
              const item = items.value?.byId[it.id];
              return (
                <button type="button" key={i} class="item" aria-label={`Quitar ${item?.name || "objeto"}`} onClick={() => removeItem(b, i)}>
                  {item && <img loading="lazy" src={asset(item.icon)} alt="" />}
                  {it.count > 1 && <em>{it.count}</em>}
                </button>
              );
            })}
            <button type="button" class="item add" aria-label={`Añadir objeto a ${block.type}`} onClick={() => openSheet("items", { block: b })}>
              <Plus size={22} />
            </button>
          </div>
        </section>
      ))}
      {set.blocks.some(b => b.items.length) && <p class="lead hint">Toca un objeto para quitarlo.</p>}

      <Button onClick={addBlock}>
        <Plus size={20} aria-hidden="true" />
        Añadir bloque
      </Button>

      <div class="lockbar pair">
        <Button variant="quiet" onClick={closeSetEditor}>
          Cancelar
        </Button>
        <Button variant="gold" onClick={saveSet}>
          Guardar conjunto
        </Button>
      </div>

      {open?.id === "items" && <ItemPicker block={open.block} />}
      {open?.id === "champions" && (
        <ChampionSheet title="¿Para qué campeones?" isSelected={id => champions.includes(id)} onPick={toggleChampion} />
      )}
    </div>
  );
}
