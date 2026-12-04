import { describe, expect, it } from 'vitest';
import { SlewClock } from '../src/client/simClock.js';

describe('a clock that follows a target without jumping', () => {
  it('runs with real time when it is where it should be', () => {
    const c = new SlewClock();
    expect(c.read(100, 5000)).toBe(5000);
    expect(c.read(116, 5016)).toBe(5016);
    expect(c.read(150, 5050)).toBe(5050);
  });

  it('leans toward the target a tenth at a time, and never runs backwards', () => {
    const c = new SlewClock();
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
    const c = new SlewClock();
    c.read(0, 1000);
    expect(c.read(16, 3000)).toBe(3000);
    c.read(32, 3016);
    expect(c.read(5000, 7984)).toBe(7984);
  });
});
