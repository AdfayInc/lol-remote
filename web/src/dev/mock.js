// Cliente de League simulado para trabajar en el diseño sin abrir el juego.
// Uso: `npm run dev` y abrir http://localhost:5173/?mock=ChampSelect
// (None, Lobby, Matchmaking, ReadyCheck, ChampSelect, InProgress, Reconnect, EndOfGame, Offline).
// Se combina con ?tab=friends|runes|items y con ?click=<selector> (ver auto.js).
// No llega a la build final.

const NAMES = [
  "Aatrox", "Ahri", "Akali", "Alistar", "Amumu", "Anivia", "Annie", "Ashe", "Bardo", "Blitzcrank", "Brand", "Braum",
  "Caitlyn", "Camille", "Darius", "Diana", "Draven", "Ekko", "Elise", "Ezreal", "Fiora", "Fizz", "Garen", "Gnar",
  "Gragas", "Graves", "Irelia", "Janna", "Jax", "Jayce", "Jhin", "Jinx", "Kai'Sa", "Karma", "Katarina", "Kayn",
  "Kennen", "Lee Sin", "Leona", "Lux", "Malphite", "Nami", "Nautilus", "Orianna", "Pyke", "Riven", "Sett", "Thresh",
  "Vayne", "Yasuo", "Zed",
];
const STYLE_NAMES = ["Precisión", "Dominación", "Brujería", "Valor", "Inspiración"];
const SPELLS = [[1, "Purificación"], [3, "Extenuación"], [4, "Destello"], [6, "Fantasma"], [7, "Curación"], [11, "Castigo"], [12, "Teleportación"], [14, "Ignición"], [21, "Barrera"]];
const ITEMS = [
  [1001, "Botas", 300], [1036, "Espada Larga", 350], [1055, "Hoja de Doran", 450], [2003, "Poción de Vida", 50],
  [3006, "Grebas de Berserker", 1100], [3020, "Botas de Hechicero", 1100], [3031, "Filo del Infinito", 3450],
  [3036, "Recuerdos de Lord Dominik", 3100], [3072, "Sanguinaria", 3400], [3089, "Sombrero Mortal de Rabadon", 3500],
  [3157, "Reloj de Arena de Zhonya", 3250], [6672, "Matakrakens", 3000], [3094, "Cañón de Fuego Rápido", 2650],
  [3046, "Bailarín Espectral", 2650], [3026, "Ángel de la Guarda", 3200], [3340, "Tótem Sigiloso", 0],
];
const FRIENDS = [
  ["Kirara", "league_of_legends", "chat", "outOfGame"], ["Sombra Azul", "league_of_legends", "chat", "inGame"],
  ["elPoro", "league_of_legends", "away", "outOfGame"], ["Nyx", "league_of_legends", "dnd", "championSelect"],
  ["Tarkov", "valorant", "chat", ""], ["Mirlo", "league_of_legends", "mobile", ""], ["Vex Main", "", "offline", ""],
  ["Zafiro", "", "offline", ""],
];

