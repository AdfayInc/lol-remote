import { Button } from "../../components/Button.jsx";
import { acceptMatch, declineMatch } from "../../state/actions.js";
import { ready } from "../../state/store.js";

export function ReadyCheck() {
  const resp = ready.value?.playerResponse ?? "None";
  const answered = resp !== "None";
  return (
    <div class="view">
      <div class="hero">
        <h1 class="title">Partida encontrada</h1>
        <p class="lead">
          {resp === "Accepted" ? "Aceptada. Esperando a los demás…" : resp === "Declined" ? "Rechazada." : "Toca el círculo para entrar."}
        </p>
        <button type="button" class={`dial ${answered ? "done" : ""}`} disabled={answered} onClick={acceptMatch}>
          {resp === "Accepted" ? "Aceptada" : "Aceptar"}
        </button>
      </div>
      <div class="end">
        <Button variant="danger" onClick={declineMatch}>
          Rechazar
        </Button>
      </div>
    </div>
  );
}
