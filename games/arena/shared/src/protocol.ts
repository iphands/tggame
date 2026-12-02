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
import { isCoreClientMessage, isCount, stampOf, type CoreClientMessage, type CoreServerMessage, type SelfCore, type Stamp } from '@tggame/base/platformer/protocol';

export { stampOf, type Stamp };

/** Fire button let go: throws a bomb that is still winding up. */
export type ReleaseMessage = { type: 'release'; seq?: number; tick?: number };

export type ClientMessage = CoreClientMessage | ReleaseMessage;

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
  | CoreServerMessage
  | SnapshotMessage;

export function isClientMessage(v: unknown): v is ClientMessage {
  if (isCoreClientMessage(v)) return true;
  const m = v as Record<string, unknown> | null;
  return !!m && typeof m === 'object' && m.type === 'release' && isCount(m.seq) && isCount(m.tick);
}
