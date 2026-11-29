import { AutoAccept } from "../../components/AutoAccept.jsx";
import { Button } from "../../components/Button.jsx";
import { mmss } from "../../lib/format.js";
import { cancelSearch } from "../../state/actions.js";
import { search } from "../../state/store.js";

export function Queue() {
  const s = search.value || {};
  return (
    <div class="view">
      <div class="hero">
        <p class="lead">Buscando partida…</p>
        <div class="clock">{mmss(s.timeInQueue || 0)}</div>
        {s.estimatedQueueTime ? <p class="lead">Tiempo estimado: {mmss(s.estimatedQueueTime)}</p> : null}
      </div>
      <div class="end">
        <AutoAccept />
        <Button variant="danger" onClick={cancelSearch}>
          Cancelar búsqueda
        </Button>
      </div>
    </div>
  );
}
