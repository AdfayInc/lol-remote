import { Button } from "../../components/Button.jsx";
import { reconnect } from "../../state/actions.js";
import { phase } from "../../state/store.js";

export function InGame() {
  const dropped = phase.value === "Reconnect";
  return (
    <div class="view">
      <div class="hero">
        <h1 class="title">{dropped ? "Te has desconectado de la partida" : "Partida en curso"}</h1>
        <p class="lead">{dropped ? "La partida sigue. Vuelve a entrar desde aquí." : "Suerte en la Grieta."}</p>
      </div>
      {dropped && (
        <div class="end">
          <Button variant="gold" onClick={reconnect}>
            Reconectar
          </Button>
        </div>
      )}
    </div>
  );
}