let s; // estado, creado en la primera llamada
function state() {
  if (s) return s;
  const styles = STYLE_NAMES.map((name, i) => {
    const id = 8000 + i * 100;
    const row = (n, type) => ({ type, perks: [1, 2, 3].map(k => id + n * 10 + k) });
    return {
      id,
      name,
      iconPath: `/perk-images/${id}.png`,
      allowedSubStyles: STYLE_NAMES.map((_, j) => 8000 + j * 100).filter(x => x !== id),
      slots: [
        row(0, "kKeyStone"),
        row(1, "kMixedRegularSplashable"),
        row(2, "kMixedRegularSplashable"),
        row(3, "kMixedRegularSplashable"),
        ...[0, 1, 2].map(n => ({ type: "kStatMod", perks: [1, 2, 3].map(k => 5000 + n * 10 + k) })),
      ],
    };
  });
  const perkIds = [...new Set(styles.flatMap(st => st.slots.flatMap(sl => sl.perks)))];
  const ago = min => new Date(Date.now() - min * 60000).toISOString();
  const friends = FRIENDS.map(([gameName, product, availability, gameStatus], i) => ({
    gameName, product, availability, productName: product === "valorant" ? "VALORANT" : "",
    pid: `f${i}@mock`, id: `f${i}`, puuid: `pu${i}`, summonerId: 500 + i, icon: 10 + i, lol: gameStatus ? { gameStatus } : {},
  }));
  const params = new URLSearchParams(location.search);
  s = {
    phase: params.get("mock") || "None",
    mode: params.get("mode") || "draft", // draft | blind | aram: como se elige en la seleccion simulada
    t0: Date.now(),
    queueId: +params.get("queue") || 420,
    slots: [{ championId: 2, skinId: 2000, positionPreference: "MIDDLE", perks: "", spell1: 4, spell2: 14 }],
    pos: ["MIDDLE", "BOTTOM"],
    resp: "None",
    pick: 2,
    locked: false,
    spells: [4, 14],
    skin: 2000,
    trades: [{ id: 1, cellId: 0, state: "AVAILABLE" }, { id: 2, cellId: 4, state: "RECEIVED" }],
    order: [{ id: 7, cellId: 0, state: "AVAILABLE" }],
    invites: [{ invitationId: "inv1", fromSummonerName: "Kirara", state: "Pending", canAcceptInvitation: true, gameConfig: { queueId: 440 } }],
    sent: [],
    friends,
    chats: {
      "f0@mock": [
        { id: "a1", body: "¿Jugamos unas flex?", fromPid: "f0@mock", timestamp: ago(12), type: "chat" },
        { id: "a2", body: "Dame 5 minutos, termino esta y voy", fromPid: "me@mock", timestamp: ago(11), type: "chat" },
        { id: "a3", body: "Vale, voy abriendo sala. Te invito cuando salgas", fromPid: "f0@mock", timestamp: ago(2), type: "chat" },
      ],
    },
    sets: [
      { uid: "u1", title: "Ahri mid estándar", associatedChampions: [2], associatedMaps: [11], mode: "any", map: "any", type: "custom", sortrank: 0, startedFrom: "blank", preferredItemSlots: [],
        blocks: [
          { type: "Inicio", hideIfSummonerSpell: "", showIfSummonerSpell: "", items: [{ id: "1055", count: 1 }, { id: "2003", count: 2 }, { id: "3340", count: 1 }] },
          { type: "Objetos principales", hideIfSummonerSpell: "", showIfSummonerSpell: "", items: [{ id: "3020", count: 1 }, { id: "3089", count: 1 }, { id: "3157", count: 1 }] },
        ] },
      { uid: "u2", title: "Tiradores con crítico", associatedChampions: [], associatedMaps: [], mode: "any", map: "any", type: "custom", sortrank: 0, startedFrom: "blank", preferredItemSlots: [],
        blocks: [{ type: "Build", hideIfSummonerSpell: "", showIfSummonerSpell: "", items: [3006, 6672, 3031, 3094, 3036, 3072, 3026].map(id => ({ id: String(id), count: 1 })) }] },
    ],
    styles,
    perks: perkIds.map(id => ({ id, name: "Runa " + id, iconPath: `/perk-images/${id}.png` })),
    pages: [
      { id: 1, name: "Daño explosivo", current: true, isEditable: true, isDeletable: true, primaryStyleId: 8100, subStyleId: 8200, selectedPerkIds: [8101, 8112, 8123, 8131, 8211, 8222, 5001, 5012, 5023] },
      { id: 2, name: "Tanque de línea", current: false, isEditable: true, isDeletable: true, primaryStyleId: 8300, subStyleId: 8000, selectedPerkIds: [8302, 8311, 8322, 8333, 8012, 8031, 5002, 5011, 5021] },
    ],
  };
  return s;
}

