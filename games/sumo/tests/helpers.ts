import { seeded } from '@tggame/base/testing/seeded';
import { join, run, runUntil, seat } from '@tggame/base/testing/party';

export { join, run, runUntil };
import { Game } from '../server/src/game';
import { World } from '../server/src/world';
import { COUNTDOWN_MS, DEFAULT_KNOCKBACK, TICK_MS, type Knockback } from '../shared/src/constants';
import type { PlayerStats } from '../shared/src/types';

/** A lobby with `n` humans named P1..Pn; returns their ids in seat order. */
export function table(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  const g = new Game(seeded(seed));
  return seat(g, n);
}

/** A match of `n` humans with the first round's countdown just under way. */
export function started(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  const t = table(n, seed);
  t.g.start(t.ids[0]);
  run(t.g, COUNTDOWN_MS + TICK_MS);
  return t;
}

/** A hand-laid ring for physics tests: one body per id, at rest, aimed at itself. */
export function arena(ids = ['a', 'b'], knockback: Knockback = DEFAULT_KNOCKBACK): { w: World; stats: Map<string, PlayerStats> } {
  const stats = new Map(ids.map((id) => [id, { id, kos: 0, falls: 0, powers: 0 }]));
  return { w: new World(ids, stats, knockback), stats };
}

/** Put a body somewhere, with a velocity. Its aim goes with it unless set after. */
export function place(w: World, id: string, x: number, y: number, vx = 0, vy = 0): void {
  const b = w.body(id)!;
  b.x = x;
  b.y = y;
  b.vx = vx;
  b.vy = vy;
  b.ax = x;
  b.ay = y;
}

export function steps(w: World, ms: number, rng = seeded(9), live = true): void {
  for (let t = 0; t < ms; t += TICK_MS) w.step(rng, live);
}

export { seeded };
