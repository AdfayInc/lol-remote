import { Button } from "../../components/Button.jsx";
import { QUEUE_NAME } from "../../lib/constants.js";
import { acceptInvite, declineInvite, friends, invites } from "../../state/social.js";

// Invitaciones recibidas: aparecen arriba de la pestaña Partida mientras no estes jugando.
export function Invites() {
  const list = invites.value;
  if (!list.length) return null;
  const nameOf = i =>
    i.fromSummonerName || friends.value?.find(f => f.puuid === i.fromPuuid)?.gameName || "Un amigo";
  return (
    <div class="invites">
      {list.map(i => (
        <div class="cut notice" key={i.invitationId}>
          <p>
            <b>{nameOf(i)}</b> te invita a {QUEUE_NAME[i.gameConfig?.queueId] || "una partida"}.
          </p>
          <div class="notice-actions">
            <Button variant="quiet" onClick={() => declineInvite(i.invitationId)}>
              Rechazar
            </Button>
            <Button variant="hex" disabled={i.canAcceptInvitation === false} onClick={() => acceptInvite(i.invitationId)}>
              Unirme
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
