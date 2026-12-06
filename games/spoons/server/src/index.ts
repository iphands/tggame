/** WebSocket entrypoint (the HTTP side is shared). Sends each player only what they may see. */
import { WebSocket } from 'ws';
import { makeSync, notePings, type PartyPeer } from '@tggame/base/party/server';
import { serveParty } from '@tggame/base/party/serve';
import { Game } from './game.js';
import { isClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, TICK_MS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8094);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 60;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

/** Push whatever changed to every joined socket: their cards, then the table. */
const sync = makeSync(game, peers);

serveParty({
  server: { title: 'Spoons', port: PORT, devPort: 5177, bg: '#fffaf0', fg: '#1f2440', maxPayload: MAX_PAYLOAD_BYTES },
  capacity: MAX_PLAYERS,
  game,
  peers,
  sync,
  timed: true,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '', lastTask: '' }),
  onJoined: (p) => void (p.lastTask = ''),
  own: (id, msg) => {
    const now = Date.now();
    switch (msg.type) {
      case 'settings':
        game.configure(id, msg.rounds);
        break;
      case 'pass':
        game.pass(id, msg.card, now);
        break;
      case 'grab':
        // each seat's round trip first: a grab is judged by when the hand moved
        notePings(peers, game);
        game.grab(id, now);
        break;
      case 'heckle':
        game.heckle(id, now);
        break;
      case 'skip':
        game.skip(id, now);
        break;
    }
  },
});

// The game has no clock of its own: deals, heckles and bots all happen here.
setInterval(() => {
  if (game.phase === 'lobby' || game.phase === 'finale') return;
  notePings(peers, game);
  game.tick(Date.now());
  sync();
}, TICK_MS);
