import { describe, expect, it } from 'vitest';
import { CAGE_MS, CHEESE_QUIET, CHIME_EVERY_MS, CHIME_MS, CREAK_OUT, DOG, FALL_MS, HEAVE_MS, LIGHT_GRACE_MS, NOISE, NUDGE_MS, STIR_EVERY_MS, TICK_MS, WARN_MS } from '../shared/src/constants';
import { houseOf } from '../shared/src/houses';
import { NEED_HEAVE, PRIZE_CARRIED, PRIZE_DOWN, PRIZE_UP } from '../shared/src/types';
import { PATIENCE_MS, type World } from '../server/src/world';
import { furnish, night, put, steps, until } from './helpers';

const noises = (w: World): string[] => w.drainFx().flatMap((e) => (e[0] === 'n' ? [e[1]] : []));

describe('jobs', () => {
  it('a thing carried to its outline stays there, and whoever carried it did a job', () => {
    const { w, stats, tick } = night();
    const i = w.items.findIndex((x) => x.kind === 'cushion');
    const s = w.house.slots.find((x) => x.id === 'soft')!;
    put(w, 'a', w.items[i].x - 40, w.items[i].y);
    w.command('a', { k: 'grab', i }, true);
    w.command('a', { k: 'in', x: s.x - w.items[i].x, y: s.y - w.items[i].y }, true);
    expect(until(w, tick, () => w.items[i].slot >= 0, 8000)).toBe(true);
    expect(w.items[i]).toMatchObject({ x: s.x, y: s.y });
    expect(w.mice.get('a')!.hold).toBe(-1);
    expect(stats.get('a')!.jobs).toBe(1);
  });
  it('dragging a heavy thing alone is heard, and lifting it together is not', () => {
    const haul = (who: string[]): number => {
      const { w, tick } = night();
      const i = w.items.findIndex((x) => x.kind === 'stool');
      for (const id of who) {
        put(w, id, w.items[i].x, w.items[i].y + 40);
        w.command(id, { k: 'grab', i }, true);
        w.command(id, { k: 'in', x: -1, y: 0 }, true);
      }
      steps(w, tick, 2000);
      return w.noise;
    };
    expect(haul(['a'])).toBeGreaterThan(NOISE.scrape);
    expect(haul(['a', 'b'])).toBe(0);
  });
  it('running feet add up, tiptoes and full hands do not', () => {
    const after = (x: number, hold: boolean): number => {
      const { w, tick } = night();
      for (const [i, id] of ['a', 'b', 'c'].entries()) put(w, id, 900, 860 + i * 30);
      if (hold) {
        const i = w.items.findIndex((it) => it.kind === 'cushion');
        Object.assign(w.items[i], { x: 940, y: 890 });
        for (const id of ['a', 'b', 'c']) w.command(id, { k: 'grab', i }, true);
      }
      for (const id of ['a', 'b', 'c']) w.command(id, { k: 'in', x, y: 0 }, true);
      steps(w, tick, 1000);
      return w.noise;
    };
    expect(after(1, false)).toBeCloseTo(NOISE.patter, 1);
    expect(after(0.5, false)).toBe(0);
    expect(after(1, true)).toBe(0);
  });
  it('dies down even while somebody runs, if most do not', () => {
    const { w, tick } = night();
    put(w, 'a', 300, 900);
    w.noise = 40;
    w.command('a', { k: 'in', x: 1, y: 0 }, true);
    steps(w, tick, 4000);
    expect(w.noise).toBeLessThan(40.5);
  });
  it('cheese takes some off the noise, and never below nothing', () => {
    const { w, tick } = night();
    const eat = (n: number, noise: number): number => {
      w.noise = noise;
      put(w, 'a', ...w.house.cheese[n]);
      steps(w, tick, TICK_MS);
      return w.noise;
    };
    expect(eat(0, 40)).toBeCloseTo(40 - CHEESE_QUIET, 0);
    expect(eat(1, 2)).toBe(0);
  });
  it('cheese goes to whoever touches it, once', () => {
    const { w, stats, tick } = night();
    const [x, y] = w.house.cheese[0];
    put(w, 'a', x, y);
    put(w, 'b', x + 5, y);
    steps(w, tick, 100);
    expect(stats.get('a')!.cheese + stats.get('b')!.cheese).toBe(1);
  });
});

