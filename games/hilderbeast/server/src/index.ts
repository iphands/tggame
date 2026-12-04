/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { createGameServer, pingOf } from '@tggame/base/server/http';
import { fixedLoop } from '@tggame/base/server/loop';
import { abandonWatch, pump, reclaimSeat, send as sendJson, sendEnvelope, type Peer as BasePeer } from '@tggame/base/server/peers';
import { Game } from './game.js';
import { stampOf } from '@tggame/base/shared/stamp';
import { isClientMessage, type ClientMessage, type ServerMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, SNAP_EVERY_TICKS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8097);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

type Peer = BasePeer & {
  /** Last state sent, so unchanged state is not resent. */
  lastState: string;
};

const game = new Game();
const peers = new Map<WebSocket, Peer>();

const { wss, listen } = createGameServer({
  title: 'Hilder Beast',
  port: PORT,
  devPort: 5180,
  bg: '#1d1a2b',
  fg: '#f4ecd8',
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
    send(ws, { type: 'welcome', selfId: joined.id, token: joined.token });
    return;
  }

  const id = peer.id;
  if (!id) return; // must join first
  switch (msg.type) {
    case 'in':
      game.input(id, msg.x, msg.y, msg.b === 1, msg.a === 1, stampOf(msg));
      break;
    case 'watch':
      game.watch(id, msg.on);
      break;
    case 'rename':
      game.rename(id, msg.name);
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
      game.configure(id, msg.mode, msg.map, msg.speed);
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
  open: () => ({ lastState: '' }),
  message: (ws, peer, msg) => {
    handle(ws, peer, msg);
    if (msg.type !== 'in') sync();
  },
  closed: (peer) => {
    if (peer.id) game.drop(peer.id);
    sync();
  },
});

listen();

// A private test server only: with DEBUG_CATCH=1, `kill -USR2 <pid>` makes a catch happen now,
// so the cutscene can be looked at without waiting for one. Never set where people play.
if (process.env.DEBUG_CATCH === '1') process.on('SIGUSR2', () => console.log(`debug catch: ${game.debugCatch() ? 'done' : 'nobody to catch'}`));

// -------------------------------------------------------------- game loop

let lastSnapTick = 0;
let lastRev = game.rev;

/** One snapshot each: a player is sent only what they can see. */
function broadcast(): void {
  const frame = game.frame();
  if (!frame) return;
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    // how late this player sees everybody else: what a catch of theirs is judged by
    game.notePing(peer.id, pingOf(ws));
    const snap = game.snapFor(peer.id, frame);
    if (snap) ws.send(JSON.stringify(snap));
  }
}

fixedLoop(
  (dtMs) => game.step(dtMs),
  () => {
    if (game.rev !== lastRev) {
      lastRev = game.rev;
      sync();
    }
    if (game.live && game.tick - lastSnapTick >= SNAP_EVERY_TICKS) {
      lastSnapTick = game.tick;
      broadcast();
    }
  },
);
