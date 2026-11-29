import { Repeat, UserPlus } from "lucide-preact";
import { champIcon } from "../../api/lcu.js";
import { AutoAccept } from "../../components/AutoAccept.jsx";
import { Button } from "../../components/Button.jsx";
import { ChampionSheet } from "../../components/ChampionSheet.jsx";
import { Sheet } from "../../components/Sheet.jsx";
import { POSITION_NAME, POSITIONS } from "../../lib/constants.js";
import { createLobby, leaveLobby, setPositions, startSearch } from "../../state/actions.js";
import { QueueList } from "./QueueList.jsx";
import { champName } from "../../state/champSelect.js";
import { PICK_STYLE, queueName, queues } from "../../state/queues.js";
import { owned, setSlot, slotsOf } from "../../state/quickplay.js";
import { closeSheet, lobby, openSheet, sheet, tab } from "../../state/store.js";

function Chips({ options, value, onPick, columns }) {
  return (
    <div class="chips" style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}>
      {options.map(([id, name]) => (
        <button
          type="button"
          class={`cut chip ${value === id ? "sel" : ""}`}
          aria-pressed={value === id}
          onClick={() => onPick(value === id ? "UNSELECTED" : id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function RolePicker({ label, value, onPick }) {
  return (
    <fieldset class="roles">
      <legend>{label}</legend>
      <Chips options={POSITIONS} value={value} onPick={onPick} />
    </fieldset>
  );
}

// Partida Casual: cada opcion es un campeon con su posicion.
function SlotPicker({ index, slot }) {
  const lanes = POSITIONS.filter(([id]) => id !== "FILL");
  return (
    <fieldset class="roles">
      <legend>{index === 0 ? "Primera opción" : "Segunda opción"}</legend>
      <button type="button" class="cut row slot-row" onClick={() => openSheet("slot", { index })}>
        {slot.championId > 0 && <img src={champIcon(slot.championId)} alt="" />}
        <span class="row-text">
          <b>{champName(slot.championId) || "Elegir campeón"}</b>
          <small>{POSITION_NAME[slot.positionPreference] || "Sin posición"}</small>
        </span>
      </button>
      <Chips options={lanes} value={slot.positionPreference} columns={5} onPick={v => setSlot(index, { positionPreference: v })} />
    </fieldset>
  );
}

export function Lobby() {
  const l = lobby.value;
  const cfg = l?.gameConfig || {};
  const me = l?.localMember || {};
  const count = (l?.members || []).length;
  const first = me.firstPositionPreference || "UNSELECTED";
  const second = me.secondPositionPreference || "UNSELECTED";
  const style = queues.value?.find(q => q.id === cfg.queueId)?.style;
  const slots = cfg.showQuickPlaySlotSelection ? slotsOf(l) : null;
  const open = sheet.value;

  return (
    <div class="view">
      <div>
        <h1 class="title">{queueName(cfg.queueId) || (cfg.isCustom ? "Personalizada" : "Lobby")}</h1>
        {l && (
          <p class="lead">
            {count === 1 ? "1 jugador en la sala" : `${count} jugadores en la sala`}
            {me.isLeader ? "" : ". No eres el líder."}
          </p>
        )}
        {style && <p class="lead mode-hint">{PICK_STYLE[style].hint}.</p>}
        {/* Solo quien puede cambiar la actividad de la sala (normalmente el lider). */}
        {l && me.allowedChangeActivity !== false && !cfg.isCustom && (
          <button type="button" class="cut chip change-mode" onClick={() => openSheet("mode")}>
            <Repeat size={16} aria-hidden="true" />
            Cambiar modo
          </button>
        )}
      </div>

      {slots ? (
        slots.map((slot, i) => <SlotPicker key={i} index={i} slot={slot} />)
      ) : (
        cfg.showPositionSelector && (
          <>
            <RolePicker label="Rol principal" value={first} onPick={v => setPositions(v, second)} />
            <RolePicker label="Rol secundario" value={second} onPick={v => setPositions(first, v)} />
          </>
        )
      )}

      <div class="end">
        <AutoAccept />
        <Button onClick={() => (tab.value = "friends")}>
          <UserPlus size={20} aria-hidden="true" />
          Invitar amigos
        </Button>
        <Button variant="gold" disabled={!l?.canStartActivity} onClick={startSearch}>
          Buscar partida
        </Button>
        <Button variant="danger" onClick={leaveLobby}>
          Salir del lobby
        </Button>
      </div>

      {open?.id === "mode" && (
        <Sheet title="Cambiar modo de juego">
          <QueueList
            current={cfg.queueId}
            onPick={id => {
              closeSheet();
              if (id !== cfg.queueId) createLobby(id); // el cliente cambia la cola y mantiene el grupo
            }}
          />
        </Sheet>
      )}

      {open?.id === "slot" && slots && (
        <ChampionSheet
          title={open.index === 0 ? "Campeón de la primera opción" : "Campeón de la segunda opción"}
          only={owned.value}
          isSelected={id => slots[open.index].championId === id}
          onPick={id => {
            setSlot(open.index, { championId: id });
            closeSheet();
          }}
        />
      )}
    </div>
  );
}
