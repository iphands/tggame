/** A platformer's whole server besides its game: sockets, joining, commands, snapshots, the loop. */
import { WebSocket } from 'ws';
import { SNAP_EVERY_TICKS } from '../../shared/loop.js';
import { createGameServer } from '../../server/http.js';
import { fixedLoop } from '../../server/loop.js';
import { pump, reclaimSeat, send, type Peer } from '../../server/peers.js';
import { stampOf, type CoreClientMessage, type CoreServerMessage, type Stamp } from '../protocol.js';
import type { Input } from '../sim.js';

/** A socket with this much still unsent is skipped until it catches up (a snapshot is a few kB). */
const BACKED_UP_BYTES = 48 * 1024;
/** Max messages a socket may send per second before extras are dropped. */
const MSG_BUDGET_PER_SEC = 240;

/** What the server asks of a game (a `Table` with its snapshots). */
export type ServedGame = {
  phase: string;
  players: { size: number };
  tick: number;
  botCount(): number;
  join(name?: string, token?: string): { id: string; token: string } | null;
  leave(id: string): void;
  disconnect(id: string): void;
  rename(id: string, name?: string): string | null;
  setInput(id: string, input: Input, stamp?: Stamp): void;
  shoot(id: string, stamp?: Stamp): void;
  drop(id: string, stamp?: Stamp): void;
  restart(by: string): void;
  addBot(): unknown;
  removeBot(): unknown;
  pickLevel(dir: 1 | -1): void;
  step(dtMs: number): void;
  snapshot(): object;
  selfState(id: string | null): object | null;
};

export type ServeOptions<X extends { type: string }> = {
  game: ServedGame;
  title: string;
  port: number;
  devPort: number;
  /** Most bodies in a round: told to every client, and to the landing page. */
  capacity: number;
  /** The game's check of a parsed message: the core ones and its own. */
  isMessage: (msg: unknown) => msg is CoreClientMessage | X;
  /** Called after a socket has been welcomed (as a player or to watch): what else it should be told. */
  welcomed?: (ws: WebSocket) => void;
  /** A message of the game's own, from a socket that has joined. */
  other?: (id: string, msg: X) => void;
};

/** What the dispatch asks of a game and its sockets. */
export type PlatformerDeps<X extends { type: string }> = {
  game: ServedGame;
  peers: Map<WebSocket, Peer>;
  /** Most bodies in a round: what a welcome reports. */
  capacity: number;
  /** Tells every connected socket: the rename broadcast is for. */
  toAll: (msg: object) => void;
  /** Called after a socket has been welcomed (as a player or to watch): what else it should be told. */
  welcomed?: (ws: WebSocket) => void;
  /** A message of the game's own, from a socket that has joined. */
  other?: (id: string, msg: X) => void;
};

/**
 * The dispatch `pump` runs: a `join` seats a body — or, for a screen that only watches, seats
 * nothing — and everything after it is a command of the socket's own body. A socket that has not
 * joined does nothing and is told nothing.
 */
