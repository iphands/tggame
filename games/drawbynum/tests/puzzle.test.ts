import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '../shared/src/catalogue';
import { MAX_COLOURS, MAX_SIDE, counts, decodePuzzle, encodePuzzle, parseArt } from '../shared/src/puzzle';
import { decodeProgress, encodeProgress, fill, isDone, isFilled, newProgress, nextColour } from '../shared/src/progress';
import { nearest, patch } from '../shared/src/region';

const tiny = parseArt({
  id: 'tiny',
  title: 'Tiny',
  palette: { a: '#ff0000', b: '#00ff00' },
  rows: ['aab.', 'ab.a', '..aa'],
});

describe('parseArt', () => {
  it('numbers the colours in palette order and leaves dots empty', () => {
    expect(tiny.w).toBe(4);
    expect(tiny.h).toBe(3);
    expect([...tiny.cells]).toEqual([1, 1, 2, 0, 1, 2, 0, 1, 0, 0, 1, 1]);
    expect([...counts(tiny)]).toEqual([4, 6, 2]);
  });

  it('refuses a ragged row, a stray character and an unused colour', () => {
    expect(() => parseArt({ id: 'x', title: 'x', palette: { a: '#000000' }, rows: ['aa', 'a'] })).toThrow(/wide/);
    expect(() => parseArt({ id: 'x', title: 'x', palette: { a: '#000000' }, rows: ['az'] })).toThrow(/palette/);
    expect(() => parseArt({ id: 'x', title: 'x', palette: { a: '#000000', b: '#111111' }, rows: ['aa'] })).toThrow(/never used/);
  });
});

describe('the catalogue', () => {
  it('has unique ids and sane pictures', () => {
    expect(new Set(CATALOGUE.map((p) => p.id)).size).toBe(CATALOGUE.length);
    expect(CATALOGUE.length).toBeGreaterThanOrEqual(12);
    for (const p of CATALOGUE) {
      expect(p.w).toBeLessThanOrEqual(MAX_SIDE);
      expect(p.h).toBeLessThanOrEqual(MAX_SIDE);
      expect(p.palette.length).toBeLessThanOrEqual(MAX_COLOURS);
      expect(new Set(p.palette).size, p.id).toBe(p.palette.length);
      expect(newProgress(p).total, p.id).toBeGreaterThan(20);
    }
  });
});

describe('a custom puzzle in storage', () => {
  it('comes back as it went in', () => {
    const back = decodePuzzle(encodePuzzle(tiny))!;
    expect(back).toEqual(tiny);
  });

  it('is refused when it is not whole', () => {
    expect(decodePuzzle('nope')).toBeNull();
    expect(decodePuzzle('{}')).toBeNull();
    const raw = JSON.parse(encodePuzzle(tiny));
    expect(decodePuzzle(JSON.stringify({ ...raw, w: 5 }))).toBeNull();
    expect(decodePuzzle(JSON.stringify({ ...raw, palette: ['#ff0000'] }))).toBeNull();
    expect(decodePuzzle(JSON.stringify({ ...raw, palette: ['red', 'blue'] }))).toBeNull();
    expect(decodePuzzle(JSON.stringify({ ...raw, w: 4000, h: 4000 }))).toBeNull();
  });
});

describe('progress', () => {
  it('only takes the right colour, once, on a cell that can be coloured', () => {
    const pr = newProgress(tiny);
    expect(pr.total).toBe(8);
    expect(fill(tiny, pr, 0, 2)).toBe(false);
    expect(fill(tiny, pr, 3, 1)).toBe(false);
    expect(fill(tiny, pr, 3, 0)).toBe(false);
    expect(fill(tiny, pr, 99, 1)).toBe(false);
    expect(fill(tiny, pr, 0, 1)).toBe(true);
    expect(fill(tiny, pr, 0, 1)).toBe(false);
    expect(isFilled(pr, 0)).toBe(true);
    expect(pr.filled).toBe(1);
    expect(pr.left[1]).toBe(5);
  });

  it('is done when every cell that can be coloured is', () => {
    const pr = newProgress(tiny);
    tiny.cells.forEach((n, i) => {
      expect(isDone(pr)).toBe(false);
      if (n) fill(tiny, pr, i, n);
    });
    expect(isDone(pr)).toBe(true);
    expect(nextColour(pr, 1)).toBe(0);
  });

  it('moves on to the next colour with cells left, wrapping', () => {
    const pr = newProgress(tiny);
    expect(nextColour(pr, 2)).toBe(2);
    fill(tiny, pr, 2, 2);
    fill(tiny, pr, 5, 2);
    expect(nextColour(pr, 2)).toBe(1);
  });

  it('survives storage, and shrugs off rubbish', () => {
    const pr = newProgress(tiny);
    fill(tiny, pr, 0, 1);
    fill(tiny, pr, 5, 2);
    const back = decodeProgress(tiny, encodeProgress(pr));
    expect(back).toEqual(pr);
    expect(decodeProgress(tiny, null).filled).toBe(0);
    expect(decodeProgress(tiny, '!!!').filled).toBe(0);
    expect(decodeProgress(tiny, 'AAAAAAAAAAAA').filled).toBe(0);
    // every bit set: the empty cells and the bits past the end are dropped
    const all = decodeProgress(tiny, btoa('\xff\xff'));
    expect(all.filled).toBe(8);
    expect(isFilled(all, 3)).toBe(false);
  });
});

describe('the bucket', () => {
  it('fills the joined patch of one number and stops at the others', () => {
    const pr = newProgress(tiny);
    expect(patch(tiny, pr, 0).sort((a, b) => a - b)).toEqual([0, 1, 4]);
    expect(patch(tiny, pr, 11).sort((a, b) => a - b)).toEqual([7, 10, 11]);
    expect(patch(tiny, pr, 2)).toEqual([2]);
  });

  it('does not cross the edge of the picture onto the next row', () => {
    const p = parseArt({ id: 'e', title: 'e', palette: { a: '#000000', b: '#ffffff' }, rows: ['bba', 'abb'] });
    expect(patch(p, newProgress(p), 2)).toEqual([2]);
  });

  it('gives nothing for an empty or coloured cell, and skips coloured ones', () => {
    const pr = newProgress(tiny);
    expect(patch(tiny, pr, 3)).toEqual([]);
    expect(patch(tiny, pr, -1)).toEqual([]);
    fill(tiny, pr, 1, 1);
    expect(patch(tiny, pr, 1)).toEqual([]);
    expect(patch(tiny, pr, 0).sort((a, b) => a - b)).toEqual([0, 4]);
  });
});

describe('the hint', () => {
  it('finds the nearest cell still asking for the colour', () => {
    const pr = newProgress(tiny);
    expect(nearest(tiny, pr, 2, 3, 0)).toBe(2);
    expect(nearest(tiny, pr, 2, 1.5, 2.5)).toBe(5);
    fill(tiny, pr, 5, 2);
    expect(nearest(tiny, pr, 2, 1.5, 2.5)).toBe(2);
    fill(tiny, pr, 2, 2);
    expect(nearest(tiny, pr, 2, 0, 0)).toBe(-1);
  });
});