describe('squeaky boards', () => {
  const cross = (pace: number, rug: boolean): string[] => {
    const { w, tick } = night();
    if (rug) furnish(w);
    const b = w.house.boards[0];
    put(w, 'a', b.x - 20, b.y + 60);
    w.command('a', { k: 'in', x: pace, y: 0 }, true);
    steps(w, tick, 900);
    return noises(w);
  };
  it('squeak under a running mouse, not one on tiptoe, nor under a rug', () => {
    expect(cross(1, false)).toEqual(['squeak']);
    expect(cross(0.5, false)).toEqual([]);
    expect(cross(1, true)).toEqual([]);
  });
});

describe('the landing light', () => {
  /** Run up to when somebody stirs, then this long. */
  const lit = (ms: number, act: (w: World, tick: { n: number }) => void): World => {
    const { w, tick } = night();
    put(w, 'a', 300, 900);
    w.command('a', { k: 'in', x: 0.4, y: 0 }, true);
    expect(until(w, tick, () => w.stir >= 0, STIR_EVERY_MS[1] + 1000)).toBe(true);
    w.drainFx();
    act(w, tick);
    steps(w, tick, ms);
    return w;
  };
  it('catches whoever still moves, once', () => {
    expect(noises(lit(4500, () => {})).filter((n) => n === 'spotted').length).toBe(1);
  });
  it('sees nobody who stops in time', () => {
    const w = lit(4500, (q, tick) => {
      steps(q, tick, WARN_MS);
      q.command('a', { k: 'in', x: 0, y: 0 }, true);
    });
    expect(noises(w)).not.toContain('spotted');
  });
  it('judges a player by what their own screen showed', () => {
    // our screen is 18 ticks (300 ms) behind; we stop 200 ms after the light comes on *there*
    const lag = 18;
    const w = lit(3000, (q, tick) => {
      const on = tick.n + Math.round((WARN_MS + 200) / TICK_MS) + lag;
      while (tick.n < on) {
        q.command('a', { k: 'in', x: 0.4, y: 0 }, true, tick.n - lag);
        steps(q, tick, TICK_MS);
      }
      q.command('a', { k: 'in', x: 0, y: 0 }, true, tick.n - lag);
    });
    expect(200).toBeLessThan(LIGHT_GRACE_MS);
    expect(noises(w)).not.toContain('spotted');
  });
  it('puts whoever it catches in a cage by the hole, until its time is up, counted from when the light goes off', () => {
    const { w, stats, tick } = night();
    const m = put(w, 'a', 300, 900);
    const i = w.items.findIndex((x) => x.kind === 'mat');
    Object.assign(w.items[i], { x: 340, y: 900 });
    w.command('a', { k: 'grab', i }, true);
    w.command('a', { k: 'in', x: 0.3, y: 0 }, true);
    expect(until(w, tick, () => m.cage > 0, 32_000)).toBe(true);
    expect(m.hold).toBe(-1);
    expect(Math.hypot(m.x - w.house.hole.x, m.y - w.house.hole.y)).toBeLessThan(120);
    const at = { x: m.x, y: m.y };
    put(w, 'b', 1300, 900);
    put(w, 'c', 1300, 900);
    until(w, tick, () => w.stir < 0);
    const off = tick.n;
    steps(w, tick, 1000);
    expect({ x: m.x, y: m.y }).toEqual(at);
    until(w, tick, () => m.cage === 0);
    expect((tick.n - off) * TICK_MS).toBeGreaterThan(CAGE_MS - 60);
    expect((tick.n - off) * TICK_MS).toBeLessThan(CAGE_MS + 60);
    steps(w, tick, 300);
    expect(m.x).toBeGreaterThan(at.x); // the stick was held all along
    expect(stats.get('a')!.spotted).toBe(1);
  });
  it('lets a friend open the cage, but only once it is dark', () => {
    const { w, stats, tick } = night();
    const m = put(w, 'a', 300, 900);
    w.command('a', { k: 'in', x: 0.3, y: 0 }, true);
    until(w, tick, () => m.cage > 0, 32_000);
    w.command('a', { k: 'in', x: 0, y: 0 }, true);
    put(w, 'c', 1300, 900);
    put(w, 'b', m.x + 30, m.y);
    steps(w, tick, 300);
    expect(m.cage).toBeGreaterThan(CAGE_MS);
    until(w, tick, () => w.stir < 0);
    steps(w, tick, 100);
    expect(m.cage).toBe(0);
    expect(stats.get('b')!.rescues).toBe(1);
    expect(w.drainFx()).toContainEqual(['f', 'a', 'b']);
  });
  it('is not to be cheated by never saying what was seen', () => {
    const w = lit(4500, (q) => q.command('a', { k: 'in', x: 0.4, y: 0 }, true, 1));
    expect(noises(w)).toContain('spotted');
  });
});

