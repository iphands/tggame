import { describe, expect, it } from 'vitest';
import { BOOST_SECONDS, BRAKE_MAX, BRAKE_QUEUE, BRAKE_SECONDS, BUST_COST, BUST_MS, EXTRA_MAX, FLAG_BOOST, FLAG_BRAKE, FLAG_BUST, FLAG_SLIP, PACE_SPEED, TICK_HZ, TICK_MS } from '../shared/src/constants';
import { ALL_ON, PLAIN, floor, line, place, ride, steps } from './helpers';

const base = PACE_SPEED.normal;

describe('boost', () => {
  it('speeds the bike up while held, drains the bar, and wears off after', () => {
    const { w } = floor(['a', 'b'], ALL_ON, 400, 30);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 5, 25, 0);
    w.boost('a', true);
    steps(w, TICK_HZ);
    expect(a.speed).toBeGreaterThan(base * 1.3);
    expect(a.energy).toBeCloseTo(1 - 1 / BOOST_SECONDS, 2);
    expect(w.bikeList()[0][6] & FLAG_BOOST).toBe(FLAG_BOOST);
    // an empty bar is no boost at all, and does not refill while the button is held
    steps(w, TICK_HZ * BOOST_SECONDS);
    expect(a.energy).toBe(0);
    expect(a.speed).toBeLessThanOrEqual(base * (1 + EXTRA_MAX));
    const spent = a.speed;
    steps(w, TICK_HZ);
    expect(a.speed).toBeLessThan(spent);
    expect(a.energy).toBe(0);
    w.boost('a', false);
    steps(w, TICK_HZ * 4);
    expect(a.speed).toBe(base);
    expect(a.energy).toBeGreaterThan(0.3);
  });

  it('does nothing when the host has it off', () => {
    const { w } = floor(['a', 'b'], PLAIN, 400, 30);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 5, 25, 0);
    w.boost('a', true);
    steps(w, TICK_HZ);
    expect(a.speed).toBe(base);
    expect(a.energy).toBe(1);
  });
});

describe('brake', () => {
  const alone = (settings = ALL_ON) => {
    const { w } = floor(['a', 'b'], settings, 400, 30);
    place(w, 'b', 5, 25, 0);
    return { w, a: place(w, 'a', 5, 5, 0) };
  };

  it('slows the bike while held, and lets it pick up its pace again after', () => {
    const { w, a } = alone();
    w.brake('a', true);
    steps(w, TICK_HZ / 2);
    expect(a.speed).toBeCloseTo(base * (1 - BRAKE_MAX));
    expect(a.energy).toBeCloseTo(1 - 0.5 / BRAKE_SECONDS, 2);
    expect(w.bikeList()[0][6] & FLAG_BRAKE).toBe(FLAG_BRAKE);
    w.brake('a', false);
    steps(w, TICK_HZ);
    expect(a.speed).toBe(base);
    expect(w.bikeList()[0][6] & FLAG_BRAKE).toBe(0);
  });

  it('is gone with the bar, which does not fill again until it is let go', () => {
    const { w, a } = alone();
    w.brake('a', true);
    steps(w, TICK_HZ * (BRAKE_SECONDS + 1));
    expect(a.energy).toBe(0);
    expect(a.speed).toBe(base);
    expect(w.bikeList()[0][6] & FLAG_BRAKE).toBe(0);
    w.brake('a', false);
    steps(w, TICK_HZ);
    expect(a.energy).toBeGreaterThan(0.05);
  });

  it('beats the boost, and only the brake is paid for', () => {
    const { w, a } = alone();
    w.boost('a', true);
    w.brake('a', true);
    steps(w, TICK_HZ / 2);
    expect(a.speed).toBeCloseTo(base * (1 - BRAKE_MAX));
    expect(a.energy).toBeCloseTo(1 - 0.5 / BRAKE_SECONDS, 2);
  });

  it('waits for its time, keeps its order, and never loses a release', () => {
    const { w, a } = alone();
    w.now = 1000;
    w.brake('a', true, 1100, 1);
    w.brake('a', false, 1050, 2);
    expect(w.you('a')![0]).toBe(2);
    steps(w, 1);
    expect(a.braking).toBe(false);
    expect(a.brakes).toEqual([{ on: true, t: 1100 }, { on: false, t: 1100 }]);
    for (let i = 0; i < BRAKE_QUEUE * 2; i++) w.brake('a', i % 2 === 0, 1100);
    expect(a.brakes.length).toBeLessThanOrEqual(BRAKE_QUEUE);
    w.now = 1100;
    steps(w, 1);
    expect(a.braking).toBe(false);
    expect(a.brakes).toEqual([]);
  });

  it('puts the bike where it would have been when a press comes late, freeing what it laid meanwhile', () => {
    const go = (heardAt: number) => {
      const { w, a } = alone();
      a.lateMs = 300;
      for (let i = 1; i <= 60; i++) {
        w.now = i * TICK_MS;
        if (i === heardAt) w.brake('a', true, 20 * TICK_MS);
        w.step();
      }
      return { w, a };
    };
    const [late, prompt] = [go(35), go(20)];
    expect(late.a.odo + late.a.p).toBeCloseTo(prompt.a.odo + prompt.a.p, 5);
    expect(late.a.extra).toBeCloseTo(prompt.a.extra, 5);
    expect(late.a.energy).toBeCloseTo(prompt.a.energy, 1);
    expect([...late.w.occ]).toEqual([...prompt.w.occ]);
    // but not further back than the rider's line can excuse
    const { w, a } = alone();
    for (let i = 1; i <= 60; i++) (w.now = i * TICK_MS), w.step();
    const at = a.odo + a.p;
    w.brake('a', true, 1);
    w.now += TICK_MS;
    w.step();
    expect(a.odo + a.p).toBeGreaterThan(at - 0.5);
  });

  it('is let go when nobody is there to hold it, and does nothing when the host has it off', () => {
    const { w, a } = alone();
    w.brake('a', true);
    steps(w, 1);
    w.brake('a', true, 400);
    w.handsOff('a');
    steps(w, TICK_HZ);
    expect(a.braking).toBe(false);
    expect(a.speed).toBe(base);
    const plain = alone(PLAIN);
    plain.w.brake('a', true);
    steps(plain.w, TICK_HZ / 2);
    expect(plain.a.speed).toBe(base);
    expect(plain.a.energy).toBe(1);
  });
});

