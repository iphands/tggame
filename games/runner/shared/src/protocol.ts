/** Wire protocol between server and client: one JSON message per WebSocket frame. */
import type { CrateState, FeedEntry, Fx, Phase, PlayerState, ProjectileState, Records, ResultRow } from './types.js';
import { isCoreClientMessage, stampOf, type CoreClientMessage, type CoreServerMessage, type SelfCore, type Stamp } from '@tggame/base/platformer/protocol';

export { stampOf, type Stamp };

export type ClientMessage = CoreClientMessage;

/** Everything the server broadcasts each snapshot (30 Hz). */
export type SnapshotBody = {
  tick: number;
  simTimeMs: number;
  phase: Phase;
  /** ms left in the current phase: the countdown while 'starting', the results screen while 'ended'. */
  countdownMs: number | null;
  /** Lobby: ms until the round auto-starts (null = not armed; always null here: the host starts it). */
  autoStartMs: number | null;
  /** Who starts the round: EasyE when they are here, else the first human seated; null when no human is. */
  hostId: string | null;
  timeLeftMs: number | null;
  /** Once someone has finished: ms the rest have left to cross the line. */
  graceMs: number | null;
  winnerId: string | null;
  /** Course being played (index into LEVELS). */
  level: number;
  /** Course for the next round. */
  nextLevel: number;
  /** Bumps every time a round is (re)built, so clients rebuild the course even on a same-course restart. */
  round: number;
  /** Left edge of the screen in course px. */
  scrollX: number;
  players: PlayerState[];
  /** Crumbling platforms that aren't solid right now: [platform index, state]. Positions come from the level data. */
  crumble: [number, 'shaking' | 'gone'][];
  /** Boxes near the screen that are damaged or broken: [index into level.boxes, hp left]. */
  boxes: [number, number][];
  /** The next standing gate (index into level.gates), or null when all are down. */
  gate: { i: number; hp: number; max: number } | null;
  projectiles: ProjectileState[];
  crates: CrateState[];
  /** One-shot effects since the previous snapshot. */
  fx: Fx[];
  /** Recent KOs, newest first. */
  feed: FeedEntry[];
  /** Final standings while phase === 'ended'. */
  results: ResultRow[] | null;
};

/** The part of your own runner nobody else is sent (see `SelfCore`), plus what only runner's step reads. */
export type SelfState = SelfCore & {
  /** Max-speed multiplier this tick (damage, lead over the pack, shoes). */
  speedMul: number;
  /** The screen's left edge, exactly. */
  scrollX: number;
  /** Sim ms the round went live (the screen waits a moment before it starts to creep). */
  roundStartT: number;
};

export type SnapshotMessage = { type: 'snapshot'; selfId: string; you: SelfState | null } & SnapshotBody;

export type ServerMessage =
  | CoreServerMessage
  /** Sent after the welcome and again whenever somebody sets a new best. */
  | { type: 'records'; records: Records }
  | SnapshotMessage;

export const isClientMessage: (v: unknown) => v is ClientMessage = isCoreClientMessage;
