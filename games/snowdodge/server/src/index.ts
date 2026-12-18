/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { makeSync, type PartyPeer } from '@tggame/base/party/server';
import { realtimeLoop, serveParty } from '@tggame/base/party/serve';
import { stampOf } from '@tggame/base/shared/stamp';
import { Game } from './game.js';
import { isClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8100);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Snow Dodge', port: PORT, devPort: 5183, bg: '#1d3b6e', fg: '#f4f9ff', maxPayload: MAX_PAYLOAD_BYTES },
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
        game.command(id, { k: 'in', x: msg.x, y: msg.y }, stampOf(msg));
        break;
      case 'throw':
        game.command(id, { k: 'throw', x: msg.x, y: msg.y }, stampOf(msg));
        break;
      case 'dive':
      case 'catch':
      case 'wind':
        game.command(id, { k: msg.type }, stampOf(msg));
        break;
      case 'settings':
        game.configure(id, msg.rounds, msg.botSkill);
        break;
    }
  },
  // the commands change nothing the state carries; a setting does, so it must not be busy
  busy: (msg) => msg.type === 'in' || msg.type === 'throw' || msg.type === 'dive' || msg.type === 'catch' || msg.type === 'wind',
});

// -------------------------------------------------------------- game loop

/** One snapshot each: everybody's bodies, and each player's own in full. */
function broadcast(): void {
  const frame = game.frame();
  if (!frame) return;
  for (const [ws, peer] of peers) {
    if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
    const snap = game.snapFor(peer.id, frame);
    if (snap) ws.send(JSON.stringify(snap));
  }
}

realtimeLoop(game, (dtMs) => game.step(dtMs), () => `${game.phase}:${game.roundNo}`, sync, broadcast);