describe('Jean Ralphio and Obie', () => {
  it('wait for the stool, and go on once it is there', () => {
    const { w, tick } = night();
    furnish(w, ['step']);
    expect(until(w, tick, () => w.pets[0].need === 1, 30_000)).toBe(true);
    steps(w, tick, 3000);
    expect(w.pets[0].up).toBe(0);
    furnish(w);
    expect(until(w, tick, () => w.pets[0].up === 1, 10_000)).toBe(true);
  });
  it('step lightly over a bare board until the prize is down, and creak in earnest after', () => {
    const creak = (state: number): number => {
      const { w, tick } = night();
      const b = w.house.boards[0];
      const dog = w.pets[DOG];
      w.prize.state = state;
      Object.assign(dog, { x: b.x - 6, y: b.y + b.h / 2, a: 0, beat: w.house.plans[DOG].findIndex((x) => x.do === 'go') });
      const go = w.house.plans[DOG][dog.beat] as { x: number; y: number };
      dog.a = Math.atan2(go.y - dog.y, go.x - dog.x);
      Object.assign(dog, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
      steps(w, tick, TICK_MS);
      expect(noises(w)).toContain('creak');
      return w.noise;
    };
    expect(creak(PRIZE_UP)).toBeCloseTo(NOISE.creak * CREAK_OUT, 1);
    expect(creak(PRIZE_DOWN)).toBeCloseTo(NOISE.creak, 1);
  });
  it('knock it down softly onto the cushion', () => {
    const { w, tick } = night();
    furnish(w);
    expect(until(w, tick, () => w.prize.state === PRIZE_DOWN)).toBe(true);
    expect(noises(w)).toContain('soft');
    expect(w.noise).toBeLessThanOrEqual(NOISE.soft);
  });
  it('will not wait for ever: then it is a crash', () => {
    const { w, tick } = night();
    furnish(w, ['soft']);
    expect(until(w, tick, () => w.pets[0].need > 0)).toBe(true);
    const from = tick.n;
    expect(until(w, tick, () => w.prize.state !== PRIZE_UP)).toBe(true);
    expect((tick.n - from) * TICK_MS).toBeGreaterThan(PATIENCE_MS);
    steps(w, tick, 1000);
    expect(noises(w)).toContain('crash');
    expect(w.peak).toBeGreaterThan(30);
  });
  it('get stuck, and move again when the crew heaves', () => {
    const { w, tick } = night();
    furnish(w);
    expect(until(w, tick, () => w.pets[DOG].need === NEED_HEAVE)).toBe(true);
    steps(w, tick, 4000);
    expect(w.pets[DOG].need).toBe(NEED_HEAVE);
    const { x, y } = w.pets[DOG];
    for (const id of ['a', 'b']) put(w, id, x + 40, y + 50);
    expect(until(w, tick, () => w.pets[DOG].need === 0, HEAVE_MS + 5000)).toBe(true);
    expect(w.prize.state).toBe(PRIZE_CARRIED);
  });
  it('need the door held, and go through once it is', () => {
    const { w, tick } = night(2);
    furnish(w);
    expect(until(w, tick, () => w.pets[0].need > 100)).toBe(true);
    expect(w.openBits()).toBe(0);
    put(w, 'a', w.house.pads[0].x, w.house.pads[0].y);
    steps(w, tick, 200);
    expect(w.openBits()).toBe(0); // one is not enough, of three
    put(w, 'b', w.house.pads[0].x + 20, w.house.pads[0].y);
    steps(w, tick, 200);
    expect(w.openBits()).toBe(1);
    expect(until(w, tick, () => w.pets[0].x > 850, 10_000)).toBe(true);
  });
  it('take a signal from mice who stand in the ring, not from ones running through', () => {
    const { w, tick } = night(4);
    furnish(w);
    const p = w.house.pads[1];
    until(w, tick, () => {
      if (w.pets[0].need === 101) for (const id of ['a', 'b']) put(w, id, w.house.pads[0].x, w.house.pads[0].y);
      return w.pets[0].need === 102;
    });
    expect(w.pets[0].need).toBe(102);
    for (const id of ['a', 'b']) {
      put(w, id, p.x - 90, p.y);
      w.command(id, { k: 'in', x: 1, y: 0 }, true);
    }
    steps(w, tick, 1200);
    expect(w.pets[0].need).toBe(102);
    for (const id of ['a', 'b']) put(w, id, p.x, p.y);
    steps(w, tick, 100);
    expect(w.pets[0].need).toBe(0);
  });
  it.each([[-900, 'early'], [100, 'on time'], [3300, 'late']])('land it under the clock when the signal is %i ms off the first stroke (%s)', (off) => {
    const { w, tick } = night(4);
    furnish(w);
    const [door, ring] = w.house.pads;
    until(w, tick, () => {
      if (w.pets[0].need === 101) for (const id of ['a', 'b']) put(w, id, door.x, door.y);
      return w.pets[0].need === 102;
    });
    for (const id of ['a', 'b']) put(w, id, 1100, 900);
    const give = CHIME_EVERY_MS * 2 - CHIME_MS - NUDGE_MS - FALL_MS + off;
    until(w, tick, () => w.playMs >= give && w.stir < 0);
    expect(w.playMs - give).toBeLessThan(50); // (nobody stirred just then, with this seed)
    w.drainFx();
    const was = w.noise;
    for (const id of ['a', 'b']) put(w, id, ring.x, ring.y);
    expect(until(w, tick, () => w.prize.state === PRIZE_DOWN, 8000)).toBe(true);
    expect(noises(w)).toContain('crash');
    expect(w.noise).toBeLessThanOrEqual(was);
  });
  it('nothing is heard while the clock strikes', () => {
    const { w, tick } = night(4);
    until(w, tick, () => w.playMs > 14_500);
    const was = w.noise;
    const b = w.house.boards[0];
    put(w, 'a', b.x - 20, b.y + 60);
    w.command('a', { k: 'in', x: 1, y: 0 }, true);
    steps(w, tick, 900);
    expect(noises(w)).toContain('squeak');
    expect(w.noise).toBeLessThanOrEqual(was);
  });
});

describe('how a night ends', () => {
  it('with the prize in the bed', () => {
    const { w, tick } = night();
    furnish(w);
    until(w, tick, () => {
      const d = w.pets[DOG];
      if (d.need === NEED_HEAVE) for (const id of ['a', 'b']) put(w, id, d.x + 40, d.y + 50);
      return !!w.over;
    }, 110_000);
    expect(w.over).toBe('home');
    expect(w.house.ms - w.playMs).toBeGreaterThan(10_000);
  });
  it('with somebody awake', () => {
    const { w, tick } = night(1, ['a', 'b', 'c'], 'high');
    const b = w.house.boards[0];
    until(w, tick, () => {
      const m = w.mice.get('a')!;
      if (m.stun <= 0) w.command('a', { k: 'in', x: m.x < b.x ? 1 : m.x > b.x + b.w ? -1 : m.ix || 1, y: 0 }, true);
      if (Math.abs(m.y - b.y - 60) > 5) put(w, 'a', b.x - 20, b.y + 60);
      return !!w.over;
    }, 110_000);
    expect(w.over).toBe('woke');
  });
  it('with the dawn', () => {
    const { w, tick } = night({ ...houseOf(1, false), ms: 3000 });
    until(w, tick, () => !!w.over, 8000);
    expect(w.over).toBe('dawn');
  });
});
