import { describe, expect, it } from 'vitest';
import { flipCounter, nextTall, TALL_ENTER, TALL_LEAVE } from '../src/client/tall.js';

/** Run a page through a series of heights at one width, counting how often it changed sides. */
function flips(start: boolean, w: number, heights: number[]): { end: boolean; changes: number } {
  let tall = start;
  let changes = 0;
  for (const h of heights) {
    const next = nextTall(tall, w, h);
    if (next !== tall) changes++;
    tall = next;
  }
  return { end: tall, changes };
}

describe('nextTall', () => {
  it('a phone upright is tall, a tablet on its side is not, whatever they were', () => {
    expect(nextTall(false, 390, 844)).toBe(true);
    expect(nextTall(true, 1180, 820)).toBe(false);
    expect(nextTall(true, 1920, 1010)).toBe(false);
  });

  it('keeps its side inside the band', () => {
    expect(TALL_LEAVE - TALL_ENTER).toBeCloseTo(0.1); // wider than a toolbar swings the ratio (0.05–0.08)
    expect(nextTall(false, 850, 1000)).toBe(false);
    expect(nextTall(true, 850, 1000)).toBe(true);
  });

  it('an 810-wide iPad whose toolbar comes and goes changes side once at most', () => {
    // 810/960 = 0.84 with Chrome's toolbar, 810/1030 = 0.79 without
    const swing = Array.from({ length: 40 }, (_, i) => (i % 2 ? 960 : 1030));
    expect(flips(false, 810, swing)).toEqual({ end: true, changes: 1 });
    expect(flips(true, 810, swing)).toEqual({ end: true, changes: 0 });
    expect(flips(false, 810, Array(20).fill(960))).toEqual({ end: false, changes: 0 });
  });

  it('a desktop window dragged tall and back changes side once each way', () => {
    const heights = [800, 900, 1000, 1100, 1200, 1100, 1000, 900, 800]; // 760 wide: 0.95 … 0.63 … 0.95
    expect(flips(false, 760, heights)).toEqual({ end: false, changes: 2 });
  });

  it('a page with no size yet stays as it was', () => {
    expect(nextTall(true, 0, 0)).toBe(true);
    expect(nextTall(false, 400, 0)).toBe(false);
  });
});

describe('flipCounter', () => {
  it('says so once, when changes come too fast', () => {
    const count = flipCounter(4, 2000);
    const said = [0, 100, 200, 300, 400, 500, 600].map((t) => count(t));
    expect(said).toEqual([false, false, false, false, true, false, false]);
  });

  it('a few changes spread out are a person, not a loop', () => {
    const count = flipCounter(4, 2000);
    expect([0, 1500, 3000, 4500, 6000, 7500, 9000].some((t) => count(t))).toBe(false);
  });
});
