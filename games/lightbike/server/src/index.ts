/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { pingOf } from '@tggame/base/server/http';
import { makeSync, type PartyPeer } from '@tggame/base/party/server';
import { realtimeLoop, serveParty } from '@tggame/base/party/serve';
import { Game } from './game.js';
import { isClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8096);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

type Peer = PartyPeer & {
  /** The floor this socket has been sent; snapshots only make sense on top of it. */
  roundSeq: number;
};

const game = new Game();
const peers = new Map<WebSocket, Peer>();

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Lightbikes', port: PORT, devPort: 5179, bg: '#07041a', fg: '#f1ecff', maxPayload: MAX_PAYLOAD_BYTES },
  capacity: MAX_PLAYERS,
  game,
  peers,
  sync,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '', roundSeq: -1 }),
  onJoined: (p) => void (p.roundSeq = -1),
  own: (id, msg) => {
    switch (msg.type) {
      case 'turn':
        game.turn(id, msg.d, msg.at, msg.seq, msg.t);
        break;
      case 'boost':
        game.boost(id, msg.on);
        break;
      case 'brake':
        game.brake(id, msg.on, msg.t, msg.seq);
        break;
      case 'bust':
        game.bust(id, msg.t);
        break;
      case 'settings':
        game.configure(id, msg);
        break;
    }
  },
  // riding changes nothing the state carries
  busy: (msg) => msg.type === 'turn' || msg.type === 'boost' || msg.type === 'brake' || msg.type === 'bust',
});

// -------------------------------------------------------------- game loop

/**
 * The floor (to sockets that do not have it yet), then one snapshot, serialised once for
 * everybody; what is a rider's own (`you`) is spliced in front for that rider alone.
 */
function broadcast(): void {
  let arena = '';
  const snap = JSON.stringify(game.snapshot());
  const tail = snap.slice(1);
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    // what a rider could have seen, and how late a turn of theirs may be, rest on this
    game.notePing(peer.id, pingOf(ws));
    if (peer.roundSeq !== game.roundSeq) {
      peer.roundSeq = game.roundSeq;
      ws.send((arena ||= JSON.stringify(game.arenaMessage())));
    }
    const you = game.youFor(peer.id);
    ws.send(you ? `{"you":${JSON.stringify(you)},${tail}` : snap);
  }
}

realtimeLoop(game, (dtMs) => game.step(dtMs), () => game.rev, sync, broadcast);
