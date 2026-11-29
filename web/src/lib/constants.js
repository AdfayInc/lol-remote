export const QUEUES = [
  { id: 420, name: "Solo/Dúo", kind: "Clasificatoria", full: "Clasificatoria Solo/Dúo" },
  { id: 440, name: "Flexible", kind: "Clasificatoria", full: "Clasificatoria Flexible" },
  { id: 400, name: "Reclutamiento", kind: "Normal", full: "Normal (Reclutamiento)" },
  { id: 480, name: "Swiftplay", kind: "Partida rápida", full: "Partida rápida (Swiftplay)" },
  { id: 450, name: "ARAM", kind: "Abismo de los Lamentos", full: "ARAM" },
];
export const QUEUE_NAME = Object.fromEntries(QUEUES.map(q => [q.id, q.full]));

export const POSITIONS = [
  ["TOP", "Top"],
  ["JUNGLE", "Jungla"],
  ["MIDDLE", "Mid"],
  ["BOTTOM", "ADC"],
  ["UTILITY", "Soporte"],
  ["FILL", "Autocompletar"],
];

export const POSITION_NAME = { TOP: "Top", JUNGLE: "Jungla", MIDDLE: "Mid", BOTTOM: "ADC", UTILITY: "Soporte" };

export const SWAP_KINDS = {
  "champion-swaps": { ask: "Pedir su campeón", wants: "quiere cambiar de campeón contigo" },
  "pick-order-swaps": { ask: "Pedir su turno de elección", wants: "quiere cambiar el turno de elección contigo" },
  "position-swaps": { ask: "Pedir su posición", wants: "quiere cambiar de posición contigo" },
};

export const PHASE_LABEL = {
  None: "Inicio",
  Lobby: "Lobby",
  Matchmaking: "En cola",
  ReadyCheck: "Partida encontrada",
  ChampSelect: "Selección",
  GameStart: "Iniciando",
  InProgress: "En partida",
  Reconnect: "Reconectar",
  WaitingForStats: "Fin de partida",
  PreEndOfGame: "Fin de partida",
  EndOfGame: "Fin de partida",
};

export const END_PHASES = ["WaitingForStats", "PreEndOfGame", "EndOfGame"];
