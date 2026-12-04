import { describe, expect, it } from 'vitest';
import { RideClock, leadFor } from '../client/src/lead';

describe('the lead our own bike rides ahead by', () => {
  it('is the old 45 ms next to the server', () => {
    expect(leadFor(0, 0)).toBe(0.045);
    expect(leadFor(2, 1)).toBe(0.045);
  });

  it('covers the round trip, a tick, and the wander of the line', () => {
    expect(leadFor(250, 0)).toBeCloseTo(0.28);
    expect(leadFor(250, 20)).toBeCloseTo(0.32);
  });

  it('gives up on a hopeless line rather than ride half a second ahead', () => {
    expect(leadFor(2000, 100)).toBe(0.45);
  });
});

describe('the clock everything is drawn by', () => {
  it('runs with real time when it is where it should be', () => {
    const c = new RideClock();
    expect(c.read(100, 5000)).toBe(5000);
    expect(c.read(116, 5016)).toBe(5016);
    expect(c.read(150, 5050)).toBe(5050);
  });

  it('leans toward the target a tenth at a time, and never runs backwards', () => {
    const c = new RideClock();
    c.read(0, 1000);
    // the target is suddenly 50 ms on: the clock gains a tenth of real time until it is there
    let t = 0;
    let last = 1000;
    for (let i = 1; i <= 20; i++) {
      t = c.read(i * 16, 1050 + i * 16);
      expect(t - last).toBeCloseTo(17.6, 1);
      last = t;
    }
    // and back: it slows, but still moves forward
    for (let i = 21; i <= 40; i++) {
      t = c.read(i * 16, 900 + i * 16);
      expect(t).toBeGreaterThan(last);
      last = t;
    }
  });

  it('starts again from the target when it is far off (a hidden tab, a new server)', () => {
    const c = new RideClock();
    c.read(0, 1000);
    expect(c.read(16, 3000)).toBe(3000);
    c.read(32, 3016);
    expect(c.read(5000, 7984)).toBe(7984);
  });
});
