import { Button } from "../../components/Button.jsx";
import { playAgain } from "../../state/actions.js";

export function EndOfGame() {
  return (
    <div class="view">
      <div class="hero">
        <h1 class="title">Partida terminada</h1>
      </div>
      <div class="end">
        <Button variant="gold" onClick={playAgain}>
          Jugar de nuevo
        </Button>
      </div>
    </div>
  );
}
