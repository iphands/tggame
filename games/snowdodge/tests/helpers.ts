import { seeded } from '@tggame/base/testing/seeded';
import { join, run, runUntil, seat } from '@tggame/base/testing/party';
import { Game } from '../server/src/game';
import { World, type Body } from '../server/src/world';
import { COUNTDOWN_MS, TICK_MS } from '../shared/src/constants';
import type { Standing } from '../shared/src/types';

export { join, run, runUntil, seeded };

/** A lobby with `n` humans named P1..Pn; returns their ids in seat order. */
export function table(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  const g = new Game(seeded(seed));
  return seat(g, n);
}

/** A match of `n` humans with the first round's countdown over. */
export function started(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  const t = table(n, seed);
  t.g.start(t.ids[0]);
  run(t.g, COUNTDOWN_MS + TICK_MS);
  return t;
}

/** A hand-laid court: `a…` on team 0, `b…` on team 1, every body at rest where `startSpots` puts it. */
export function court(team0 = ['a'], team1 = ['b']): { w: World; stats: Map<string, Standing>; tick: { n: number } } {
  const all = [...team0.map((id) => ({ id, team: 0 as const })), ...team1.map((id) => ({ id, team: 1 as const }))];
  const stats = new Map(all.map(({ id, team }) => [id, { id, team, throws: 0, hits: 0, catches: 0, outs: 0, frees: 0 }]));
  let ball = 0;
  return { w: new World(all, stats, () => ++ball), stats, tick: { n: 0 } };
}

/** Put a body somewhere, at rest. */
export function place(w: World, id: string, x: number, y: number): Body {
  const b = w.body(id)!;
  b.x = x;
  b.y = y;
  b.vx = b.vy = 0;
  return b;
}

/** Run a world for `ms` of play, counting ticks in `tick`. */
export function steps(w: World, tick: { n: number }, ms: number, live = true): void {
  for (let t = 0; t < ms - 1e-6; t += TICK_MS) w.step(++tick.n, live);
}