export function mockAsset(path) {
  const n = +(path.match(/(\d+)\.(png|jpg)$/)?.[1] ?? 0);
  const hue = (n * 47) % 360;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' fill='hsl(${hue} 40% 26%)'/>` +
    `<circle cx='32' cy='25' r='12' fill='hsl(${hue} 55% 66%)'/><path d='M10 64c0-14 10-22 22-22s22 8 22 22z' fill='hsl(${hue} 50% 50%)'/></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

function session(m) {
  const secs = 30 - (Math.floor((Date.now() - m.t0) / 1000) % 30);
  const ally = (cellId, championId, intent, pos, gameName = "") =>
    ({ cellId, championId, championPickIntent: intent, assignedPosition: pos, gameName, spell1Id: 4, spell2Id: 7, selectedSkinId: 0 });
  const timer = { adjustedTimeLeftInPhase: secs * 1000, phase: m.locked ? "FINALIZATION" : "BAN_PICK" };
  if (m.mode === "aram") {
    return {
      localPlayerCellId: 2, queueId: 2400, actions: [], theirTeam: [], bans: {}, trades: [], pickOrderSwaps: [], positionSwaps: [],
      myTeam: [12, 30, 44, 7, 41].map((championId, cellId) => ({ ...ally(cellId, championId, 0, ""), spell1Id: m.spells[0], spell2Id: m.spells[1] })),
      benchEnabled: true, benchChampions: [8, 21, 35].map(championId => ({ championId })), rerollsRemaining: 1, allowSkinSelection: true, timer,
    };
  }
  if (m.mode === "blind") {
    return {
      localPlayerCellId: 2, queueId: 4320, hasSimultaneousPicks: true, bans: {}, trades: [], pickOrderSwaps: [], positionSwaps: [],
      actions: [[{ id: 2, actorCellId: 2, type: "pick", championId: m.pick, completed: m.locked, isInProgress: !m.locked, isAllyAction: true }]],
      myTeam: [0, 1, 2, 3, 4].map(cellId => ({ ...ally(cellId, 0, cellId === 2 ? m.pick : 0, ""), spell1Id: m.spells[0], spell2Id: m.spells[1], selectedSkinId: m.skin })),
      theirTeam: [5, 6, 7, 8, 9].map(cellId => ({ cellId, championId: 0, championPickIntent: 0 })),
      allowSkinSelection: true, benchEnabled: false, timer,
    };
  }
  return {
    localPlayerCellId: 2,
    queueId: 420,
    actions: [
      [{ id: 1, actorCellId: 7, type: "ban", championId: 5, completed: true, isInProgress: false, isAllyAction: false }],
      [{ id: 2, actorCellId: 2, type: "pick", championId: m.pick, completed: m.locked, isInProgress: !m.locked, isAllyAction: true }],
    ],
    myTeam: [
      ally(0, 12, 0, "top", "Kirara"),
      ally(1, 0, 30, "jungle"),
      { ...ally(2, m.locked ? m.pick : 0, m.pick, "middle"), spell1Id: m.spells[0], spell2Id: m.spells[1], selectedSkinId: m.skin },
      ally(3, 0, 0, "bottom"),
      ally(4, 41, 0, "utility"),
    ],
    theirTeam: [5, 6, 7, 8, 9].map((cellId, i) => ({ cellId, championId: [20, 46, 0, 0, 0][i], championPickIntent: 0 })),
    bans: { myTeamBans: [9, 15, 33], theirTeamBans: [22, 50] },
    trades: m.trades,
    pickOrderSwaps: m.order,
    positionSwaps: [],
    allowSkinSelection: true,
    timer,
    benchEnabled: false,
  };
}

function skins(m) {
  const base = m.pick * 1000;
  return ["", "Guardiana Estelar", "Academia", "PROYECTO", "Florecer Espiritual"].map((kind, i) => ({
    id: base + i,
    name: kind ? `${NAMES[m.pick - 1]} ${kind}` : NAMES[m.pick - 1],
    tilePath: `/skins/${base + i}.png`,
    isBase: i === 0,
    unlocked: i !== 3,
    disabled: false,
    childSkins: i === 1 ? [["#e23b5a", "#f7c9d2"], ["#3b7fe2"], ["#3be2a0", "#0d4f3a"]].map((colors, k) => ({ id: base + 10 + k, name: "Croma " + (k + 1), unlocked: true, colors })) : [],
  }));
}

export async function mockApi(method, path, body) {
  const m = state();
  const is = (verb, p) => method === verb && path === p;
  await new Promise(r => setTimeout(r, 30));
  if (m.phase === "Offline") throw Object.assign(new Error("offline"), { status: 503 });

  // ---- Flujo de partida ----
  if (is("GET", "/lol-gameflow/v1/gameflow-phase")) return m.phase;
  if (is("GET", "/lol-gameflow/v1/session")) return { gameData: { queue: { gameMode: "CLASSIC", mapId: 11 } }, map: { id: 11 } };
  if (is("GET", "/lol-summoner/v1/current-summoner")) return { summonerId: 1001, summonerLevel: 120 };
  if (is("POST", "/lol-lobby/v2/lobby")) return (m.queueId = body.queueId), (m.phase = "Lobby"), null;
  if (is("DELETE", "/lol-lobby/v2/lobby")) return (m.phase = "None"), null;
  if (is("GET", "/lol-lobby/v2/lobby")) {
    return {
      gameConfig: { queueId: m.queueId, showPositionSelector: [420, 440, 400].includes(m.queueId), showQuickPlaySlotSelection: m.queueId === 480 },
      localMember: { isLeader: true, firstPositionPreference: m.pos[0], secondPositionPreference: m.pos[1], playerSlots: m.slots },
      members: [{}, {}],
      canStartActivity: true,
    };
  }
  if (path.endsWith("/player-slots")) return (m.slots = body), null;
  if (is("GET", "/lol-champions/v1/owned-champions-minimal")) return NAMES.map((_, i) => ({ id: i + 1, freeToPlay: i % 3 === 0, ownership: { owned: i % 2 === 0 } }));
  if (is("GET", "/lol-game-queues/v1/queues")) {
    const q = (id, name, gameMode, pickMode, gameSelectModeGroup, gameSelectPriority, extra = {}) =>
      ({ id, name, gameMode, pickMode, gameSelectModeGroup, gameSelectPriority, queueAvailability: "Available", isVisible: true, isCustom: false, category: "PvP", ...extra });
    return [
      q(480, "Partida Casual", "SWIFTPLAY", "", "kSummonersRift", 40, { showQuickPlaySlotSelection: true }),
      q(400, "Normal", "CLASSIC", "TeamBuilderDraftPickStrategy", "kSummonersRift", 30),
      q(420, "Clasificatoria Solo/Dúo", "CLASSIC", "TeamBuilderDraftPickStrategy", "kSummonersRift", 20, { isRanked: true }),
      q(440, "Clasificatoria Flexible", "CLASSIC", "TeamBuilderDraftPickStrategy", "kSummonersRift", 10, { isRanked: true }),
      q(450, "ARAM", "ARAM", "AllRandomPickStrategy", "kARAM", 40),
      q(2400, "ARAM: Caos", "KIWI", "AllRandomPickStrategy", "kARAM", 40),
      q(1750, "Arena 3x6", "CHERRY", "SimulPickStrategy", "kAlternativeLeagueGameModes", 0),
      q(890, "Intermedio", "SWIFTPLAY", "SimulPickStrategy", "kSummonersRift", 50, { category: "VersusAi" }),
    ];
  }
  if (path.endsWith("/position-preferences")) return (m.pos = [body.firstPreference, body.secondPreference]), null;
  if (is("POST", "/lol-lobby/v2/lobby/matchmaking/search")) return (m.phase = "Matchmaking"), (m.t0 = Date.now()), null;
  if (is("DELETE", "/lol-lobby/v2/lobby/matchmaking/search")) return (m.phase = "Lobby"), null;
  if (is("GET", "/lol-matchmaking/v1/search")) return { timeInQueue: 47 + (Date.now() - m.t0) / 1000, estimatedQueueTime: 95 };
  if (is("GET", "/lol-matchmaking/v1/ready-check")) return { playerResponse: m.resp };
  if (path.endsWith("/ready-check/accept")) return (m.resp = "Accepted"), null;
  if (path.endsWith("/ready-check/decline")) return (m.resp = "Declined"), null;
  if (is("POST", "/lol-lobby/v2/play-again")) return (m.phase = "Lobby"), null;
  if (is("POST", "/lol-gameflow/v1/reconnect")) return (m.phase = "InProgress"), null;

  // ---- Invitaciones ----
  if (is("GET", "/lol-lobby/v2/received-invitations")) return m.invites;
  if (path.startsWith("/lol-lobby/v2/received-invitations/")) {
    if (path.endsWith("/accept")) m.phase = "Lobby";
    return (m.invites = []), null;
  }
  if (is("GET", "/lol-lobby/v2/lobby/invitations")) return m.sent;
  if (is("POST", "/lol-lobby/v2/lobby/invitations")) {
    const added = body.map(i => ({ ...i, state: "Pending" }));
    return m.sent.push(...added), added;
  }

  // ---- Seleccion de campeon ----
  if (path.endsWith("/champion-summary.json")) return NAMES.map((name, i) => ({ id: i + 1, name }));
  if (path.endsWith("/summoner-spells.json")) return SPELLS.map(([id, name]) => ({ id, name, summonerLevel: 1, gameModes: ["CLASSIC"], iconPath: `/spells/${id}.png` }));
  if (path.endsWith("-champion-ids")) return NAMES.map((_, i) => i + 1);
  if (is("GET", "/lol-champ-select/v1/session")) return session(m);
  if (is("GET", "/lol-champ-select/v1/skin-carousel-skins")) return skins(m);
  if (is("PATCH", "/lol-champ-select/v1/session/my-selection")) {
    if (body.spell1Id) m.spells = [body.spell1Id, body.spell2Id];
    if (body.selectedSkinId) m.skin = body.selectedSkinId;
    return null;
  }
  const sw = path.match(/session\/(champion-swaps|pick-order-swaps|position-swaps)\/(\d+)\/(\w+)$/);
  if (sw) {
    const list = sw[1] === "champion-swaps" ? m.trades : m.order;
    const next = { request: "SENT", accept: "INVALID", decline: "AVAILABLE", cancel: "AVAILABLE" }[sw[3]];
    list.forEach(x => x.id == sw[2] && (x.state = next));
    return null;
  }
  if (method === "PATCH") return (m.pick = body.championId), (m.skin = body.championId * 1000), null;
  if (path.endsWith("/complete")) return (m.locked = true), null;
  if (path.startsWith("/lol-perks/v1/recommended-pages/")) {
    return [8100, 8200].map(st => ({
      primaryPerkStyleId: st,
      secondaryPerkStyleId: 8000,
      perks: [st + 1, st + 12, st + 23, st + 31, 8011, 8022, 5001, 5012, 5023].map(id => ({ id, name: id % 100 === 1 ? (st === 8100 ? "Electrocutar" : "Invocar a Aery") : "Runa " + id, iconPath: `/perk-images/${id}.png` })),
    }));
  }

  // ---- Amigos y chat ----
  if (is("GET", "/lol-chat/v1/me")) return { pid: "me@mock", id: "me" };
  if (is("GET", "/lol-chat/v1/friends")) return m.friends;
  if (is("GET", "/lol-chat/v1/conversations")) {
    return Object.entries(m.chats).map(([id, list]) => ({ id, pid: id, type: "chat", lastMessage: list.at(-1), unreadMessageCount: list.at(-1)?.fromPid === "me@mock" ? 0 : 1 }));
  }
  if (is("POST", "/lol-chat/v1/conversations")) return (m.chats[body.id] ??= []), body;
  const conv = path.match(/^\/lol-chat\/v1\/conversations\/([^/]+)\/messages$/);
  if (conv) {
    const list = (m.chats[decodeURIComponent(conv[1])] ??= []);
    if (method === "POST") list.push({ id: "m" + Date.now(), body: body.body, fromPid: "me@mock", timestamp: new Date().toISOString(), type: "chat" });
    return list;
  }

  // ---- Objetos ----
  if (path.endsWith("/items.json")) return ITEMS.map(([id, name, priceTotal]) => ({ id, name, priceTotal, inStore: true, displayInItemSets: true, iconPath: `/items/${id}.png` }));
  if (path.startsWith("/lol-item-sets/")) {
    if (method === "PUT") m.sets = body.itemSets;
    return { accountId: 1001, itemSets: m.sets, timestamp: 0 };
  }

  // ---- Runas ----
  if (is("GET", "/lol-perks/v1/styles")) return m.styles;
  if (is("GET", "/lol-perks/v1/perks")) return m.perks;
  if (is("GET", "/lol-perks/v1/pages")) return m.pages;
  if (is("PUT", "/lol-perks/v1/currentpage")) return m.pages.forEach(p => (p.current = p.id === body)), null;
  // Como en una cuenta real con las paginas llenas: no queda hueco para otra.
  if (is("GET", "/lol-perks/v1/inventory")) return { canAddCustomPage: m.pages.length < 2 };
  if (is("POST", "/lol-perks/v1/pages")) {
    if (m.pages.length >= 2) throw new Error("Max pages reached");
    m.pages.forEach(p => (p.current = false));
    return m.pages.push({ ...body, id: Date.now(), isEditable: true, isDeletable: true }), null;
  }
  const page = path.match(/^\/lol-perks\/v1\/pages\/(\d+)$/);
  if (page && method === "PUT") {
    if (body.current) m.pages.forEach(p => (p.current = false));
    return Object.assign(m.pages.find(p => p.id == page[1]), body), null;
  }
  if (page && method === "DELETE") return (m.pages = m.pages.filter(p => p.id != page[1])), null;

  throw new Error(`Mock: ${method} ${path} no implementado`);
}
