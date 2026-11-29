import { autoAccept } from "../state/store.js";

export function AutoAccept() {
  return (
    <label class="switch">
      <span>
        Aceptar partida automáticamente
        <small>Solo mientras esta página esté abierta</small>
      </span>
      <input type="checkbox" checked={autoAccept.value} onChange={e => (autoAccept.value = e.currentTarget.checked)} />
    </label>
  );
}
