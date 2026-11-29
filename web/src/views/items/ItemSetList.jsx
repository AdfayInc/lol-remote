import { Plus, Trash2 } from "lucide-preact";
import { asset, champIcon } from "../../api/lcu.js";
import { Button } from "../../components/Button.jsx";
import { champName } from "../../state/champSelect.js";
import { deleteSet, items, itemSets, itemSetsError, openSetEditor } from "../../state/itemSets.js";

function SetRow({ set }) {
  const champions = set.associatedChampions || [];
  const all = (set.blocks || []).flatMap(b => b.items || []);
  const preview = all.slice(0, 6);
  return (
    <div class="cut page">
      <button type="button" class="page-main" onClick={() => openSetEditor(set)}>
        {champions.length === 1 && <img src={champIcon(champions[0])} alt="" />}
        <span class="row-text">
          <b>{set.title}</b>
          <small>
            {champions.length === 0
              ? "Todos los campeones"
              : champions.length === 1
                ? champName(champions[0])
                : `${champions.length} campeones`}
          </small>
          <span class="mini-items">
            {preview.map((it, i) => {
              const item = items.value?.byId[it.id];
              return item ? <img key={i} loading="lazy" src={asset(item.icon)} alt={item.name} /> : null;
            })}
            {all.length > preview.length && <small>+{all.length - preview.length}</small>}
          </span>
        </span>
      </button>
      <button type="button" class="icon-btn del" aria-label={`Borrar ${set.title}`} onClick={() => deleteSet(set.uid)}>
        <Trash2 size={18} />
      </button>
    </div>
  );
}

export function ItemSetList() {
  const list = itemSets.value;
  const error = itemSetsError.value;
  return (
    <div class="view">
      <div>
        <h1 class="title">Conjuntos de objetos</h1>
        <p class="lead">Prepara aquí tu lista de compra. Aparece en la tienda durante la partida.</p>
      </div>
      {error ? (
        <p class="lead">{error}</p>
      ) : !list ? (
        <p class="lead">Cargando…</p>
      ) : (
        <div class="stack">
          {list.map(s => (
            <SetRow key={s.uid} set={s} />
          ))}
          {!list.length && <p class="lead">Todavía no tienes conjuntos. Crea el primero.</p>}
        </div>
      )}
      <div class="end">
        <Button onClick={() => openSetEditor(null)}>
          <Plus size={20} aria-hidden="true" />
          Nuevo conjunto
        </Button>
      </div>
    </div>
  );
}
