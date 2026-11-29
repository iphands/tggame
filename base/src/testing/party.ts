/** Helpers for the tests of the party games whose simulation runs in fixed ticks. */
import { TICK_MS } from '../shared/loop.js';

export type Joined = { id: string; token: string; resumed: boolean };

type Joinable = { join(name: unknown, token: string | undefined, watch?: boolean): Joined | string };
type Stepped = { step(dtMs: number): void };

/** Join, or fail the test when the game says no. */
export function join(g: Joinable, name: string, token?: string): Joined {
  const j = g.join(name, token);
  if (typeof j === 'string') throw new Error(`join refused: ${j}`);
  return j;
}

/** Seat `n` humans named P1..Pn in the lobby of `g`; returns their ids and tokens in seat order. */
export function seat<G extends Joinable>(g: G, n: number): { g: G; ids: string[]; tokens: string[] } {
  const ids: string[] = [];
  const tokens: string[] = [];
  for (let i = 1; i <= n; i++) {
    const j = join(g, `P${i}`);
    ids.push(j.id);
    tokens.push(j.token);
  }
  return { g, ids, tokens };
}

/** Run the game for `ms` of simulated time, one tick at a time. */
export function run(g: Stepped, ms: number): void {
  for (let t = 0; t < ms; t += TICK_MS) g.step(TICK_MS);
}

/** Run until `done` says so; fails after `capMs`. Returns the simulated time it took. */
export function runUntil(g: Stepped, done: () => boolean, capMs: number): number {
  let t = 0;
  for (; !done(); t += TICK_MS) {
    if (t > capMs) throw new Error(`still not done after ${capMs} ms`);
    g.step(TICK_MS);
  }
  return t;
}
