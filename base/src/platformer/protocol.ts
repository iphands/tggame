/** The parts of the platformers' wire protocol that are the same in both. */
import type { MoveState } from './sim.js';

/** When a stamped command is for: its number, and the server tick it should be done on. */
export type Stamp = { seq: number; tick: number };

/** The stamp on a command, if it carries a whole one. */
export function stampOf(m: { seq?: number; tick?: number }): Stamp | undefined {
  return typeof m.seq === 'number' && typeof m.tick === 'number' ? { seq: m.seq, tick: m.tick } : undefined;
}

/** Absent, or a whole number that fits: what a `seq` or a `tick` may be. */
export const isCount = (n: unknown): boolean => n === undefined || (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 2 ** 31);

/**
 * The part of your own body nobody else is sent: everything the movement step reads, unrounded,
 * so the client can carry it forward from this snapshot through the commands it has sent since.
 * A game adds what its own step reads besides.
 */
export type SelfCore = MoveState & {
  /** Number of the last stamped command done (0 = none yet). */
  ack: number;
  /**
   * Ticks to spare when the stamped commands since the last snapshot arrived (the least of them;
   * negative = late, done at once). null if none arrived. The client leads by more or less on it.
   */
  slack: number | null;
  /** The sim clock, exactly. */
  t: number;
};

/** What a client says in either platformer. A game may add messages of its own. */
export type CoreClientMessage =
  /**
   * `token` is the seat token of an earlier welcome: a dropped player gets their body back with it.
   * `watch`: a screen that only watches (a TV). It gets no body and is sent what everybody is.
   */
  | { type: 'join'; name?: string; token?: string; watch?: boolean }
  /**
   * Held buttons. With `seq` and `tick` the server does it on that very tick (the client has
   * already done it there in its prediction); without them it is done as it arrives.
   */
  | { type: 'input'; left: boolean; right: boolean; jump: boolean; seq?: number; tick?: number }
  | { type: 'shoot'; seq?: number; tick?: number }
  | { type: 'drop'; seq?: number; tick?: number }
  | { type: 'restart' }
  | { type: 'leave' }
  | { type: 'rename'; name: string }
  | { type: 'addBot' }
  | { type: 'removeBot' }
  | { type: 'pickLevel'; dir: 1 | -1 };

/** What the server says in either platformer, besides its snapshots. */
export type CoreServerMessage =
  /** `selfId` and `token` are empty for a screen that only watches. */
  | { type: 'welcome'; selfId: string; token: string; capacity: number; serverTimeMs: number }
  /** Somebody changed their name. Sent once, so nothing has to watch for it in every snapshot. */
  | { type: 'renamed'; id: string; name: string }
  | { type: 'full'; capacity: number };

const CORE_NO_ARGS = new Set(['shoot', 'drop', 'restart', 'leave', 'addBot', 'removeBot']);

export function isCoreClientMessage(v: unknown): v is CoreClientMessage {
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
      return typeof m.type === 'string' && CORE_NO_ARGS.has(m.type);
  }
}
