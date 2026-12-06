import { describe, expect, it } from 'vitest';
import {
  ACCEL,
  BLAST_MAX,
  BODY_R,
  BUMPER_KICK,
  BUMPER_MIN_POP,
  BUMPER_R,
  BUMPER_RESTITUTION,
  CHARGE_REF,
  CRUSH_RING_R,
  DASH_IMPULSE,
  FALL_MARGIN,
  FRICTION,
  FLAG_FEATHER,
  FLAG_GREASE,
  FLAG_HEAVY,
  FLAG_OVER,
  GRACE_MS,
  GREASE_FRICTION,
  HEAVY_MASS,
  HEAVY_SCALE,
  KNOCKBACK_RULE,
  MAX_ROUND_MS,
  MAX_SPEED,
  MIN_RING_R,
  OVER_DASH,
  RESTITUTION,
  RING_R,
  SHRINK_RATE,
  TICK_MS,
  ringRadius,
} from '../shared/src/constants';
import {
  applyDash,
  applyShove,
  bodyRadius,
  centreShare,
  chargeShare,
  collideBodies,
  collideBumper,
  dashMult,
  knockMasses,
  offRing,
  restitutionOf,
  startPos,
  stepBody,
  tuning,
  type Ring,
} from '../shared/src/sim';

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

describe('bumpers', () => {
  /** A body at `x` on the line through a bumper at the origin, driving along it at `vx`. */
  const at = (x: number, vx = 0, vy = 0) => body(x, 0, vx, vy);
  /** One meeting with a bumper of the game's own size and tuning, against a body of radius 60. */
  const meet = (b: ReturnType<typeof body>): number => collideBumper(b, 0, 0, BUMPER_R, BODY_R, BUMPER_RESTITUTION, BUMPER_KICK, BUMPER_MIN_POP);

  it('fires a body that arrives faster than a graze', () => {
    const b = at(110, -400); // overlapping, driving in at 400
    expect(meet(b)).toBe(400);
    // bounced back along the normal, springier than a bump, plus the bumper's kick
    expect(b.vx).toBeCloseTo(BUMPER_RESTITUTION * 400 + BUMPER_KICK, 6);
    expect(b.x).toBeCloseTo(115, 6); // pushed clear of the bumper
  });

  it('a graze is stopped against the bumper and slides along it', () => {
    const b = at(110, -50, 30); // slow into it, but sliding
    expect(meet(b)).toBe(0);
    expect(b.vx).toBeCloseTo(0, 6); // the drive into it is taken out…
    expect(b.vy).toBe(30); // …but the slide along it is kept
  });

  it('never fires a body that is already separating', () => {
    const b = at(110, 300); // overlapping, but heading away
    expect(meet(b)).toBe(0);
    expect(b.vx).toBe(300);
  });

  it('a pop cannot outfling the fastest dash', () => {
    const b = at(110, -5000);
    meet(b);
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(MAX_SPEED, 6);
  });

  it('says nothing when they do not touch', () => {
    const b = at(200, -400);
    expect(meet(b)).toBe(0);
    expect(b.vx).toBe(-400);
    expect(b.x).toBe(200);
  });
});

