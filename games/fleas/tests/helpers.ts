import { seeded } from '@tggame/base/testing/seeded';
import { join, run, runUntil, seat } from '@tggame/base/testing/party';
import { Game } from '../server/src/game';
import { World, type Bug } from '../server/src/world';
import { COUNTDOWN_MS, TICK_MS, type Kind } from '../shared/src/constants';
import type { Standing } from '../shared/src/types';

export { join, run, runUntil, seeded };

/** A lobby with `n` humans named P1..Pn; returns their ids in seat order. */
export function table(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  return seat(new Game(seeded(seed)), n);
}

/** A match of `n` humans with the first round's countdown over. */
export function started(n: number, seed = 1): { g: Game; ids: string[]; tokens: string[] } {
  const t = table(n, seed);
  t.g.start(t.ids[0]);
  run(t.g, COUNTDOWN_MS + TICK_MS);
  return t;
}

/** A hand-laid yard: `cat` and `dog` steer the animals, and these are the fleas. */
export function yard(fleas = ['f'], seed = 5): { w: World; stats: Map<string, Standing>; tick: { n: number } } {
  const stats = new Map(['cat', 'dog', ...fleas].map((id) => [id, { id, sips: 0, knocked: 0, jumps: 0, cat: 0, dog: 0, picked: 0 }]));
  return { w: new World(['cat', 'dog'], fleas, stats, seeded(seed)), stats, tick: { n: 0 } };
}

/** Put a flea somewhere, at rest. */
export function put(w: World, id: string, on: number, u: number, v: number): Bug {
  const b = w.bug(id)!;
  Object.assign(b, { on, u, v, ix: 0, iy: 0, f: on, sip: false, air: null, wait: 0 });
  return b;
}
/** Put an animal somewhere, at rest. */
export function stand(w: World, kind: Kind, x: number, y: number, a: number): void {
  Object.assign(w.pets[kind], { x, y, a, vx: 0, vy: 0, ix: 0, iy: 0 });
}

/** Run a world for `ms`, counting ticks in `tick`. */
export function steps(w: World, tick: { n: number }, ms: number, live = true): void {
  for (let t = 0; t < ms - 1e-6; t += TICK_MS) w.step(++tick.n, live);
}
