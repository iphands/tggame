/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { createGameServer } from '@tggame/base/server/http';
import { fixedLoop } from '@tggame/base/server/loop';
import { pump } from '@tggame/base/server/peers';
import { handleJoin, handleLobby, makeSync, partyHealth, type PartyPeer } from '@tggame/base/party/server';
import { Game } from './game.js';
import { isClientMessage, type ClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, SNAP_EVERY_TICKS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8099);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

const { wss, listen } = createGameServer({
  title: 'Shove',
  port: PORT,
  devPort: 5182,
  bg: '#a63a24',
  fg: '#fff6e8',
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
    case 'aim':
      game.aim(id, msg.x, msg.y);
      break;
    case 'dash':
      game.dash(id);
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
    // steering and dashing change nothing the state carries
    if (msg.type !== 'aim' && msg.type !== 'dash') sync();
  },
  closed: (peer) => {
    if (peer.id) game.drop(peer.id);
    sync();
  },
});

listen();

// -------------------------------------------------------------- game loop

let lastSnapTick = 0;
let lastPhase = `${game.phase}:${game.roundNo}`;

/** One snapshot, serialised once for everybody. */
function broadcast(): void {
  const snap = JSON.stringify(game.snapshot());
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    ws.send(snap);
  }
}

fixedLoop(
  (dtMs) => game.step(dtMs),
  () => {
    const phase = `${game.phase}:${game.roundNo}`;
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