describe('knockback', () => {
  /** A ring small enough that a body can hold its middle while its rival is at the rim, and still touch. */
  const ring: Ring = { cx: 0, cy: 0, r: 120 };
  const at = (x: number, vx = 0) => body(x, 0, vx, 0);

  it('measures the middle and the charge', () => {
    expect(centreShare(0, 0, ring)).toBe(1);
    expect(centreShare(ring.r, 0, ring)).toBeCloseTo(0, 6);
    expect(centreShare(ring.r * 3, 0, ring)).toBe(0); // past the rim: nothing left to give
    expect(chargeShare(300, 0, 1, 0)).toBeCloseTo(0.5, 6);
    expect(chargeShare(0, CHARGE_REF, 1, 0)).toBe(0); // sliding past: no charge at all
    expect(chargeShare(-CHARGE_REF, 0, 1, 0)).toBe(0); // heading away
  });

  it('classic weighs nothing', () => {
    expect(knockMasses('classic', at(0, 400), at(90), ring)).toEqual({ a: 1, b: 1 });
    expect(restitutionOf('classic')).toBe(RESTITUTION);
  });

  it('middle: the body nearer the rim is the one that flies', () => {
    // a holds the middle and drives out; b is out towards the rim
    expect(knockMasses('middle', at(0, 400), at(90), ring)).toEqual({ a: 1 + KNOCKBACK_RULE.middle.anchor, b: 1 });
    // and only the difference counts: a little nearer the middle is worth a little
    const gap = 1 - 110 / ring.r; // how much more planted a is than b, out at the rim
    const near = knockMasses('middle', at(110), at(ring.r), ring);
    expect(near.a).toBeCloseTo(1 + (KNOCKBACK_RULE.middle.anchor * gap) / KNOCKBACK_RULE.middle.edge, 6);
    expect(near.b).toBe(1);
    const bump = (mode: 'classic' | 'middle'): { kept: number; flung: number } => {
      const a = at(0, 400);
      const b = at(90, 0);
      const m = knockMasses(mode, a, b, ring);
      collideBodies(a, b, 60, 60, m.a, m.b, restitutionOf(mode));
      return { kept: a.vx, flung: b.vx };
    };
    const plain = bump('classic');
    const held = bump('middle');
    expect(held.kept).toBeGreaterThan(plain.kept); // the middle one is pushed back less
    expect(held.flung).toBeGreaterThan(plain.flung); // and the outer one is flung harder
  });

  it('momentum: the charger wins the exchange', () => {
    expect(knockMasses('momentum', at(0, CHARGE_REF), at(90), ring)).toEqual({ a: 1 + KNOCKBACK_RULE.momentum.anchor, b: 1 });
    // only driving *into* the other counts: sliding past at speed is worth nothing
    expect(knockMasses('momentum', body(0, 0, 0, CHARGE_REF), at(90), ring)).toEqual({ a: 1, b: 1 });
    // and two rivals equally quick, head on, have no edge over each other
    expect(knockMasses('momentum', at(0, CHARGE_REF), at(90, -CHARGE_REF), ring)).toEqual({ a: 1, b: 1 });
    const a = at(0, 800);
    const b = at(90, 0);
    const m = knockMasses('momentum', a, b, ring);
    collideBodies(a, b, 60, 60, m.a, m.b, restitutionOf('momentum'));
    // the charger keeps most of its speed and leaves the other going faster than a plain bump would
    expect(a.vx).toBeGreaterThan(800 * 0.4);
    const plain = at(0, 800);
    const other = at(90, 0);
    collideBodies(plain, other, 60, 60, 1, 1, RESTITUTION);
    expect(b.vx).toBeGreaterThan(other.vx);
  });

  it('sumo rule: the middle counts for more than speed', () => {
    // one holds the middle and sits still; the other is at the rim and drives at full charge
    const m = knockMasses('sumo', at(0), at(ring.r, -CHARGE_REF), ring);
    expect(m.a).toBeGreaterThan(m.b);
    // a holds 0.6 of the middle, b holds 0.4 of a charge: the difference is the edge
    expect(m.a).toBeCloseTo(1 + (KNOCKBACK_RULE.sumo.anchor * (0.6 - 0.4)) / KNOCKBACK_RULE.sumo.edge, 6);
    expect(m.b).toBe(1);
    // two bodies that hold nothing weigh nothing extra
    expect(knockMasses('sumo', at(ring.r), at(-ring.r), ring)).toEqual({ a: 1, b: 1 });
  });

  it('blast: an equal shove, only on a hard hit, and never past the cap', () => {
    const a = at(0, 300);
    const b = at(90, -300); // closing at 600
    const k = Math.min(BLAST_MAX, KNOCKBACK_RULE.blast.shove * 600);
    applyShove('blast', a, b, 600);
    expect(a.vx).toBeCloseTo(300 - k, 6);
    expect(b.vx).toBeCloseTo(-300 + k, 6);
    expect(a.vx + b.vx).toBeCloseTo(0, 6); // equal and opposite: no momentum invented
    const soft = at(0, 100);
    const softB = at(90, -100);
    applyShove('blast', soft, softB, 100); // below BLAST_MIN
    expect(soft.vx).toBe(100);
    expect(softB.vx).toBe(-100);
    applyShove('classic', soft, softB, 900); // and no other mode shoves at all
    expect(soft.vx).toBe(100);
    const hard = at(0, 0);
    const hardB = at(90, 0);
    applyShove('blast', hard, hardB, 5000);
    expect(Math.abs(hard.vx)).toBeCloseTo(BLAST_MAX, 6);
    expect(Math.abs(hardB.vx)).toBeCloseTo(BLAST_MAX, 6);
  });

  it('gives each mode its springiness', () => {
    expect(restitutionOf('middle')).toBeLessThan(RESTITUTION); // a thud, not a bounce
    expect(restitutionOf('momentum')).toBeGreaterThan(RESTITUTION); // a lively exchange
    expect(restitutionOf('sumo')).toBe(RESTITUTION);
    expect(restitutionOf('blast')).toBe(RESTITUTION);
  });
});

describe('the ring', () => {
  it('holds still through the grace, then closes to a stop', () => {
    expect(ringRadius(0)).toBe(RING_R);
    expect(ringRadius(GRACE_MS)).toBe(RING_R);
    expect(ringRadius(GRACE_MS + 5000)).toBeLessThan(RING_R);
    expect(ringRadius(10 * 60_000)).toBe(MIN_RING_R);
    // never grows back
    let prev = ringRadius(0);
    for (let t = 0; t < 120_000; t += 1000) {
      const r = ringRadius(t);
      expect(r).toBeLessThanOrEqual(prev + 1e-9);
      prev = r;
    }
  });

  it('closes to its floor soon enough to decide a round on its own', () => {
    const closedAt = GRACE_MS + ((RING_R - MIN_RING_R) * 1000) / SHRINK_RATE;
    expect(ringRadius(closedAt)).toBe(MIN_RING_R);
    // the guard sits far out past it, so the guard can never be what decides a round
    expect(closedAt * 3).toBeLessThan(MAX_ROUND_MS);
  });

  it('cannot hold two bodies once it is under the crush radius', () => {
    // the whole reason MIN_RING_R is where it is. Under CRUSH_RING_R two bodies can no longer both
    // fit inside the ring without overlapping, so collideBodies forces them apart and one falls:
    // there is nothing left for a clock to wait for.
    expect(MIN_RING_R).toBeLessThan(CRUSH_RING_R);
    expect(CRUSH_RING_R).toBeCloseTo(BODY_R * HEAVY_SCALE - FALL_MARGIN, 6);
    // concretely, at the floor: two centres inside the ring are nearer together than two bodies are
    expect(2 * (MIN_RING_R + FALL_MARGIN)).toBeLessThan(2 * BODY_R);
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
