/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { pingOf } from '@tggame/base/server/http';
import { makeSync, type PartyPeer } from '@tggame/base/party/server';
import { realtimeLoop, serveParty } from '@tggame/base/party/serve';
import { Game } from './game.js';
import { stampOf } from '@tggame/base/shared/stamp';
import { isClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8097);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Hilder Beast', port: PORT, devPort: 5180, bg: '#1d1a2b', fg: '#f4ecd8', maxPayload: MAX_PAYLOAD_BYTES },
  capacity: MAX_PLAYERS,
  game,
  peers,
  sync,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '' }),
  own: (id, msg) => {
    switch (msg.type) {
      case 'in':
        game.input(id, msg.x, msg.y, msg.b === 1, msg.a === 1, stampOf(msg));
        break;
      case 'settings':
        game.configure(id, msg.mode, msg.map, msg.speed);
        break;
      case 'look':
        game.setLook(id, msg.n);
        break;
    }
  },
  // controls change nothing the state carries
  busy: (msg) => msg.type === 'in',
});

// A private test server only: with DEBUG_CATCH=1, `kill -USR2 <pid>` makes a catch happen now,
// so the cutscene can be looked at without waiting for one. Never set where people play.
if (process.env.DEBUG_CATCH === '1') process.on('SIGUSR2', () => console.log(`debug catch: ${game.debugCatch() ? 'done' : 'nobody to catch'}`));

// -------------------------------------------------------------- game loop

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

realtimeLoop(game, (dtMs) => game.step(dtMs), () => game.rev, sync, broadcast);
