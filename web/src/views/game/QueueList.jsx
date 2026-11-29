import { Check, ChevronRight } from "lucide-preact";
import { QUEUES } from "../../lib/constants.js";
import { PICK_STYLE, queues } from "../../state/queues.js";

function QueueRow({ id, name, hint, current, onPick }) {
  return (
    <button type="button" class={`cut row ${current ? "cur" : ""}`} aria-current={current ? "true" : undefined} onClick={() => onPick(id)}>
      <span class="row-text">
        <b>{name}</b>
        <small>{hint}</small>
      </span>
      {current ? <Check size={22} aria-label="Modo actual" /> : <ChevronRight size={22} aria-hidden="true" />}
    </button>
  );
}

// Colas disponibles, agrupadas por mapa. Se usa para crear la sala y para cambiar de modo en ella.
export function QueueList({ current, onPick }) {
  const live = queues.value;
  // Lo normal es mostrar las colas que el cliente ofrece hoy.
  // Si aun no han llegado, una lista fija con las habituales.
  if (!live) {
    return (
      <div class="stack">
        {QUEUES.map(q => (
          <QueueRow key={q.id} id={q.id} name={q.name} hint={q.kind} current={q.id === current} onPick={onPick} />
        ))}
      </div>
    );
  }
  const groups = [...new Set(live.map(q => q.group))];
  return groups.map(group => (
    <section class="stack queue-group" key={group}>
      <h2 class="group">{group}</h2>
      {live
        .filter(q => q.group === group)
        .map(q => (
          <QueueRow key={q.id} id={q.id} name={q.name} hint={PICK_STYLE[q.style].hint} current={q.id === current} onPick={onPick} />
        ))}
    </section>
  ));
}
