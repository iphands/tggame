/** WebSocket entrypoint (the HTTP side is shared). Sends each player only what they may see. */
import { WebSocket } from 'ws';
import { createGameServer } from '@tggame/base/server/http';
import { pump, send as sendJson } from '@tggame/base/server/peers';
import { handleJoin, handleLobby, makeSync, partyHealth, type PartyPeer } from '@tggame/base/party/server';
import { Game } from './game.js';
import { isClientMessage, type ClientMessage, type ServerMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, BOT_DELAY_MS, MAX_PAYLOAD_BYTES } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8092);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 40;

type Peer = PartyPeer & {
  /** Which revealed pages this socket already has (`book:index`), for game `sentGame`. */
  sentGame: number;
  sent: Set<string>;
};

const game = new Game();
const peers = new Map<WebSocket, Peer>();

const { wss, listen } = createGameServer({
  title: 'Doodle Telephone',
  port: PORT,
  devPort: 5175,
  bg: '#fff8e7',
  fg: '#1f2440',
  maxPayload: MAX_PAYLOAD_BYTES,
  health: partyHealth(game, MAX_PLAYERS),
});

const send: (ws: WebSocket, msg: ServerMessage) => void = sendJson;

function handle(ws: WebSocket, peer: Peer, msg: ClientMessage): void {
  if (msg.type === 'join') {
    handleJoin(game, ws, peers, peer, msg, {
      onJoined: (p) => {
        p.lastTask = '';
        p.sentGame = -1;
      },
    });
    return;
  }

  const id = peer.id;
  if (!id) return; // must join first
  switch (msg.type) {
    case 'settings':
      game.configure(id, msg.order);
      break;
    case 'pick':
      game.pick(id, msg.index);
      break;
    case 'write':
      game.write(id, msg.text);
      break;
    case 'draw':
      game.draw(id, msg.strokes);
      break;
    case 'guess':
      game.guess(id, msg.text);
      break;
    case 'skip':
      game.skip(id, msg.playerId);
      break;
    case 'heckle':
      game.heckle(id, msg.playerId, Date.now());
      break;
    case 'next':
      game.next(id);
      break;
    case 'heart':
      game.heart(id, msg.book, msg.page);
      break;
    default:
      // tele's "leave" is a drop: the seat is kept for a reconnect
      handleLobby(game, peer, msg, { leaveIsDrop: true });
  }
}

/** Push whatever changed to every joined socket: newly revealed pages, then the task, then the state. */
const sync = makeSync(game, peers, {
  prepare: () => game.visiblePages(),
  beforePeer: (ws, peer, pages) => {
    if (peer.sentGame !== game.gameNo) {
      peer.sentGame = game.gameNo;
      peer.sent.clear();
    }
    const fresh = pages.filter((ref) => !peer.sent.has(`${ref.book}:${ref.index}`));
    if (fresh.length) {
      for (const ref of fresh) peer.sent.add(`${ref.book}:${ref.index}`);
      send(ws, { type: 'pages', game: game.gameNo, pages: fresh });
    }
  },
  after: () => scheduleBots(),
});

// Bots hand their pages in one at a time after a short "thinking" pause.
let botTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleBots(): void {
  if (botTimer || !game.botsPending()) return;
  const delay = BOT_DELAY_MS.min + Math.random() * (BOT_DELAY_MS.max - BOT_DELAY_MS.min);
  botTimer = setTimeout(() => {
    botTimer = null;
    if (game.humansConnected() === 0) return; // nobody to play for
    game.stepBot();
    sync();
  }, delay);
}

pump<ClientMessage, Peer>(wss, {
  peers,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '', lastTask: '', sentGame: -1, sent: new Set() }),
  message: (ws, peer, msg) => {
    handle(ws, peer, msg);
    sync();
  },
  closed: (peer) => {
    if (peer.id) game.drop(peer.id);
    sync();
  },
});

listen();
