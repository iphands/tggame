/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { makeSync, type PartyPeer } from '@tggame/base/party/server';
import { realtimeLoop, serveParty } from '@tggame/base/party/serve';
import { stampOf } from '@tggame/base/shared/stamp';
import { Game } from './game.js';
import { cmdOf, isClientMessage, isCmd } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8102);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Midnight Snack', port: PORT, devPort: 5185, bg: '#1d2145', fg: '#fff6e8', maxPayload: MAX_PAYLOAD_BYTES },
  capacity: MAX_PLAYERS,
  game,
  peers,
  sync,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '' }),
  own: (id, msg) => {
    if (msg.type === 'settings') game.configure(id, msg.nights, msg.level);
    else game.command(id, cmdOf(msg), stampOf(msg), msg.v);
  },
  // the commands change nothing the state carries; a setting does, so it must not be busy
  busy: isCmd,
});

// -------------------------------------------------------------- game loop

/** One snapshot each: everybody, and each player's own mouse in full. */
function broadcast(): void {
  const frame = game.frame();
  if (!frame) return;
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    const snap = game.snapFor(peer.id, frame);
    if (snap) ws.send(JSON.stringify(snap));
  }
}

realtimeLoop(game, (dtMs) => game.step(dtMs), () => `${game.phase}:${game.tries}`, sync, broadcast);
