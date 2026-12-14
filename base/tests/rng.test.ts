import { describe, expect, it } from 'vitest';
import { makeRng, pick, randRange } from '../src/shared/rng.js';

describe('makeRng', () => {
  it('the same seed gives the same line, and a different seed a different one', () => {
    const draw = (seed: number): number[] => {
      const rng = makeRng(seed);
      return Array.from({ length: 50 }, () => rng());
    };
    expect(draw(42)).toEqual(draw(42));
    expect(draw(42)).not.toEqual(draw(43));
  });

  it('stays in [0, 1) over a long run', () => {
    const rng = makeRng(7);
    for (let i = 0; i < 10_000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('spreads over the range rather than clumping in one corner of it', () => {
    const rng = makeRng(1);
    const bins = new Array<number>(10).fill(0);
    for (let i = 0; i < 10_000; i++) bins[Math.floor(rng() * 10)]++;
    for (const n of bins) expect(n).toBeGreaterThan(600); // 1000 each, give or take
  });
});

describe('randRange', () => {
  it('lands inside the range it was given', () => {
    const rng = makeRng(3);
    for (let i = 0; i < 1000; i++) {
      const v = randRange(rng, 5, 6);
      expect(v).toBeGreaterThanOrEqual(5);
      expect(v).toBeLessThan(6);
    }
  });

  it('is the same draw for the same seed', () => {
    expect(randRange(makeRng(9), -2, 7)).toBe(randRange(makeRng(9), -2, 7));
  });
});

describe('pick', () => {
  it('only ever gives what is on the list', () => {
    const rng = makeRng(11);
    const list = ['a', 'b', 'c'];
    for (let i = 0; i < 1000; i++) expect(list).toContain(pick(rng, list));
  });

  it('reaches every entry over enough draws', () => {
    const rng = makeRng(12);
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) seen.add(pick(rng, ['a', 'b', 'c']));
    expect(seen.size).toBe(3);
  });

  it('is the same draw for the same seed', () => {
    expect(pick(makeRng(9), [1, 2, 3])).toBe(pick(makeRng(9), [1, 2, 3]));
  });
});
