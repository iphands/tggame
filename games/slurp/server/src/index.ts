/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { makeSync, type PartyPeer } from '@tggame/base/party/server';
import { realtimeLoop, serveParty } from '@tggame/base/party/serve';
import { Game } from './game.js';
import { isClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8095);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

type Peer = PartyPeer & {
  /** The table this socket has been sent; snapshots only make sense on top of it. */
  courseSeq: number;
};

const game = new Game();
const peers = new Map<WebSocket, Peer>();

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Slurp', port: PORT, devPort: 5178, bg: '#4f9d4a', fg: '#fffaf0', maxPayload: MAX_PAYLOAD_BYTES },
  capacity: MAX_PLAYERS,
  game,
  peers,
  sync,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '', courseSeq: -1 }),
  onJoined: (p) => void (p.courseSeq = -1),
  own: (id, msg) => {
    switch (msg.type) {
      case 'aim':
        game.aim(id, msg.x, msg.y, msg.pace);
        break;
      case 'use':
        game.use(id);
        break;
      case 'settings':
        game.configure(id, msg.difficulty, msg.finale);
        break;
    }
  },
  // aiming changes nothing the state carries
  busy: (msg) => msg.type === 'aim',
});

// -------------------------------------------------------------- game loop

/** The table (to sockets that do not have it yet), then one snapshot, serialised once for everybody. */
function broadcast(): void {
  let course = '';
  const snap = JSON.stringify(game.snapshot());
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    if (peer.courseSeq !== game.courseSeq) {
      peer.courseSeq = game.courseSeq;
      ws.send((course ||= JSON.stringify(game.courseMessage())));
    }
    ws.send(snap);
  }
}

realtimeLoop(game, (dtMs) => game.step(dtMs), () => `${game.phase}:${game.courseSeq}`, sync, broadcast);
