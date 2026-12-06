/** WebSocket entrypoint (the HTTP side is shared). Sends each player only what they may see. */
import { WebSocket } from 'ws';
import { createGameServer } from '@tggame/base/server/http';
import { pump, send as sendJson } from '@tggame/base/server/peers';
import { handleJoin, handleLobby, makeSync, notePings, partyHealth, type PartyPeer } from '@tggame/base/party/server';
import { Game } from './game.js';
import { isClientMessage, type ClientMessage, type ServerMessage } from '../../shared/src/protocol.js';
import { MAX_PLAYERS, MAX_PAYLOAD_BYTES, TICK_MS } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8093);
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 60;

type Peer = PartyPeer & {
  /** The turn whose canvas this socket holds; a different turn means "send the whole canvas". */
  canvasTurn: number;
  /** Newest chat line this socket has. */
  chatSeq: number;
};

const game = new Game();
const peers = new Map<WebSocket, Peer>();

const { wss, listen } = createGameServer({
  title: 'Drawlink',
  port: PORT,
  devPort: 5176,
  bg: '#fff8e7',
  fg: '#1f2440',
  maxPayload: MAX_PAYLOAD_BYTES,
  health: partyHealth(game, MAX_PLAYERS),
});

const send: (ws: WebSocket, msg: ServerMessage) => void = sendJson;

/** A correct guess is being held for a moment (see `Game.settleGuess`): look again the moment it is due. */
function settleSoon(): void {
  const due = game.guessDueAt();
  if (due === null) return;
  setTimeout(() => {
    game.tick(Date.now());
    sync();
  }, Math.max(0, due - Date.now()) + 1);
}

function handle(ws: WebSocket, peer: Peer, msg: ClientMessage): void {
  const now = Date.now();
  if (msg.type === 'join') {
    handleJoin(game, ws, peers, peer, msg, {
      timed: true,
      onJoined: (p) => {
        p.lastTask = '';
        p.canvasTurn = -1;
        p.chatSeq = 0;
      },
    });
    return;
  }

  const id = peer.id;
  if (!id) return; // must join first
  switch (msg.type) {
    case 'settings':
      game.configure(id, msg.rounds, msg.hints);
      break;
    case 'ink':
      game.inkAdd(id, msg.i, msg.c, msg.w, msg.p, msg.f);
      break;
    case 'undo':
      game.inkUndo(id);
      break;
    case 'clear':
      game.inkClear(id);
      break;
    case 'pass':
      game.pass(id, now);
      break;
    case 'chat':
      // each seat's round trip first: a guess is judged by when it was sent
      notePings(peers, game);
      game.chat(id, msg.text, msg.to, now);
      settleSoon();
      break;
    case 'boot':
      game.boot(id, msg.playerId, now);
      break;
    default:
      handleLobby(game, peer, msg, { timed: true });
  }
}

/** Push whatever changed to every joined socket: task, state, canvas, chat. */
const sync = makeSync(game, peers, {
  prepare: () => ({
    kicked: game.takeKicked(),
    ink: game.takeInk().filter((e) => e.turn === game.turnNo).map((e) => JSON.stringify(e)),
    resync: game.takeResync(),
    drawing: game.phase === 'draw',
    canvas: '',
  }),
  beforePeer: (ws, peer, ctx) => {
    if (peer.id && ctx.kicked.includes(peer.id)) {
      peer.id = null;
      send(ws, { type: 'booted' });
      return false;
    }
  },
  afterPeer: (ws, peer, ctx) => {
    // the drawer made the ink, so they are only ever sent whole canvases
    const isDrawer = ctx.drawing && peer.id === game.drawerId;
    if (peer.canvasTurn !== game.turnNo || (ctx.resync && isDrawer)) {
      peer.canvasTurn = game.turnNo;
      ctx.canvas ||= JSON.stringify({ type: 'canvas', turn: game.turnNo, strokes: game.strokes } satisfies ServerMessage);
      ws.send(ctx.canvas);
    } else if (!isDrawer) {
      for (const e of ctx.ink) ws.send(e);
    }
    // the push only reaches a seated socket, so its id is here
    const lines = game.chatFor(peer.id!, peer.chatSeq);
    if (lines.length) {
      peer.chatSeq = lines[lines.length - 1].seq;
      send(ws, { type: 'chat', lines });
    }
  },
});

// The game has no clock of its own: round time-outs, hints and bots all happen here.
setInterval(() => {
  if (game.phase === 'lobby' || game.phase === 'finale') return;
  game.tick(Date.now());
  sync();
}, TICK_MS);

pump<ClientMessage, Peer>(wss, {
  peers,
  budgetPerSec: MSG_BUDGET_PER_SEC,
  isMessage: isClientMessage,
  open: () => ({ lastState: '', lastTask: '', canvasTurn: -1, chatSeq: 0 }),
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
