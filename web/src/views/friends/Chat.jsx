import { ArrowLeft, Send } from "lucide-preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { chat, closeChat, isMine, messages, sendMessage } from "../../state/social.js";

const hhmm = ts => {
  const d = new Date(ts);
  return isNaN(d) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export function Chat() {
  const [draft, setDraft] = useState("");
  const list = messages.value;
  const end = useRef(null);
  const count = list?.length ?? 0;

  // Baja al ultimo mensaje al abrir y cada vez que llega uno nuevo.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count]);

  async function submit(e) {
    e.preventDefault();
    const text = draft;
    setDraft("");
    if (!(await sendMessage(text))) setDraft(text);
  }

  return (
    <div class="view chat">
      <div class="chat-head">
        <button type="button" class="icon-btn" aria-label="Volver a amigos" onClick={closeChat}>
          <ArrowLeft size={22} />
        </button>
        <h1 class="sub">{chat.value.name}</h1>
      </div>

      <div class="msgs">
        {!list ? (
          <p class="lead">Cargando mensajes…</p>
        ) : !list.length ? (
          <p class="lead">Todavía no hay mensajes. Escribe el primero.</p>
        ) : (
          list.map(m => (
            <div key={m.id} class={`msg ${isMine(m) ? "mine" : ""}`}>
              <p>{m.body}</p>
              <time>{hhmm(m.timestamp)}</time>
            </div>
          ))
        )}
        <span ref={end} />
      </div>

      <form class="composer" onSubmit={submit}>
        <label class="cut field">
          <input
            type="text"
            placeholder="Escribe un mensaje"
            autocomplete="off"
            maxlength={500}
            value={draft}
            onInput={e => setDraft(e.currentTarget.value)}
          />
        </label>
        <button type="submit" class="cut send" aria-label="Enviar mensaje" disabled={!draft.trim()}>
          <Send size={20} />
        </button>
      </form>
    </div>
  );
}
