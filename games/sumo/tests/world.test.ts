import { describe, expect, it } from 'vitest';
import {
  ARENA,
  BUMPER_BASE,
  BUMPER_EVERY_MS,
  BUMPER_FIRST_MS,
  BUMPER_SPACING,
  DASH_CD_MS,
  DASH_IMPULSE,
  DEFAULT_KNOCKBACK,
  FLAG_FEATHER,
  FLAG_GREASE,
  FLAG_HEAVY,
  FLAG_OVER,
  GRACE_MS,
  OUT_VARIANTS,
  OVER_DASH,
  POWERS,
  RING_R,
  TICK_MS,
  type Knockback,
} from '../shared/src/constants';
import { World } from '../server/src/world';
import { arena, place, seeded, steps } from './helpers';

describe('dashing', () => {
  it('lunges towards the aim point, once per cooldown', () => {
    const { w } = arena(['a']);
    const b = w.body('a')!;
    place(w, 'a', 500, 600);
    b.ax = 800;
    b.ay = 600;
    expect(w.dash('a')).toBe(true);
    expect(b.vx).toBeCloseTo(DASH_IMPULSE, 6);
    expect(w.dash('a')).toBe(false); // still cooling down
    steps(w, DASH_CD_MS + TICK_MS * 2, seeded(9), false);
    b.vx = 0;
    expect(w.dash('a')).toBe(true);
  });

  it('is stronger while overcharged', () => {
    const { w } = arena(['a']);
    const b = w.body('a')!;
    b.until[POWERS.indexOf('over')] = w.t + 5000;
    place(w, 'a', 500, 600);
    b.ax = 800;
    b.ay = 600;
    w.dash('a');
    expect(b.vx).toBeCloseTo(DASH_IMPULSE * OVER_DASH, 6);
  });

  it('will not lunge nowhere', () => {
    const { w } = arena(['a']);
    const b = w.body('a')!;
    b.ax = b.x;
    b.ay = b.y;
    expect(w.dash('a')).toBe(false);
  });

  it('a fallen body cannot dash', () => {
    const { w } = arena(['a']);
    w.body('a')!.alive = false;
    expect(w.dash('a')).toBe(false);
  });
});

describe('knockouts', () => {
  it('credits the fall to the last body that bumped it', () => {
    const { w, stats } = arena(['a', 'b']);
    const b = w.body('b')!;
    place(w, 'b', w.cx + RING_R - 30, w.cy, 200, 0); // near the rim, heading out…
    b.ax = w.cx + RING_R + 200; // …and aiming out past it
    b.ay = w.cy;
    b.pusher = 'a';
    b.pushedAt = w.t;
    steps(w, 600, seeded(9), true);
    expect(b.alive).toBe(false);
    expect(stats.get('a')!.kos).toBe(1);
    expect(stats.get('b')!.falls).toBe(1);
    const ko = w.fx.find((f) => f[0] === 'ko');
    expect(ko).toBeDefined();
    expect(ko![1]).toBe('b');
    expect(OUT_VARIANTS).toContain(ko![2]); // and it says which way it went out
  });

  it('picks the same way out of the ring for a given seed', () => {
    const kos = (seed: number): string => {
      const { w } = arena(['a', 'b', 'c']);
      for (const id of ['a', 'b']) place(w, id, w.cx + RING_R + 40, w.cy + (id === 'a' ? 40 : -40));
      place(w, 'c', w.cx, w.cy);
      steps(w, TICK_MS * 2, seeded(seed), true);
      return JSON.stringify(w.fx.filter((f) => f[0] === 'ko'));
    };
    expect(kos(9)).toBe(kos(9));
  });

  it('a fall with no recent bump is nobody\'s doing', () => {
    const { w, stats } = arena(['a', 'b']);
    place(w, 'b', w.cx + RING_R + 40, w.cy);
    steps(w, TICK_MS * 2, seeded(9), true);
    expect(w.body('b')!.alive).toBe(false);
    expect(stats.get('a')!.kos).toBe(0);
  });

  it('the closing ring takes whoever lingers outside it', () => {
    const { w } = arena(['a']);
    place(w, 'a', w.cx + RING_R - 40, w.cy); // aimed at itself: it stays put
    steps(w, 25_000, seeded(9), true);
    expect(w.body('a')!.alive).toBe(false);
  });

  it('bodies bump and pass momentum on', () => {
    const { w } = arena(['a', 'b']);
    place(w, 'a', w.cx - 60, w.cy, 400, 0);
    place(w, 'b', w.cx + 60, w.cy, 0, 0);
    steps(w, TICK_MS, seeded(9), false);
    // the bump carried b onwards and slowed a
    expect(w.body('b')!.vx).toBeGreaterThan(0);
    expect(w.body('a')!.vx).toBeLessThan(400);
  });

  it('a countdown holds bodies inside the ring', () => {
    const { w } = arena(['a']);
    const b = w.body('a')!;
    place(w, 'a', w.cx + RING_R + 200, w.cy, -600, 0); // flung out, hard
    steps(w, 2000, seeded(9), false); // not live: the rim is a wall
    expect(b.alive).toBe(true);
    expect(Math.hypot(b.x - w.cx, b.y - w.cy)).toBeLessThanOrEqual(RING_R + 1);
  });
});

