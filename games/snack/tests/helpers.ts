import { seeded } from '@tggame/base/testing/seeded';
import { join, run, runUntil, seat } from '@tggame/base/testing/party';
import { Game } from '../server/src/game';
import { World, type Crew } from '../server/src/world';
import { COUNTDOWN_MS, TICK_MS, type Level } from '../shared/src/constants';
import { houseOf, type House } from '../shared/src/houses';
import type { Standing } from '../shared/src/types';

export { join, run, runUntil, seeded };

/** A lobby with `n` humans named P1..Pn; returns their ids in seat order. */
export function table(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  return seat(new Game(seeded(seed)), n);
}

/** A match of `n` humans with the first night's countdown over. */
export function started(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  const t = table(n, seed);
  t.g.start(t.ids[0]);
  run(t.g, COUNTDOWN_MS + TICK_MS);
  return t;
}

/** A house by itself, with these mice in it and nobody steering them. */
export function night(house: House | number = 1, mice = ['a', 'b', 'c'], level: Level = 'med', seed = 5): { w: World; stats: Map<string, Standing>; tick: { n: number } } {
  const stats = new Map(mice.map((id) => [id, { id, jobs: 0, cheese: 0, spotted: 0, squeaks: 0, bonks: 0, rescues: 0 }]));
  return { w: new World(typeof house === 'number' ? houseOf(house, false) : house, mice, stats, seeded(seed), level), stats, tick: { n: 0 } };
}

/** Put a mouse somewhere, at rest, with empty hands. */
export function put(w: World, id: string, x: number, y: number): Crew {
  const m = w.mice.get(id)!;
  Object.assign(m, { x, y, ix: 0, iy: 0, hold: -1, stun: 0, cage: 0 });
  return m;
}
/** Fill every outline from the pile, as a crew would have. */
export function furnish(w: World, except: string[] = []): void {
  w.house.slots.forEach((s, i) => {
    if (except.includes(s.id)) return;
    for (let n = w.items.filter((it) => it.slot === i).length; n < s.n; n++) Object.assign(w.items.find((it) => it.kind === s.takes && it.slot < 0)!, { slot: i, x: s.x, y: s.y });
  });
}

/** Run a world for `ms`, counting ticks in `tick`. */
export function steps(w: World, tick: { n: number }, ms: number, live = true): void {
  for (let t = 0; t < ms - 1e-6; t += TICK_MS) w.step(++tick.n, live);
}
/** Run until it is so; false if it never was. */
export function until(w: World, tick: { n: number }, done: () => boolean, capMs = 60_000): boolean {
  for (let t = 0; t < capMs; t += TICK_MS) {
    if (done()) return true;
    w.step(++tick.n, true);
  }
  return done();
}
