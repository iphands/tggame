/** WebSocket entrypoint (the HTTP side is shared). Sends each player only what they may see. */
import { WebSocket } from 'ws';
import { createGameServer } from '@tggame/base/server/http';
import { pump } from '@tggame/base/server/peers';
import { handleJoin, handleLobby, makeSync, notePings, partyHealth, type PartyPeer } from '@tggame/base/party/server';
import { Game } from './game.js';
import { isClientMessage, type ClientMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, TICK_MS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8094);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 60;

const game = new Game();
const peers = new Map<WebSocket, PartyPeer>();

const { wss, listen } = createGameServer({
  title: 'Spoons',
  port: PORT,
  devPort: 5177,
  bg: '#fffaf0',
  fg: '#1f2440',
  maxPayload: MAX_PAYLOAD_BYTES,
  health: partyHealth(game, MAX_PLAYERS),
});

function handle(ws: WebSocket, peer: PartyPeer, msg: ClientMessage): void {
  const now = Date.now();
  if (msg.type === 'join') {
    handleJoin(game, ws, peers, peer, msg, { timed: true, onJoined: (p) => void (p.lastTask = '') });
    return;
  }

  const id = peer.id;
  if (!id) return; // must join first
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
    default:
      handleLobby(game, peer, msg, { timed: true });
  }
}

/** Push whatever changed to every joined socket: their cards, then the table. */
const sync = makeSync(game, peers);

// The game has no clock of its own: deals, heckles and bots all happen here.
setInterval(() => {
  if (game.phase === 'lobby' || game.phase === 'finale') return;
  notePings(peers, game);
  game.tick(Date.now());
  sync();
}, TICK_MS);

pump<ClientMessage, PartyPeer>(wss, {
  peers,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '', lastTask: '' }),
  message: (ws, peer, msg) => {
    handle(ws, peer, msg);
    sync();
  },
  closed: (peer) => {
    if (peer.id) game.drop(peer.id, Date.now());
    sync();
  },
});

listen();