describe('power-ups', () => {
  it('one appears on the ring and can be picked up', () => {
    const { w, stats } = arena(['a']);
    steps(w, TICK_MS, seeded(3), true);
    expect(w.powers.length).toBe(1);
    const p = w.powers[0];
    expect(Math.hypot(p.x - w.cx, p.y - w.cy)).toBeLessThanOrEqual(w.ringR);
    expect(w.fx).toContainEqual(['spawn', p.id, p.kind, p.x, p.y]);
    // dropped on the body: it is gone, and the body carries something
    const a = w.body('a')!;
    p.x = a.x;
    p.y = a.y;
    steps(w, TICK_MS * 2, seeded(3), true);
    expect(w.powers.length).toBe(0);
    expect(stats.get('a')!.powers).toBe(1);
    expect(w.flagsOf(a) & (FLAG_HEAVY | FLAG_GREASE | FLAG_OVER | FLAG_FEATHER)).toBeTruthy();
  });

  it('heavy makes a body harder to shove', () => {
    const { w } = arena(['a', 'b']);
    const a = w.body('a')!;
    a.until[POWERS.indexOf('heavy')] = w.t + 5000;
    place(w, 'a', w.cx - 65, w.cy, 300, 0);
    place(w, 'b', w.cx + 65, w.cy, 0, 0);
    steps(w, TICK_MS, seeded(9), false);
    // whatever the bump took from the heavy body, it gave the light one more
    expect(w.body('b')!.vx).toBeGreaterThan(300 - w.body('a')!.vx);
  });

  it('grease makes a body slide', () => {
    const { w } = arena(['a']);
    const a = w.body('a')!;
    a.until[POWERS.indexOf('grease')] = w.t + 5000;
    place(w, 'a', w.cx, w.cy, 500, 0);
    a.ax = w.cx + 3000; // aiming far out: it keeps driving, greased
    a.ay = w.cy;
    steps(w, 500, seeded(9), false);
    // half a second of greased driving from 500: still well past what normal friction allows
    expect(Math.hypot(a.vx, a.vy)).toBeGreaterThan(500);
  });

  it('feather makes a body quick', () => {
    const { w } = arena(['a']);
    const a = w.body('a')!;
    a.until[POWERS.indexOf('feather')] = w.t + 5000;
    place(w, 'a', w.cx - 200, w.cy);
    a.ax = w.cx + 3000;
    a.ay = w.cy;
    steps(w, 700, seeded(9), false);
    // a feathered body covers this ground in well under the usual time
    expect(a.x).toBeGreaterThan(w.cx);
  });

  it('powers wear off', () => {
    const { w } = arena(['a']);
    const a = w.body('a')!;
    a.until[POWERS.indexOf('heavy')] = w.t + 100;
    steps(w, TICK_MS * 2, seeded(9), false);
    expect(w.flagsOf(a) & FLAG_HEAVY).toBeTruthy();
    steps(w, 200, seeded(9), false);
    expect(w.flagsOf(a) & FLAG_HEAVY).toBe(0);
  });

  it('the ring abandons power-ups lying outside it', () => {
    const { w } = arena(['a']);
    steps(w, TICK_MS, seeded(3), true); // one spawns
    const moved = w.powers[0];
    // move it far out, past where the ring will close to
    moved.x = w.cx + RING_R + 50;
    moved.y = w.cy;
    steps(w, 20_000, seeded(3), true);
    expect(w.powers.find((p) => p.id === moved.id)).toBeUndefined();
    expect(w.body('a')!.alive).toBe(true);
  });
});

