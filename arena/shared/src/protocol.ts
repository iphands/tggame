/** Wire protocol between server and client: one JSON message per WebSocket frame. */
import type {
  CrateState,
  FeedEntry,
  Fx,
  Phase,
  PlatformState,
  PlayerState,
  ProjectileState,
  ResultRow,
} from './types.js';
import { isCount, stampOf, type SelfCore, type Stamp } from '@tggame/base/platformer/protocol';

export { stampOf, type Stamp };

export type ClientMessage =
  /** `token` is the seat token of an earlier welcome: a dropped player gets their fighter back with it. */
  | { type: 'join'; name?: string; token?: string; /** A screen that only watches (a TV): it gets no fighter and is sent what everybody is. */ watch?: boolean }
  /**
   * Held buttons. With `seq` and `tick` the server does it on that very tick (the client has
   * already done it there in its prediction); without them it is done as it arrives.
   */
  | { type: 'input'; left: boolean; right: boolean; jump: boolean; seq?: number; tick?: number }
  | { type: 'shoot'; seq?: number; tick?: number }
  /** Fire button let go: throws a bomb that is still winding up. */
  | { type: 'release'; seq?: number; tick?: number }
  | { type: 'drop'; seq?: number; tick?: number }
  | { type: 'restart' }
  | { type: 'leave' }
  | { type: 'rename'; name: string }
  | { type: 'addBot' }
  | { type: 'removeBot' }
  | { type: 'pickLevel'; dir: 1 | -1 };

/** Everything the server broadcasts each snapshot (30 Hz). */
export type SnapshotBody = {
  tick: number;
  simTimeMs: number;
  phase: Phase;
  /** ms left in the current phase: the countdown while 'starting', the results screen while 'ended'. */
  countdownMs: number | null;
  /** Lobby: ms until the round auto-starts (null = not armed). */
  autoStartMs: number | null;
  timeLeftMs: number | null;
  winnerId: string | null;
  /** Arena being played (index into LEVELS). */
  level: number;
  /** Arena for the next round. */
  nextLevel: number;
  players: PlayerState[];
  /** Empty in the lobby. */
  platforms: PlatformState[];
  projectiles: ProjectileState[];
  crates: CrateState[];
  /** One-shot effects since the previous snapshot. */
  fx: Fx[];
  /** Recent KOs, newest first. */
  feed: FeedEntry[];
  /** Final standings while phase === 'ended'. */
  results: ResultRow[] | null;
};

/** The part of your own fighter nobody else is sent (see `SelfCore`). */
export type SelfState = SelfCore;

export type SnapshotMessage = { type: 'snapshot'; selfId: string; you: SelfState | null } & SnapshotBody;

export type ServerMessage =
  /** `selfId` and `token` are empty for a screen that only watches. */
  | { type: 'welcome'; selfId: string; token: string; capacity: number; serverTimeMs: number }
  /** Somebody changed their name. Sent once, so nothing has to watch for it in every snapshot. */
  | { type: 'renamed'; id: string; name: string }
  | { type: 'full'; capacity: number }
  | SnapshotMessage;

const NO_ARGS = new Set(['shoot', 'release', 'drop', 'restart', 'leave', 'addBot', 'removeBot']);

export function isClientMessage(v: unknown): v is ClientMessage {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  if (!isCount(m.seq) || !isCount(m.tick)) return false;
  switch (m.type) {
    case 'join':
      return (m.name === undefined || typeof m.name === 'string') && (m.token === undefined || (typeof m.token === 'string' && m.token.length <= 64)) && (m.watch === undefined || typeof m.watch === 'boolean');
    case 'input':
      return typeof m.left === 'boolean' && typeof m.right === 'boolean' && typeof m.jump === 'boolean';
    case 'pickLevel':
      return m.dir === 1 || m.dir === -1;
    case 'rename':
      return typeof m.name === 'string' && m.name.length <= 64;
    default:
      return typeof m.type === 'string' && NO_ARGS.has(m.type);
  }
}
