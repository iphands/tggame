/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { createGameServer } from '@tggame/base/server/http';
import { fixedLoop } from '@tggame/base/server/loop';
import { abandonWatch, pump, reclaimSeat, send as sendJson, sendEnvelope, type Peer as BasePeer } from '@tggame/base/server/peers';
import { Game } from './game.js';
import { isClientMessage, type ClientMessage, type ServerMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, SNAP_EVERY_TICKS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8095);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

type Peer = BasePeer & {
  /** Last state sent, so unchanged state is not resent. */
  lastState: string;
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
  health: () => ({ phase: game.phase, players: game.players.size, bots: game.botCount(), capacity: MAX_PLAYERS }),
});

const send: (ws: WebSocket, msg: ServerMessage) => void = sendJson;

function handle(ws: WebSocket, peer: Peer, msg: ClientMessage): void {
  if (msg.type === 'join') {
    if (peer.id) game.drop(peer.id); // one identity per socket
    peer.id = null;
    const joined = game.join(msg.name, msg.token, msg.watch);
    if (joined === 'full') {
      send(ws, { type: 'full' });
      return;
    }
    reclaimSeat(peers, peer, joined.id);
    peer.id = joined.id;
    peer.lastState = '';
    peer.courseSeq = -1;
    send(ws, { type: 'welcome', selfId: joined.id, token: joined.token });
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
    case 'rename':
      game.rename(id, msg.name);
      break;
    case 'watch':
      game.watch(id, msg.on);
      break;
    case 'leave':
      game.leave(id);
      peer.id = null;
      break;
    case 'addBot':
      game.addBot(id);
      break;
    case 'removeBot':
      game.removeBot(id);
      break;
    case 'settings':
      game.configure(id, msg.difficulty, msg.finale);
      break;
    case 'start':
      game.start(id);
      break;
    case 'again':
      game.again(id);
      break;
    case 'abort':
      game.abort(id);
      break;
  }
}

/** Send each joined socket the game state, if it changed. */
function sync(): void {
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    const state = JSON.stringify(game.viewFor(peer.id));
    if (state !== peer.lastState) {
      peer.lastState = state;
      sendEnvelope(ws, 'state', state);
    }
  }
  watchAbandoned();
}

// An abandoned table (everyone closed the tab) must not strand the next visitor in a dead game.
const watchAbandoned = abandonWatch(game);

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
