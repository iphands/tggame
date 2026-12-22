import { describe, expect, it } from 'vitest';
import { areaAt, gapAt, MAX_GAP } from '../src/party/draw/gap.js';

const W = 400;
const H = 300;

/** A page of bare paper to draw closed pixels on. */
function sheet() {
  const open = new Uint8Array(W * H).fill(1);
  const dot = (x: number, y: number, v = 0) => {
    if (x >= 0 && y >= 0 && x < W && y < H) open[y * W + x] = v;
  };
  const rect = (x0: number, y0: number, x1: number, y1: number, v = 0) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) dot(x, y, v);
  };
  /** A box outline 4 thick whose clear inside runs from `x0, y0` to `x1, y1`. */
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    rect(x0 - 4, y0 - 4, x1 + 4, y0 - 1);
    rect(x0 - 4, y1 + 1, x1 + 4, y1 + 4);
    rect(x0 - 4, y0, x0 - 1, y1);
    rect(x1 + 1, y0, x1 + 4, y1);
  };
  const ring = (cx: number, cy: number, r: number) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(Math.hypot(x - cx, y - cy) - r) <= 2) dot(x, y);
  };
  return { open, rect, box, ring };
}

const at = (mask: Uint8Array, x: number, y: number) => mask[y * W + x];
const size = (mask: Uint8Array) => mask.reduce((n, v) => n + v, 0);
const gap = (open: Uint8Array, x: number, y: number, paper = true) => gapAt(open, W, H, x, y, paper);
const area = (open: Uint8Array, x: number, y: number, g: number) => areaAt(open, W, H, x, y, g);

describe('gapAt', () => {
  it('leaves a closed shape alone', () => {
    const s = sheet();
    s.box(100, 100, 199, 179);
    expect(gap(s.open, 150, 140)).toBe(0);
  });

  it.each([1, 3, 6, 10, 15, 20])('closes a gap of %i in a box, and the colour stays in', (n) => {
    const s = sheet();
    s.box(100, 100, 199, 179);
    s.rect(196, 130, 203, 129 + n, 1);
    const g = gap(s.open, 150, 140);
    expect(g).toBeGreaterThan(n);
    expect(g).toBeLessThanOrEqual(MAX_GAP);
    const got = area(s.open, 150, 140, g);
    expect(at(got, 250, 140)).toBe(0);
    // the whole room, corners too, and no more than the thickness of the line beyond it
    for (const [x, y] of [[100, 100], [199, 100], [100, 179], [199, 179]]) expect(at(got, x, y)).toBe(1);
    expect(size(got)).toBeGreaterThanOrEqual(100 * 80);
    expect(size(got)).toBeLessThanOrEqual(100 * 80 + 4 * n);
  });

  it('works on a round shape, tapped right beside its line', () => {
    const s = sheet();
    s.ring(200, 150, 80);
    s.rect(270, 144, 290, 155, 1);
    const g = gap(s.open, 123, 150);
    expect(g).toBeGreaterThan(12);
    const got = area(s.open, 123, 150, g);
    expect(at(got, 123, 150)).toBe(1);
    expect(at(got, 200, 150)).toBe(1);
    expect(at(got, 300, 150)).toBe(0);
  });

  it('takes an opening wider than the widest gap for one that was meant', () => {
    const s = sheet();
    s.box(100, 100, 199, 179);
    s.rect(196, 110, 203, 109 + MAX_GAP + 8, 1);
    expect(gap(s.open, 150, 140)).toBe(0);
  });

  it('fills the background as ever, whatever is open to it', () => {
    const s = sheet();
    s.box(100, 100, 199, 179);
    s.rect(196, 130, 203, 139, 1);
    expect(gap(s.open, 20, 20)).toBe(0);
    expect(gap(sheet().open, 200, 150)).toBe(0);
  });

  it('keeps the sky off the ground when the horizon has a gap or stops short of the edge', () => {
    const s = sheet();
    s.rect(0, 200, 388, 203);
    s.rect(100, 200, 107, 203, 1);
    const g = gap(s.open, 200, 50);
    expect(g).toBeGreaterThan(8);
    const sky = area(s.open, 200, 50, g);
    expect(at(sky, 0, 0)).toBe(1);
    expect(at(sky, 200, 250)).toBe(0);
    expect(at(area(s.open, 200, 250, gap(s.open, 200, 250)), 200, 50)).toBe(0);
  });

  it('does not cut up a wobbly road', () => {
    for (let width = 12; width <= 50; width++) {
      const s = sheet();
      s.rect(0, 0, W - 1, H - 1);
      for (let x = 0; x < W; x++) {
        const wobble = Math.round(3 * Math.sin(x / 13));
        s.rect(x, 150 - wobble, x, 150 + width + Math.round(2 * Math.cos(x / 7)), 1);
      }
      expect(gap(s.open, 200, 153), `a road ${width} wide`).toBe(0);
    }
  });

  it('keeps an eye open to its face apart from it, but not the two halves of an hourglass', () => {
    const face = sheet();
    face.box(50, 50, 349, 249);
    face.box(150, 100, 189, 139);
    face.rect(188, 115, 195, 122, 1);
    expect(gap(face.open, 170, 120)).toBeGreaterThan(8);

    const glass = sheet();
    glass.box(50, 50, 349, 249);
    glass.rect(198, 50, 201, 249);
    glass.rect(198, 140, 201, 147, 1);
    expect(gap(glass.open, 100, 150)).toBe(0);
  });

  it('on ink, only counts what gets to the side of the page', () => {
    const s = sheet();
    s.rect(0, 0, W - 1, H - 1);
    s.rect(100, 100, 139, 139, 1); // a blob on the end of a line
    s.rect(140, 118, 300, 121, 1);
    s.rect(300, 60, 303, 240, 1);
    s.rect(200, 20, 390, 59, 1);
    expect(gap(s.open, 120, 120, false)).toBe(0);
  });
});

describe('areaAt', () => {
  it('goes everywhere a pixel can when nothing is to be closed', () => {
    const s = sheet();
    s.box(100, 100, 199, 179);
    s.rect(196, 130, 203, 130, 1);
    expect(at(area(s.open, 150, 140, 0), 20, 20)).toBe(1);
  });

  it('falls back to that where no ball fits', () => {
    const s = sheet();
    s.rect(0, 0, W - 1, H - 1);
    s.rect(100, 100, 200, 102, 1);
    expect(size(area(s.open, 150, 101, MAX_GAP))).toBe(101 * 3);
  });

  it('meets the outside in the gap: nothing is left bare between the two', () => {
    const s = sheet();
    s.box(100, 100, 199, 179);
    s.rect(196, 130, 203, 141, 1);
    const inside = area(s.open, 150, 140, 14);
    const outside = area(s.open, 300, 140, 14);
    for (let p = 0; p < W * H; p++) expect(inside[p] + outside[p]).toBe(s.open[p]);
  });
});
