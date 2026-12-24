/** WebSocket entrypoint (the HTTP side is shared), plus the fixed-rate game loop. */
import { WebSocket } from 'ws';
import { makeSync, type PartyPeer } from '@tggame/base/party/server';
import { realtimeLoop, serveParty } from '@tggame/base/party/serve';
import { stampOf } from '@tggame/base/shared/stamp';
import { MAX_PAYLOAD_BYTES, MAX_PLAYERS } from '../../shared/src/constants.js';
import { cmdOf, isClientMessage, isCmd } from '../../shared/src/protocol.js';
import { Game } from './game.js';

const PORT = Number(process.env.PORT ?? 8103);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 120;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();
/** Send each joined socket the game state, if it changed. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Purrpendicular', port: PORT, devPort: 5186, bg: '#7a3f63', fg: '#fff6e8', maxPayload: MAX_PAYLOAD_BYTES },
  capacity: MAX_PLAYERS,
  game,
  peers,
  sync,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '' }),
  own: (id, msg) => {
    if (msg.type === 'look') game.setLook(id, msg.n);
    else if (msg.type === 'boxes') game.setBoxes(id, msg.on);
    else game.command(id, cmdOf(msg), stampOf(msg));
  },
  busy: isCmd,
});

/** One snapshot each: everybody, and each player's own cat in full. */
function broadcast(): void {
  const frame = game.frame();
  if (!frame) return;
  for (const [ws, peer] of peers) if (peer.id && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(game.snapFor(peer.id, frame)));
}

realtimeLoop(game, (dtMs) => game.step(dtMs), () => `${game.phase}:${game.gameNo}:${game.world?.tops.join()}`, sync, broadcast);
