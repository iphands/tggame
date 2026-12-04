/**
 * The server's side of stamped commands: each player's line of commands waiting for the tick they
 * name, the last one done, and how much time they had to spare. The client's side is
 * `client/stamps.ts`. A game keeps one line per human, puts what arrives in it with `enqueue`,
 * does what is due at the top of every tick (setting `ack` as it goes), and says `told()` in
 * every snapshot.
 */
import type { Stamp } from '../shared/stamp.js';

/** A stamped command may ask for a tick at most this far ahead (a third of a second). */
export const MAX_LEAD_TICKS = 20;
/** Stamped commands waiting for their tick, per player; beyond this the line is flooding. */
export const MAX_QUEUED = 32;

export type Queued<A> = Stamp & { act: A };
/** What the server keeps about a human's stamped commands. */
export type Line<A> = { queue: Queued<A>[]; ack: number; slack: number | null };

export const newLine = <A>(): Line<A> => ({ queue: [], ack: 0, slack: null });

/** Put a stamped command in a line, for the tick it names. `tick` is the last tick the game has run. */
export function enqueue<A>(line: Line<A>, tick: number, stamp: Stamp, act: A): void {
  const next = tick + 1;
  const slack = stamp.tick - next;
  line.slack = line.slack === null ? slack : Math.min(line.slack, slack);
  const last = line.queue[line.queue.length - 1];
  // never before the one ahead of it, never in the past, never far in the future
  const at = Math.max(last ? last.tick : 0, Math.min(Math.max(stamp.tick, next), next + MAX_LEAD_TICKS));
  line.queue.push({ seq: stamp.seq, tick: at, act });
  if (line.queue.length > MAX_QUEUED) for (const q of line.queue) q.tick = next;
}

/** The commands of a line that are due by `tick`, oldest first, taken out of it and marked done. */
export function due<A>(line: Line<A>, tick: number): Queued<A>[] {
  let n = 0;
  while (n < line.queue.length && line.queue[n].tick <= tick) n++;
  if (!n) return NONE;
  const out = line.queue.splice(0, n);
  line.ack = out[n - 1].seq;
  return out;
}
const NONE: never[] = [];

/**
 * What a snapshot tells a player of their commands: the last one done, and the ticks the ones
 * since the last snapshot had to spare (the least; negative: late; null: none came). Forgets the
 * slack, so call it once per snapshot.
 */
export function told<A>(line: Line<A> | undefined): { ack: number; slack: number | null } {
  if (!line) return { ack: 0, slack: null };
  const slack = line.slack;
  line.slack = null;
  return { ack: line.ack, slack };
}
