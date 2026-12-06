/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { createGameServer } from '@tggame/base/server/http';
import { fixedLoop } from '@tggame/base/server/loop';
import { pump } from '@tggame/base/server/peers';
import { handleJoin, handleLobby, makeSync, partyHealth, type PartyPeer } from '@tggame/base/party/server';
import { Game } from './game.js';
import { isClientMessage, type ClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, SNAP_EVERY_TICKS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8095);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

type Peer = PartyPeer & {
  /** The table this socket has been sent; snapshots only make sense on top of it. */
  courseSeq: number;
};

const game = new Game();
const peers = new Map<WebSocket, Peer>();

const { wss, listen } = createGameServer({
  title: 'Slurp',
  port: PORT,
  devPort: 5178,
  bg: '#4f9d4a',
  fg: '#fffaf0',
  maxPayload: MAX_PAYLOAD_BYTES,
  health: partyHealth(game, MAX_PLAYERS),
});

function handle(ws: WebSocket, peer: Peer, msg: ClientMessage): void {
  if (msg.type === 'join') {
    handleJoin(game, ws, peers, peer, msg, { onJoined: (p) => void (p.courseSeq = -1) });
    return;
  }

  const id = peer.id;
  if (!id) return; // must join first
  switch (msg.type) {
    case 'aim':
      game.aim(id, msg.x, msg.y);
      break;
    case 'use':
      game.use(id);
      break;
    case 'settings':
      game.configure(id, msg.difficulty, msg.finale);
      break;
    default:
      handleLobby(game, peer, msg);
  }
}

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

pump<ClientMessage, Peer>(wss, {
  peers,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '', courseSeq: -1 }),
  message: (ws, peer, msg) => {
    handle(ws, peer, msg);
    if (msg.type !== 'aim') sync();
  },
  closed: (peer) => {
    if (peer.id) game.drop(peer.id);
    sync();
  },
});

listen();

// -------------------------------------------------------------- game loop

let lastSnapTick = 0;
let lastPhase = `${game.phase}:${game.courseSeq}`;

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

fixedLoop(
  (dtMs) => game.step(dtMs),
  () => {
    const phase = `${game.phase}:${game.courseSeq}`;
    if (phase !== lastPhase) {
      lastPhase = phase;
      sync();
    }
    if (game.live && game.tick - lastSnapTick >= SNAP_EVERY_TICKS) {
      lastSnapTick = game.tick;
      broadcast();
    }
  },
);