export function platformerMessage<X extends { type: string }>(deps: PlatformerDeps<X>) {
  const { game, peers, capacity, toAll, welcomed, other } = deps;
  return (ws: WebSocket, peer: Peer, msg: CoreClientMessage | X): void => {
    const m = msg as CoreClientMessage;
    if (m.type === 'join') {
      if (m.watch) {
        // a screen that only watches is not a player: no body, no seat, and every socket is sent
        // the snapshots anyway
        if (peer.id) game.leave(peer.id);
        peer.id = null;
        send(ws, { type: 'welcome', selfId: '', token: '', capacity, serverTimeMs: Date.now() });
        welcomed?.(ws);
        return;
      }
      const joined = game.join(m.name, m.token);
      if (peer.id && peer.id !== joined?.id) game.leave(peer.id); // one identity per socket
      if (!joined) {
        peer.id = null;
        send(ws, { type: 'full', capacity });
        return;
      }
      reclaimSeat(peers, peer, joined.id);
      peer.id = joined.id;
      send(ws, { type: 'welcome', selfId: joined.id, token: joined.token, capacity, serverTimeMs: Date.now() });
      welcomed?.(ws);
      return;
    }

    const id = peer.id;
    if (!id) return; // must join first
    switch (m.type) {
      case 'input':
        game.setInput(id, m, stampOf(m));
        break;
      case 'shoot':
        game.shoot(id, stampOf(m));
        break;
      case 'drop':
        game.drop(id, stampOf(m));
        break;
      case 'restart':
        game.restart(id); // the game decides who may start (a host-starts table: only the host)
        break;
      case 'addBot':
        game.addBot();
        break;
      case 'removeBot':
        game.removeBot();
        break;
      case 'pickLevel':
        game.pickLevel(m.dir);
        break;
      case 'rename': {
        const name = game.rename(id, m.name);
        if (name !== null) toAll({ type: 'renamed', id, name } satisfies CoreServerMessage);
        break;
      }
      case 'leave':
        game.leave(id);
        peer.id = null;
        break;
      default:
        other?.(id, msg as X);
    }
  };
}

/** The dispatch `pump` runs on a close: a seated socket's body is disconnected. */
export function platformerClosed(deps: { game: ServedGame }) {
  return (peer: Peer): void => {
    if (peer.id) deps.game.disconnect(peer.id);
  };
}

/**
 * One socket's snapshot line: the shared payload with that socket's own state spliced in (its id,
 * its own body's hidden state) instead of re-serializing it all. `body` is the serialized
 * `game.snapshot()`.
 */
export function snapshotFor(game: ServedGame, peerId: string | null, body: string): string {
  const you = JSON.stringify(game.selfState(peerId));
  return `{"type":"snapshot","selfId":${JSON.stringify(peerId ?? '')},"you":${you},${body.slice(1)}`;
}

/** Sends the snapshot to every socket that can take it: open, and not so backed up it would read it late. */
export function broadcastSnapshots(game: ServedGame, peers: Map<WebSocket, Peer>): void {
  const body = JSON.stringify(game.snapshot());
  for (const [ws, peer] of peers) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    // a line that has not taken the last ones yet gets none it would only read late: the next
    // snapshot it can take says everything this one does, and newer
    if (ws.bufferedAmount > BACKED_UP_BYTES) continue;
    ws.send(snapshotFor(game, peer.id, body));
  }
}

/** Starts listening and runs the game. Returns `toAll`, for what the game has to tell every socket. */
export function servePlatformer<X extends { type: string } = never>(opts: ServeOptions<X>): { toAll: (msg: object) => void } {
  const { game, capacity } = opts;
  const peers = new Map<WebSocket, Peer>();

  const { wss, listen } = createGameServer({
    title: opts.title,
    port: opts.port,
    devPort: opts.devPort,
    bg: '#0b0e1a',
    fg: '#e8edf5',
    maxPayload: 4096,
    health: () => ({ phase: game.phase, players: game.players.size, bots: game.botCount(), capacity }),
  });

  const toAll = (msg: object): void => {
    const text = JSON.stringify(msg);
    for (const ws of peers.keys()) if (ws.readyState === WebSocket.OPEN) ws.send(text);
  };

  pump<CoreClientMessage | X, Peer>(wss, {
    peers,
    budgetPerSec: MSG_BUDGET_PER_SEC,
    isMessage: opts.isMessage,
    open: () => ({}),
    message: platformerMessage<X>({ game, peers, capacity, toAll, welcomed: opts.welcomed, other: opts.other }),
    closed: platformerClosed({ game }),
  });

  listen();

  let lastSnapTick = 0;
  fixedLoop(
    (dtMs) => game.step(dtMs),
    () => {
      if (game.tick - lastSnapTick >= SNAP_EVERY_TICKS) {
        lastSnapTick = game.tick;
        broadcastSnapshots(game, peers);
      }
    },
  );

  return { toAll };
}