describe('the arena', () => {
  it('keeps aims inside the arena', () => {
    const { w } = arena(['a']);
    w.setAim('a', -500, ARENA + 500);
    const b = w.body('a')!;
    expect(b.ax).toBe(0);
    expect(b.ay).toBe(ARENA);
  });

  it('a body that leaves for good is gone from the list', () => {
    const { w } = arena(['a', 'b']);
    w.removeBody('a');
    expect(w.body('a')).toBeUndefined();
    expect(w.bodyList().length).toBe(1);
  });
});

describe('knockback modes', () => {
  /**
   * One bump, laid by hand: `a` drives out from `ax` into `b`, which sits at `bx`, both measured
   * from the middle of the ring. One tick, not live, so the rim is a wall and nobody falls.
   */
  function bump(mode: Knockback, ax: number, bx: number, speed = 400): { kept: number; flung: number } {
    const { w } = arena(['a', 'b'], mode);
    place(w, 'a', w.cx + ax, w.cy, speed, 0);
    place(w, 'b', w.cx + bx, w.cy, 0, 0);
    steps(w, TICK_MS, seeded(9), false);
    return { kept: w.body('a')!.vx, flung: w.body('b')!.vx };
  }

  it('middle: the body nearer the rim flies, and the middle one barely notices', () => {
    const plain = bump('classic', 0, 120);
    const held = bump('middle', 0, 120);
    expect(held.kept).toBeGreaterThan(plain.kept); // pushed back less…
    expect(held.flung).toBeGreaterThan(plain.flung); // …and it takes more out of the other
  });

  it('momentum: the one driving in wins the exchange', () => {
    const plain = bump('classic', 0, 120, 800);
    const charge = bump('momentum', 0, 120, 800);
    expect(charge.kept).toBeGreaterThan(plain.kept);
    expect(charge.flung).toBeGreaterThan(plain.flung);
    // and only the drive counts: at a crawl there is barely an edge to weigh
    const gap = (speed: number): number => Math.abs(bump('momentum', 0, 120, speed).flung - bump('classic', 0, 120, speed).flung);
    expect(gap(60)).toBeLessThan(gap(800));
  });

  it('blast: a hard hit shoves both harder, a soft one is left alone', () => {
    const plain = bump('classic', 0, 120, 600);
    const blast = bump('blast', 0, 120, 600);
    expect(blast.kept).toBeLessThan(plain.kept); // the shove holds the charger back
    expect(blast.flung).toBeGreaterThan(plain.flung); // and sends the other further
    expect(bump('blast', 0, 120, 60).flung).toBeCloseTo(bump('classic', 0, 120, 60).flung, 6);
  });

  it('sumo rule: the middle counts, and so does the charge', () => {
    // a holds the middle of the ring and drives out; b sits a body-width out towards the rim
    const plain = bump('classic', 0, 120);
    const sumo = bump('sumo', 0, 120);
    expect(sumo.kept).toBeGreaterThan(plain.kept);
    expect(sumo.flung).toBeGreaterThan(plain.flung);
  });
});

