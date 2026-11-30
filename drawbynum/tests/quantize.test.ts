import { describe, expect, it } from 'vitest';
import { seeded } from '@tggame/base/testing/seeded';
import { quantize } from '../shared/src/quantize';

/** `w * h` pixels from a rule that gives [r, g, b, a]. */
function image(w: number, h: number, at: (x: number, y: number) => number[]): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set(at(x, y), (y * w + x) * 4);
  return out;
}

describe('quantize', () => {
  it('keeps flat colours as they are, most used first', () => {
    const img = image(8, 8, (x, y) => (y < 5 ? [255, 0, 0, 255] : x < 4 ? [0, 0, 255, 255] : [255, 255, 255, 255]));
    const q = quantize(img, 8, 8, 8);
    expect(q.palette).toEqual(['#ff0000', '#0000ff', '#ffffff']);
    expect(q.cells[0]).toBe(1);
    expect(q.cells[5 * 8]).toBe(2);
    expect(q.cells[63]).toBe(3);
  });

  it('never gives more colours than asked, and numbers every solid pixel', () => {
    const rng = seeded(7);
    const noisy = image(40, 40, (x, y) => [x * 6 + rng() * 10, y * 6 + rng() * 10, 128 + rng() * 100, 255]);
    for (const max of [2, 8, 18, 24]) {
      const q = quantize(noisy, 40, 40, max);
      expect(q.palette.length).toBeLessThanOrEqual(max);
      expect(q.palette.length).toBeGreaterThan(1);
      expect(new Set(q.palette).size).toBe(q.palette.length);
      for (const c of q.cells) {
        expect(c).toBeGreaterThan(0);
        expect(c).toBeLessThanOrEqual(q.palette.length);
      }
      // every number is used
      expect(new Set(q.cells).size).toBe(q.palette.length);
    }
  });

  it('leaves see-through pixels empty', () => {
    const img = image(6, 6, (x) => (x < 2 ? [0, 0, 0, 0] : x < 4 ? [10, 200, 10, 127] : [10, 200, 10, 255]));
    const q = quantize(img, 6, 6, 4);
    expect(q.palette.length).toBe(1);
    expect([...q.cells.subarray(0, 6)]).toEqual([0, 0, 0, 0, 1, 1]);
    expect(quantize(image(3, 3, () => [1, 2, 3, 0]), 3, 3, 4)).toEqual({ palette: [], cells: new Uint8Array(9) });
  });

  it('folds colours nobody could tell apart into one', () => {
    const img = image(8, 8, (x) => (x < 4 ? [200, 30, 30, 255] : [203, 32, 31, 255]));
    expect(quantize(img, 8, 8, 8).palette.length).toBe(1);
  });

  it('takes a lone speck into the colour around it', () => {
    const img = image(9, 9, (x, y) => (x === 4 && y === 4 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    const q = quantize(img, 9, 9, 4);
    expect(q.palette).toEqual(['#ffffff']);
  });

  it('gives the same picture for the same pixels', () => {
    const rng = seeded(3);
    const img = image(32, 32, () => [rng() * 255, rng() * 255, rng() * 255, 255]);
    expect(quantize(img, 32, 32, 12)).toEqual(quantize(img, 32, 32, 12));
  });
});
