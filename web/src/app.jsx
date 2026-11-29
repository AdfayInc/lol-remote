import { Header } from "./components/Header.jsx";
import { TabBar } from "./components/TabBar.jsx";
import { Toast } from "./components/Toast.jsx";
import { chat } from "./state/social.js";
import { phase, tab } from "./state/store.js";
import { FriendsTab } from "./views/friends/index.jsx";
import { GameTab } from "./views/game/index.jsx";
import { ItemsTab } from "./views/items/index.jsx";
import { RunesTab } from "./views/runes/index.jsx";

const TABS = { game: GameTab, friends: FriendsTab, runes: RunesTab, items: ItemsTab };

export function App() {
  const Tab = TABS[tab.value];
  // La seleccion de campeon y el chat traen su propia barra superior:
  // se quita la cabecera general para darles toda la altura de la pantalla.
  const immersive = (tab.value === "game" && phase.value === "ChampSelect") || (tab.value === "friends" && !!chat.value);
  return (
    <div class={`app ${immersive ? "immersive" : ""}`}>
      <Header />
      <main class="main" id="main">
        <Tab />
      </main>
      <Toast />
      <TabBar />
    </div>
  );
}