describe('bumpers', () => {
  /** A ring that gets bumpers: the host's pick, handed to every round of the match. */
  function ring(ids: string[], max = BUMPER_BASE): { w: World } {
    const stats = new Map(ids.map((id) => [id, { id, kos: 0, falls: 0, powers: 0 }]));
    return { w: new World(ids, stats, DEFAULT_KNOCKBACK, { on: true, max }) };
  }

  it('nothing drops before the ring starts to close', () => {
    const { w } = ring(['a']);
    steps(w, GRACE_MS - TICK_MS * 2, seeded(3), true);
    expect(w.bumpers.length).toBe(0);
    steps(w, TICK_MS * 3, seeded(3), true);
    expect(w.bumpers.length).toBe(1);
    const p = w.bumpers[0];
    expect(w.fx).toContainEqual(['bumperSpawn', p.id, p.x, p.y]);
  });

  it('drops one every while, and never past the round\'s share', () => {
    const { w } = ring(['a'], 2);
    steps(w, BUMPER_FIRST_MS + BUMPER_EVERY_MS * 3, seeded(5), true);
    expect(w.bumpers.length).toBeLessThanOrEqual(2);
    for (let i = 0; i < w.bumpers.length; i++) {
      const p = w.bumpers[i];
      // standing on the clay, inside the ring as it is now, and clear of the others
      expect(Math.hypot(p.x - w.cx, p.y - w.cy)).toBeLessThanOrEqual(w.ringR);
      for (let j = i + 1; j < w.bumpers.length; j++) {
        const q = w.bumpers[j];
        expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(BUMPER_SPACING);
      }
    }
  });

  it('fires a body that drives into it', () => {
    const { w } = ring(['a']);
    w.bumpers.push({ id: 99, x: w.cx + 200, y: w.cy }); // laid by hand, well inside the ring
    place(w, 'a', w.cx + 310, w.cy, -400, 0); // driving into it
    steps(w, TICK_MS, seeded(9), false); // not live: no spawning, no falling
    expect(w.body('a')!.vx).toBeGreaterThan(500); // fired back out, away from the bumper
    expect(w.fx).toContainEqual(['bumperHit', 99, 'a', expect.any(Number)]);
  });

  it('a pop does not steal the credit: the last body that bumped still owns the fall', () => {
    const stats = new Map([['a', { id: 'a', kos: 0, falls: 0, powers: 0 }], ['b', { id: 'b', kos: 0, falls: 0, powers: 0 }]]);
    const w = new World(['a', 'b'], stats, DEFAULT_KNOCKBACK, { on: true, max: BUMPER_BASE });
    w.bumpers.push({ id: 99, x: w.cx + 330, y: w.cy });
    place(w, 'a', w.cx + 420, w.cy, -400, 0); // one bump from the rim, driving into the bumper
    const a = w.body('a')!;
    a.pusher = 'b';
    a.pushedAt = w.t;
    steps(w, TICK_MS * 2, seeded(9), true);
    expect(a.alive).toBe(false);
    expect(stats.get('b')!.kos).toBe(1);
  });

  it('a pop of its own is nobody\'s doing', () => {
    const { w } = ring(['a']);
    w.bumpers.push({ id: 99, x: w.cx + 330, y: w.cy });
    place(w, 'a', w.cx + 420, w.cy, -400, 0);
    steps(w, TICK_MS * 2, seeded(9), true);
    expect(w.body('a')!.alive).toBe(false);
    expect(w.body('a')!.pusher).toBe('');
  });

  it('the closing ring abandons bumpers outside it', () => {
    const { w } = ring(['a']);
    steps(w, BUMPER_FIRST_MS + TICK_MS * 2, seeded(3), true); // one has dropped
    expect(w.bumpers.length).toBe(1);
    const moved = w.bumpers[0];
    moved.x = w.cx + 300; // out where the ring reaches by 28 s in
    moved.y = w.cy;
    steps(w, 20_000, seeded(3), true);
    expect(w.bumpers.find((p) => p.id === moved.id)).toBeUndefined();
  });

  it('lays the same bumpers for a given seed', () => {
    const lay = (seed: number): string => {
      const { w } = ring(['a']);
      steps(w, BUMPER_FIRST_MS + BUMPER_EVERY_MS * 2 + TICK_MS * 2, seeded(seed), true);
      return JSON.stringify(w.bumpers);
    };
    expect(lay(5)).toBe(lay(5));
  });

  it('a plain ring has none, whatever the clock says', () => {
    const { w } = arena(['a']); // the default plan: no bumpers
    steps(w, BUMPER_FIRST_MS + BUMPER_EVERY_MS * 2, seeded(3), true);
    expect(w.bumpers.length).toBe(0);
  });
});
