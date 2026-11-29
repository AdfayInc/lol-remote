import { useEffect } from "preact/hooks";
import { AppHint } from "../../components/AppHint.jsx";
import { END_PHASES } from "../../lib/constants.js";
import { online, phase } from "../../state/store.js";
import { EndOfGame } from "./EndOfGame.jsx";
import { Home } from "./Home.jsx";
import { InGame } from "./InGame.jsx";
import { Invites } from "./Invites.jsx";
import { Lobby } from "./Lobby.jsx";
import { Offline } from "./Offline.jsx";
import { Queue } from "./Queue.jsx";
import { ReadyCheck } from "./ReadyCheck.jsx";
import { ChampSelect } from "./select/index.jsx";

function viewFor(on, p) {
  if (!on) return Offline;
  if (p === "None") return Home;
  if (p === "Lobby") return Lobby;
  if (p === "Matchmaking") return Queue;
  if (p === "ReadyCheck") return ReadyCheck;
  if (p === "ChampSelect") return ChampSelect;
  if (END_PHASES.includes(p)) return EndOfGame;
  return InGame;
}

export function GameTab() {
  const View = viewFor(online.value, phase.value);
  useEffect(() => {
    document.getElementById("main").scrollTop = 0;
  }, [View]);
  return (
    <>
      {/* El aviso solo en pantallas tranquilas, nunca en medio de una seleccion. */}
      {(View === Home || View === Offline) && <AppHint />}
      <Invites />
      <View />
    </>
  );
}
