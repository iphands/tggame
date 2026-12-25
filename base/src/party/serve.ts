/** A party game's whole server besides its game: the HTTP and socket side, the dispatch, the loops. */
import { WebSocket } from 'ws';
import { createGameServer } from '../server/http.js';
import { fixedLoop } from '../server/loop.js';
import { SNAP_EVERY_TICKS } from '../shared/loop.js';
import { pump, type Peer as BasePeer } from '../server/peers.js';
import { PeopleLog, toStdout, type GameLog, type Person } from '../server/stats.js';
import type { LobbyMessage } from './protocol.js';
import { handleJoin, handleLobby, partyHealth, type LobbyMsg, type PartyGame, type PartyPeer } from './server.js';

/**
 * What serving a party game asks of it: the join and lobby side (`PartyGame`) plus what `/health`
 * reads. The game's views and tables are asked of it by the `sync` the game builds itself.
 */
export type ServedGame = PartyGame & {
  phase: string;
  players: { size: number; values(): Iterable<Person> };
  botCount(): number;
  log: GameLog;
};

/** The lobby's nine types, so the dispatch can tell them from the game's own at runtime. */
const LOBBY_TYPES = new Set<LobbyMessage['type']>(['join', 'watch', 'leave', 'rename', 'addBot', 'removeBot', 'start', 'again', 'abort']);

function isLobby(msg: { type: string }): msg is LobbyMessage {
  return LOBBY_TYPES.has(msg.type as LobbyMessage['type']);
}

/** What the dispatch asks of a game and its sockets. */
export type PartyDeps<Msg extends { type: string }, P extends PartyPeer> = {
  game: ServedGame;
  peers: Map<WebSocket, P>;
  /** The push the game built with `makeSync`: runs after every handled message and every close. */
  sync: () => void;
  /** Timed games pass the server's `now` to the join, the lobby and the drop, and carry it in the welcome. */
  timed?: boolean;
  /** A game without a `leave` of its own (tele): its `drop` stands in. */
  leaveIsDrop?: boolean;
  /** Resets what the game's peer carries beyond the shared fields, when a socket (re)joins. */
  onJoined?: (peer: P) => void;
  /** The game's own messages, from a seated socket. */
  own: (id: string, msg: Exclude<Msg, LobbyMessage>) => void;
  /** True when a message changes nothing the state carries: the push is skipped after it. */
  busy?: (msg: Msg) => boolean;
};

/**
 * The dispatch `pump` runs: `join` and the lobby are base's, everything else is the game's own,
 * and the push follows unless the message was one the game says changes nothing. A message from a
 * socket that has not joined does nothing but the push.
 */
export function partyMessage<Msg extends { type: string }, P extends PartyPeer>(deps: PartyDeps<Msg, P>) {
  const { game, peers, sync, timed, leaveIsDrop, onJoined, own, busy } = deps;
  return (ws: WebSocket, peer: P, msg: Msg): void => {
    if (isLobby(msg)) {
      if (msg.type === 'join') handleJoin(game, ws, peers, peer, msg, { timed, onJoined });
      else handleLobby(game, peer, msg as LobbyMsg, { timed, leaveIsDrop });
    } else {
      const id = peer.id;
      if (id) own(id, msg as Exclude<Msg, LobbyMessage>);
    }
    if (!busy || !busy(msg)) sync();
  };
}

/** The dispatch `pump` runs on a close: the seat is dropped (with the time, for a timed game), then the push. */
export function partyClosed<Msg extends { type: string }, P extends PartyPeer>(deps: PartyDeps<Msg, P>) {
  const { game, sync, timed } = deps;
  return (peer: P): void => {
    if (peer.id) game.drop(peer.id, timed ? Date.now() : undefined);
    sync();
  };
}

/** What `serveParty` asks of the page around the game. */
export type ServePartyDeps<Msg extends { type: string }, P extends PartyPeer> = PartyDeps<Msg, P> & {
  /** The landing page's words, the ports and the socket's size limit. */
  server: { title: string; port: number; devPort: number; bg: string; fg: string; maxPayload: number };
  /** How many players the game seats: what `/health` reports as its capacity. */
  capacity: number;
  /** Max messages a socket may send per second before extras are dropped. */
  budgetPerSec: number;
  /** How much unused budget a socket may save up for a stall letting go (see `PumpOptions.burst`). */
  burst?: number;
  /** The game's own check of a parsed message. */
  isMessage: (msg: unknown) => msg is Msg;
  /** A new socket's peer, less the two fields every peer has. */
  open: () => Omit<P, keyof BasePeer>;
};

/**
 * Serves a party game: the HTTP side and `/health`, the sockets with their budget and parse, the
 * join/lobby dispatch above, and the listen. What the game sends on a timer or a tick — a loop, a
 * snapshot, a bot's turn — stays in the game's own file; `realtimeLoop` is the shared shape of one.
 */
export function serveParty<Msg extends { type: string }, P extends PartyPeer>(deps: ServePartyDeps<Msg, P>): void {
  const { server, capacity, game, peers, budgetPerSec, burst, isMessage, open } = deps;
  const { wss, listen } = createGameServer({
    title: server.title,
    port: server.port,
    devPort: server.devPort,
    bg: server.bg,
    fg: server.fg,
    maxPayload: server.maxPayload,
    health: partyHealth(game, capacity),
  });

  game.log.sink = toStdout;
  const people = new PeopleLog(() => game.players.values(), () => game.phase);
  people.watch();
  const onMessage = partyMessage(deps);
  const onClosed = partyClosed(deps);

  pump<Msg, P>(wss, {
    peers,
    budgetPerSec,
    burst,
    isMessage,
    open,
    message: (ws, peer, msg) => {
      onMessage(ws, peer, msg);
      if (isLobby(msg)) people.check(); // the game's own messages, the frequent ones, move nobody
    },
    closed: (peer) => {
      onClosed(peer);
      people.check();
    },
  });

  listen();
}

/**
 * The realtime games' loop: step the game, push the state when the marker moved on its own (a
 * phase, a rev, a score), and send one snapshot on the shared cadence while a round is live.
 */
export function realtimeLoop(
  game: { live: boolean; tick: number },
  step: (dtMs: number) => void,
  marker: () => string | number,
  sync: () => void,
  broadcast: () => void,
): void {
  let lastSnapTick = 0;
  let last = marker();
  fixedLoop(
    (dtMs) => step(dtMs),
    () => {
      const now = marker();
      if (now !== last) {
        last = now;
        sync();
      }
      if (game.live && game.tick - lastSnapTick >= SNAP_EVERY_TICKS) {
        lastSnapTick = game.tick;
        broadcast();
      }
    },
  );
}
