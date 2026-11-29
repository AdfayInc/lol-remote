import { Pencil, Plus, Trash2 } from "lucide-preact";
import { asset } from "../../api/lcu.js";
import { Button } from "../../components/Button.jsx";
import { activatePage, deletePage, openEditor, pages, pagesError, runeData } from "../../state/runes.js";

function Page({ page }) {
  const { styleById, perks } = runeData.value;
  const main = styleById[page.primaryStyleId];
  const sub = styleById[page.subStyleId];
  const icon = perks[(page.selectedPerkIds || [])[0]] || main;
  return (
    <div class={`cut page ${page.current ? "cur" : ""}`}>
      <button type="button" class="page-main" onClick={() => activatePage(page.id)}>
        {icon ? <img src={asset(icon.iconPath)} alt="" /> : <span class="page-noicon" />}
        <span class="row-text">
          <b>{page.name}</b>
          <small>
            {page.current && <em>Activa</em>}
            {[main?.name, sub?.name].filter(Boolean).join(" + ")}
          </small>
        </span>
      </button>
      {page.isEditable && (
        <button type="button" class="icon-btn" aria-label={`Editar ${page.name}`} onClick={() => openEditor(page)}>
          <Pencil size={18} />
        </button>
      )}
      {page.isDeletable && (
        <button type="button" class="icon-btn del" aria-label={`Borrar ${page.name}`} onClick={() => deletePage(page.id)}>
          <Trash2 size={18} />
        </button>
      )}
    </div>
  );
}

export function RunePages() {
  const list = pages.value;
  const error = pagesError.value;
  return (
    <div class="view">
      <div>
        <h1 class="title">Páginas de runas</h1>
        <p class="lead">Toca una página para activarla.</p>
      </div>
      {error ? (
        <p class="lead">{error}</p>
      ) : !list ? (
        <p class="lead">Cargando…</p>
      ) : (
        <div class="stack">
          {list.map(p => (
            <Page key={p.id} page={p} />
          ))}
          {!list.length && <p class="lead">Todavía no tienes páginas. Crea la primera.</p>}
        </div>
      )}
      <div class="end">
        <Button onClick={() => openEditor(null)}>
          <Plus size={20} aria-hidden="true" />
          Nueva página
        </Button>
      </div>
    </div>
  );
}
