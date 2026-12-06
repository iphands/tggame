/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { makeSync, type PartyPeer } from '@tggame/base/party/server';
import { realtimeLoop, serveParty } from '@tggame/base/party/serve';
import { Game } from './game.js';
import { isClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8099);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Shove', port: PORT, devPort: 5182, bg: '#a63a24', fg: '#fff6e8', maxPayload: MAX_PAYLOAD_BYTES },
  capacity: MAX_PLAYERS,
  game,
  peers,
  sync,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '' }),
  own: (id, msg) => {
    switch (msg.type) {
      case 'aim':
        game.aim(id, msg.x, msg.y);
        break;
      case 'dash':
        game.dash(id);
        break;
      case 'settings':
        game.configure(id, msg.knockback, msg.bumpers);
        break;
    }
  },
  // steering and dashing change nothing the state carries; a setting does, so it must not be busy
  busy: (msg) => msg.type === 'aim' || msg.type === 'dash',
});

// -------------------------------------------------------------- game loop

/** One snapshot, serialised once for everybody. */
function broadcast(): void {
  const snap = JSON.stringify(game.snapshot());
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    ws.send(snap);
  }
}

realtimeLoop(game, (dtMs) => game.step(dtMs), () => `${game.phase}:${game.roundNo}`, sync, broadcast);
