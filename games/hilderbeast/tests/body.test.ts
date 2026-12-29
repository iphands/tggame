import { describe, expect, it } from 'vitest';
import { applyControls, endTick, stepFloor, stepMover, type Mover } from '../shared/src/body';
import { TICK_MS } from '../shared/src/constants';
import { MAP } from '../shared/src/maps';
import { seeded, world } from './helpers';

/** Sticks and buttons for a few seconds: runs, turns, stops, a boost held, the dash tapped. */
function script(seed: number): [x: number, y: number, boost: boolean, act: boolean][] {
  const rnd = seeded(seed);
  const out: [number, number, boolean, boolean][] = [];
  let ctl: [number, number, boolean, boolean] = [1, 0, false, false];
  for (let i = 0; i < 600; i++) {
    if (rnd() < 0.06) {
      const a = rnd() * Math.PI * 2;
      const still = rnd() < 0.15;
      ctl = [still ? 0 : Math.cos(a), still ? 0 : Math.sin(a), rnd() < 0.4, rnd() < 0.2];
    }
    out.push(ctl);
  }
  return out;
}

/** The parts of a body its own movement reads and writes, copied off. */
const mover = (b: Mover): Mover => ({
  role: b.role, x: b.x, y: b.y, fx: b.fx, fy: b.fy, ix: b.ix, iy: b.iy, boostHeld: b.boostHeld, actHeld: b.actHeld, boostTap: b.boostTap, actTap: b.actTap,
  energy: b.energy, boosting: b.boosting, boostMs: b.boostMs, boostWaitMs: b.boostWaitMs, dashMs: b.dashMs, dashWaitMs: b.dashWaitMs, convertMs: b.convertMs,
  portalMs: b.portalMs, heldMs: b.heldMs, windedMs: b.windedMs, slow: b.slow, hurtMs: b.hurtMs, creakMs: b.creakMs, flingMs: b.flingMs, flingX: b.flingX, flingY: b.flingY, out: b.out, ghost: b.ghost,
});

describe("one body's tick, as both sides run it", () => {
  for (const who of ['a', 'beast'] as const) {
    it(`alone gives exactly what the server's world gives (${who === 'a' ? 'a Cousin, through goo and spikes' : 'a Beast, bursting and dashing'})`, () => {
      for (const seed of [1, 2, 3]) {
        const w = world(['beast', 'a'], 'last', MAP);
        // far apart, so nobody is caught and nothing but the body's own tick moves it
        const far = w.body(who === 'a' ? 'beast' : 'a')!;
        far.x = MAP.w - 60;
        far.y = MAP.h - 60;
        const real = w.body(who)!;
        real.x = MAP.cousinStarts[0].x;
        real.y = MAP.cousinStarts[0].y;
        const ground = { map: MAP, pace: 1 };
        const copy = mover(real);
        const rng = seeded(9);
        let n = 0;
        for (const [x, y, boost, act] of script(seed)) {
          w.setInput(who, x, y, boost, act);
          w.step(rng);
          applyControls(copy, x, y, boost, act);
          stepMover(copy, ground);
          stepFloor(copy, ground, ++n * TICK_MS);
          // a Cousin takes pills as they go: the server's word on energy, as a snapshot would bring it
          if (copy.energy !== real.energy && who === 'a' && real.energy > copy.energy) copy.energy = real.energy;
          endTick(copy);
          expect([copy.x, copy.y, copy.energy, copy.boosting, copy.dashMs, copy.hurtMs, copy.slow], `seed ${seed}, tick ${n}`).toEqual([real.x, real.y, real.energy, real.boosting, real.dashMs, real.hurtMs, real.slow]);
        }
        expect(Math.hypot(real.x - MAP.cousinStarts[0].x, real.y - MAP.cousinStarts[0].y)).toBeGreaterThan(40);
      }
    });
  }
});
