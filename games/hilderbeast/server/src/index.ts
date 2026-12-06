/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { createGameServer, pingOf } from '@tggame/base/server/http';
import { fixedLoop } from '@tggame/base/server/loop';
import { pump } from '@tggame/base/server/peers';
import { handleJoin, handleLobby, makeSync, partyHealth, type PartyPeer } from '@tggame/base/party/server';
import { Game } from './game.js';
import { stampOf } from '@tggame/base/shared/stamp';
import { isClientMessage, type ClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, SNAP_EVERY_TICKS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8097);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

const { wss, listen } = createGameServer({
  title: 'Hilder Beast',
  port: PORT,
  devPort: 5180,
  bg: '#1d1a2b',
  fg: '#f4ecd8',
  maxPayload: MAX_PAYLOAD_BYTES,
  health: partyHealth(game, MAX_PLAYERS),
});

function handle(ws: WebSocket, peer: PartyPeer, msg: ClientMessage): void {
  if (msg.type === 'join') {
    handleJoin(game, ws, peers, peer, msg);
    return;
  }

  const id = peer.id;
  if (!id) return; // must join first
  switch (msg.type) {
    case 'in':
      game.input(id, msg.x, msg.y, msg.b === 1, msg.a === 1, stampOf(msg));
      break;
    case 'settings':
      game.configure(id, msg.mode, msg.map, msg.speed);
      break;
    default:
      handleLobby(game, peer, msg);
  }
}

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

pump<ClientMessage, PartyPeer>(wss, {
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
