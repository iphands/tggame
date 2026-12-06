import { describe, expect, it } from 'vitest';
import {
  ACCEL,
  DASH_IMPULSE,
  FALL_MARGIN,
  FRICTION,
  FLAG_FEATHER,
  FLAG_GREASE,
  FLAG_HEAVY,
  FLAG_OVER,
  GREASE_FRICTION,
  HEAVY_MASS,
  HEAVY_SCALE,
  MAX_SPEED,
  MIN_RING_R,
  OVER_DASH,
  RING_R,
  TICK_MS,
  ringRadius,
} from '../shared/src/constants';
import { applyDash, bodyRadius, collideBodies, dashMult, offRing, startPos, stepBody, tuning } from '../shared/src/sim';

const body = (x = 0, y = 0, vx = 0, vy = 0) => ({ x, y, vx, vy, ax: x, ay: y });

describe('steering', () => {
  it('accelerates towards the aim point and settles at a top speed', () => {
    const b = body();
    // an aim far beyond reach: the body never gets there, so it settles at terminal speed
    b.ax = 100_000;
    const dt = TICK_MS / 1000;
    for (let t = 0; t < 4000; t += TICK_MS) stepBody(b, 0, dt);
    // the discrete fixed point of (v + accel·dt)·e^(−friction·dt)
    const damp = Math.exp(-FRICTION * dt);
    expect(b.vx).toBeCloseTo((ACCEL * dt * damp) / (1 - damp), 3);
    expect(b.x).toBeGreaterThan(0);
  });

  it('decays by friction alone when the aim is on top of it', () => {
    const b = body(0, 0, 500, 0);
    stepBody(b, 0, 1);
    expect(b.vx).toBeCloseTo(500 * Math.exp(-FRICTION), 6);
  });

  it('never runs past the hard cap', () => {
    const b = body(0, 0, 5000, 0);
    b.ax = 10_000;
    stepBody(b, 0, 0.001);
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(MAX_SPEED, 6);
  });
});

describe('dash', () => {
  it('adds the impulse towards the aim point', () => {
    const b = body();
    b.ax = 100;
    expect(applyDash(b)).toBe(true);
    expect(b.vx).toBeCloseTo(DASH_IMPULSE, 6);
    expect(b.vy).toBeCloseTo(0, 6);
  });

  it('is stronger while overcharged', () => {
    const b = body();
    b.ax = 100;
    applyDash(b, dashMult(FLAG_OVER));
    expect(b.vx).toBeCloseTo(DASH_IMPULSE * OVER_DASH, 6);
  });

  it('will not go nowhere', () => {
    const b = body();
    expect(applyDash(b)).toBe(false);
  });
});

describe('power-up tuning', () => {
  it('heavy is heavier and bigger', () => {
    expect(tuning(FLAG_HEAVY).mass).toBeCloseTo(HEAVY_MASS, 6);
    expect(bodyRadius(FLAG_HEAVY)).toBeCloseTo(60 * HEAVY_SCALE, 6);
  });

  it('grease is slidey', () => {
    expect(tuning(FLAG_GREASE).friction).toBeCloseTo(FRICTION * GREASE_FRICTION, 6);
  });

  it('feather is light, small and quick', () => {
    expect(tuning(FLAG_FEATHER).mass).toBeLessThan(1);
    expect(tuning(FLAG_FEATHER).speed).toBeGreaterThan(1);
    expect(bodyRadius(FLAG_FEATHER)).toBeLessThan(60);
  });

  it('plain is plain', () => {
    expect(tuning(0)).toEqual({ mass: 1, friction: FRICTION, speed: 1 });
    expect(bodyRadius(0)).toBe(60);
  });
});

describe('collisions', () => {
  it('conserves momentum', () => {
    const x = body(0, 0, 300, 0);
    const y = body(1000, 0, 0, 0);
    const before = x.vx * 2 + y.vx * 1;
    collideBodies(x, y, 1e9, 1e9, 2, 1, 0.35);
    expect(x.vx * 2 + y.vx * 1).toBeCloseTo(before, 6);
  });

  it('a heavy body barely notices a light one', () => {
    const x = body(0, 0, 300, 0);
    const y = body(1000, 0, 0, 0);
    collideBodies(x, y, 1e9, 1e9, 10, 1, 0.35);
    // the light one is flung faster than the bump came in; the heavy one carries on
    expect(y.vx).toBeGreaterThan(300);
    expect(x.vx).toBeGreaterThan(250);
  });

  it('says nothing when they were already separating', () => {
    const x = body(0, 0, -300, 0);
    const y = body(1000, 0, 300, 0);
    expect(collideBodies(x, y, 1e9, 1e9, 1, 1, 0.35)).toBe(0);
  });

  it('pushes overlapping bodies apart', () => {
    const x = body(0, 0);
    const y = body(40, 0);
    collideBodies(x, y, 30, 30, 1, 1, 0.35);
    expect(y.x - x.x).toBeCloseTo(60, 6);
  });
});

describe('the ring', () => {
  it('holds still through the grace, then closes to a stop', () => {
    expect(ringRadius(0)).toBe(RING_R);
    expect(ringRadius(15_000)).toBe(RING_R);
    expect(ringRadius(20_000)).toBeLessThan(RING_R);
    expect(ringRadius(10 * 60_000)).toBe(MIN_RING_R);
    // never grows back
    let prev = ringRadius(0);
    for (let t = 0; t < 120_000; t += 1000) {
      const r = ringRadius(t);
      expect(r).toBeLessThanOrEqual(prev + 1e-9);
      prev = r;
    }
  });

  it('falls past the rim, by the margin', () => {
    expect(offRing(500, 0, 0, 0, 430, FALL_MARGIN)).toBe(true);
    expect(offRing(439, 0, 0, 0, 430, FALL_MARGIN)).toBe(false);
    expect(offRing(441, 0, 0, 0, 430, FALL_MARGIN)).toBe(true);
  });
});

describe('start positions', () => {
  it('spreads n bodies on a ring inside the real one', () => {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const p = startPos(i, n, 600, 600, 430);
      expect(Math.hypot(p.x - 600, p.y - 600)).toBeCloseTo(430 * 0.55, 6);
    }
    // all different
    const seen = new Set<string>();
    for (let i = 0; i < n; i++) {
      const p = startPos(i, n, 600, 600, 430);
      seen.add(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    expect(seen.size).toBe(n);
  });

  it('puts a lone body in the middle', () => {
    expect(startPos(0, 1, 600, 600, 430)).toEqual({ x: 600, y: 600 });
  });
});
