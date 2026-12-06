/** The glue every party game's server shares: joining, the lobby, the state push, health, pings. */
import { WebSocket } from 'ws';
import { pingOf } from '../server/http.js';
import { abandonWatch, reclaimSeat, send, sendEnvelope, type Peer as BasePeer } from '../server/peers.js';
import type { LobbyMessage } from './protocol.js';

/** What every party socket keeps besides the two fields `pump` gives; a game adds its own. */
export type PartyPeer = BasePeer & {
  /** Last state sent, so unchanged state is not resent. */
  lastState: string;
  /** Last task sent (a turn-based game has one), so an unchanged one is not resent. */
  lastTask?: string;
};

/** What a game's `join` answers: the seat, a word for why not (`full`, `booted`), or nothing. */
export type JoinResult = { id: string; token: string } | string | null;

/**
 * What joining and the lobby ask of a game. The timed games' methods take a `now`; the untimed
 * ones do not. Both fit: the glue passes `now` only when asked for it, and a method that takes
 * fewer arguments simply ignores the rest. Declared as methods so TypeScript checks the
 * parameters loosely, the way the seven games' own signatures differ.
 */
export type PartyGame = {
  drop(id: string, now?: number): void;
  join(...args: unknown[]): JoinResult;
  /** Absent on a game whose "leave" is a drop (tele): it passes `leaveIsDrop` instead. */
  leave?(id: string, now?: number): void;
  rename(id: string, rawName: unknown): unknown;
  watch(id: string, on: boolean): void;
  addBot(by: string): void;
  removeBot(by: string): void;
  start(by: string, now?: number): void;
  again(by: string): void;
  abort(by: string): void;
};

/**
 * One socket's `join`: the identity it held is dropped, the seat is reclaimed from any other
 * socket holding it, and the welcome (or the reason it is full) is sent. `timed` games pass the
 * server's `now` to the join and carry it in the welcome; `onJoined` resets what the game's peer
 * keeps beyond `lastState` (a course or round sequence, a task channel).
 */
export function handleJoin<P extends PartyPeer>(
  game: PartyGame,
  ws: WebSocket,
  peers: Map<WebSocket, P>,
  peer: P,
  msg: { name?: string; token?: string; watch?: boolean },
  opts: { timed?: boolean; onJoined?: (peer: P) => void } = {},
): void {
  const now = opts.timed ? Date.now() : undefined;
  if (peer.id) game.drop(peer.id, now); // one identity per socket
  peer.id = null;
  const joined = opts.timed
    ? game.join(msg.name, msg.token, now, msg.watch)
    : game.join(msg.name, msg.token, msg.watch);
  if (typeof joined === 'string') {
    send(ws, { type: joined });
    return;
  }
  if (!joined) {
    send(ws, { type: 'full' });
    return;
  }
  reclaimSeat(peers, peer, joined.id);
  peer.id = joined.id;
  peer.lastState = '';
  opts.onJoined?.(peer);
  send(ws, { type: 'welcome', selfId: joined.id, token: joined.token, now });
}

/** The lobby messages a game's `handle` leaves to the glue: everything but `join`. */
export type LobbyMsg = Exclude<LobbyMessage, { type: 'join' }>;

/**
 * The lobby cases every party game shares. `handle` keeps its own switch for the game's messages
 * and leaves this the `default`. `timed` games pass the server's `now` to the join-timed methods;
 * a game without a `leave` of its own passes `leaveIsDrop` and its `drop` stands in.
 */
export function handleLobby(
  game: PartyGame,
  peer: PartyPeer,
  msg: LobbyMsg,
  opts: { timed?: boolean; leaveIsDrop?: boolean } = {},
): void {
  const id = peer.id;
  if (!id) return; // must join first
  const now = opts.timed ? Date.now() : undefined;
  switch (msg.type) {
    case 'rename':
      game.rename(id, msg.name);
      break;
    case 'watch':
      game.watch(id, msg.on);
      break;
    case 'leave':
      if (opts.leaveIsDrop) game.drop(id, now);
      else game.leave?.(id, now);
      peer.id = null;
      break;
    case 'addBot':
      game.addBot(id);
      break;
    case 'removeBot':
      game.removeBot(id);
      break;
    case 'start':
      game.start(id, now);
      break;
    case 'again':
      game.again(id);
      break;
    case 'abort':
      game.abort(id);
      break;
  }
}

/** What the state push asks of a game: its views, and the table `abandonWatch` resets. */
export type SyncGame = {
  viewFor(id: string): unknown;
  /** A turn-based game answers this too, and its sockets get a `task` channel beside `state`. */
  taskFor?(id: string): unknown;
  humansConnected(): number;
  players: { size: number };
  reset(): void;
};

export type SyncHooks<P extends PartyPeer, C> = {
  /** Once per push, before the sockets: what this pass carries (drawlink's ink, tele's pages). */
  prepare?(): C;
  /** Per socket before its state; return `false` to send it nothing (drawlink's boot). */
  beforePeer?(ws: WebSocket, peer: P, ctx: C): boolean | void;
  /** Per socket after its state (drawlink's canvas and chat). */
  afterPeer?(ws: WebSocket, peer: P, ctx: C): void;
  /** Once per push, after the sockets (tele's bot pacing). */
  after?(): void;
};

/**
 * The push every party game runs after each handled message: each joined socket is sent its
 * `task` (when the game has one) and its `state`, each only when the JSON changed. The hooks
 * carry what only one game needs; `prepare` runs once and its return is passed to them.
 * An abandoned table (everyone closed the tab) is watched here, as everywhere else.
 */
export function makeSync<P extends PartyPeer, C = void>(
  game: SyncGame,
  peers: Map<WebSocket, P>,
  hooks: SyncHooks<P, C> = {},
): () => void {
  const { prepare, beforePeer, afterPeer, after } = hooks;
  const watchAbandoned = abandonWatch(game);
  // bound to the game: its `taskFor` is a method and reads `this`
  const taskFor = game.taskFor?.bind(game);
  return () => {
    const ctx = prepare?.() as C;
    for (const [ws, peer] of peers) {
      if (!peer.id || ws.readyState !== WebSocket.OPEN) continue;
      if (beforePeer?.(ws, peer, ctx) === false) continue;
      if (taskFor) {
        const task = JSON.stringify(taskFor(peer.id));
        if (task !== peer.lastTask) {
          peer.lastTask = task;
          sendEnvelope(ws, 'task', task);
        }
      }
      const state = JSON.stringify(game.viewFor(peer.id));
      if (state !== peer.lastState) {
        peer.lastState = state;
        sendEnvelope(ws, 'state', state);
      }
      afterPeer?.(ws, peer, ctx);
    }
    after?.();
    watchAbandoned();
  };
}

/** What `/health` reports for a party game; the landing page reads these four. */
export function partyHealth(
  game: { phase: string; players: { size: number }; botCount(): number },
  capacity: number,
): () => Record<string, unknown> {
  return () => ({ phase: game.phase, players: game.players.size, bots: game.botCount(), capacity });
}

/**
 * Tell the game each seat's round trip, so a judgement (a grab, a guess) rests on when the hand
 * moved, not on when word of it arrived. The games that judge one snapshot at a time note their
 * pings inside their own broadcast loop instead.
 */
export function notePings<P extends { id: string | null }>(
  peers: Map<WebSocket, P>,
  game: { notePing(id: string, rttMs: number): void },
): void {
  for (const [ws, peer] of peers) if (peer.id) game.notePing(peer.id, pingOf(ws));
}