describe('buster', () => {
  it('passes through lines for a moment, at half a bar', () => {
    const { w } = floor(['a', 'b'], ALL_ON);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 2, 28, 0);
    line(w, 'b', 8, 0, 9, 10);
    ride(w, 'a', 1);
    w.bust('a');
    expect(a.energy).toBeCloseTo(1 - BUST_COST);
    expect(w.fx).toContainEqual(['b', 'a']);
    expect(w.bikeList()[0][6] & FLAG_BUST).toBe(FLAG_BUST);
    ride(w, 'a', 5);
    expect(a.alive).toBe(true);
    expect(a.x).toBe(11);
    // the line it went through is still the other rider's
    expect(w.at(8, 5)).toBe(w.bike('b')!.idx + 1);
    expect(w.at(10, 5)).toBe(a.idx + 1);
  });

  it('keeps its own line whole when the line it went through is erased', () => {
    const { w } = floor(['a', 'b', 'c'], ALL_ON);
    const a = place(w, 'a', 5, 5, 0);
    const b = place(w, 'b', 2, 20, 0);
    place(w, 'c', 2, 28, 0);
    line(w, 'b', 8, 0, 8, 12);
    ride(w, 'a', 1);
    w.bust('a');
    ride(w, 'a', 4);
    expect(w.at(8, 5)).toBe(b.idx + 1);
    w.retire('b');
    expect(w.at(8, 4)).toBe(0);
    expect(w.at(8, 5)).toBe(a.idx + 1);
    // and when the buster's own line goes, nothing of it is left behind
    w.retire('a');
    expect(w.at(8, 5)).toBe(0);
  });

  it('does not last, cannot be stacked, and needs half a bar', () => {
    const { w } = floor(['a', 'b'], ALL_ON, 200, 30);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 2, 28, 0);
    w.bust('a');
    w.bust('a');
    expect(a.energy).toBeCloseTo(0.5);
    steps(w, Math.ceil(BUST_MS / TICK_MS) + 1);
    expect(a.bustMs).toBeLessThanOrEqual(0);
    a.energy = 0.4;
    w.bust('a');
    expect(a.bustMs).toBeLessThanOrEqual(0);
    line(w, 'b', a.x + 4, 0, a.x + 4, 10);
    ride(w, 'a', 6);
    expect(a.alive).toBe(false);
  });

  it('is no use against a wall', () => {
    const { w } = floor(['a', 'b'], ALL_ON);
    const a = place(w, 'a', 37, 5, 0);
    place(w, 'b', 2, 28, 0);
    w.bust('a');
    ride(w, 'a', 5);
    expect(a.alive).toBe(false);
  });

  it('does nothing when the host has it off', () => {
    const { w } = floor(['a', 'b'], PLAIN);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 2, 28, 0);
    w.bust('a');
    expect(a.bustMs).toBe(0);
    expect(a.energy).toBe(1);
  });
});

describe('slipstream', () => {
  it("speeds a bike up beside somebody else's line", () => {
    const { w, stats } = floor(['a', 'b'], ALL_ON, 200, 30);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 2, 28, 0);
    line(w, 'b', 0, 7, 199, 7); // two lanes over
    steps(w, TICK_HZ);
    expect(a.speed).toBeGreaterThan(base * 1.2);
    expect(stats.get('a')!.shaves).toBe(TICK_HZ);
    expect(w.bikeList()[0][6] & FLAG_SLIP).toBe(FLAG_SLIP);
  });

  it('not beside its own line, a wall, or a line three lanes off', () => {
    const { w } = floor(['a', 'b'], ALL_ON, 200, 30);
    const a = place(w, 'a', 5, 1, 0); // the rim is one lane up
    place(w, 'b', 2, 28, 0);
    line(w, 'a', 0, 3, 199, 3);
    line(w, 'b', 0, 4, 199, 4); // hidden behind a's own line
    steps(w, TICK_HZ);
    expect(a.speed).toBe(base);
    const far = place(w, 'a', 5, 12, 0);
    line(w, 'b', 0, 15, 199, 15);
    steps(w, TICK_HZ);
    expect(far.speed).toBe(base);
  });

  it('is off when the host says so', () => {
    const { w } = floor(['a', 'b'], PLAIN, 200, 30);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 2, 28, 0);
    line(w, 'b', 0, 6, 199, 6);
    steps(w, TICK_HZ);
    expect(a.speed).toBe(base);
  });
});
