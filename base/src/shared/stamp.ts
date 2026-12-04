/** How a command says when it is for: shared by every game whose players steer a body. */

/** When a stamped command is for: its number, and the server tick it should be done on. */
export type Stamp = { seq: number; tick: number };

/** The stamp on a command, if it carries a whole one. */
export function stampOf(m: { seq?: number; tick?: number }): Stamp | undefined {
  return typeof m.seq === 'number' && typeof m.tick === 'number' ? { seq: m.seq, tick: m.tick } : undefined;
}

/** Absent, or a whole number that fits: what a `seq` or a `tick` may be. */
export const isCount = (n: unknown): boolean => n === undefined || (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 2 ** 31);
