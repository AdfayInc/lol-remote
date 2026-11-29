import { AutoAccept } from "../../components/AutoAccept.jsx";
import { createLobby } from "../../state/actions.js";
import { QueueList } from "./QueueList.jsx";

export function Home() {
  return (
    <div class="view">
      <div>
        <h1 class="title">Crear sala</h1>
        <p class="lead">Elige a qué quieres jugar.</p>
      </div>
      <QueueList onPick={createLobby} />
      <div class="end">
        <AutoAccept />
      </div>
    </div>
  );
}
