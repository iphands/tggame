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
