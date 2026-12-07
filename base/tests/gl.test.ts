import { describe, expect, it } from 'vitest';
import { ShelfPacker } from '../src/client/gl/atlas';
import { QUAD_FLOATS, clipTransform, writeQuad } from '../src/client/gl/batch';
import { softwareRenderer } from '../src/client/gl/context';
import { Mat2d } from '../src/client/gl/mat';
import { glAnswer } from '../src/client/gl/pref';

describe('clipTransform', () => {
  const to = (t: number[], x: number, y: number): [number, number] => [x * t[0] + t[2], y * t[1] + t[3]];

  it('takes a canvas corner to the same corner of clip space', () => {
    const t = clipTransform(1, 0, 0, 800, 600);
    expect(to(t, 0, 0)).toEqual([-1, 1]);
    expect(to(t, 800, 600)).toEqual([1, -1]);
  });

  it('agrees with what setTransform(k,0,0,k,tx,ty) would draw', () => {
    const k = 2.5;
    const tx = -120;
    const ty = 40;
    const t = clipTransform(k, tx, ty, 1000, 500);
    // world (100, 50) lands on canvas pixel (k*100+tx, k*50+ty) = (130, 165)
    const [cx, cy] = to(t, 100, 50);
    expect((cx + 1) * 500).toBeCloseTo(130);
    expect((1 - cy) * 250).toBeCloseTo(165);
  });
});

describe('writeQuad', () => {
  it('writes four corners, with the texture corners in order', () => {
    const out = new Float32Array(QUAD_FLOATS);
    const next = writeQuad(out, 0, 0, 0, 10, 0, 10, 20, 0, 20, 0.1, 0.2, 0.3, 0.4, 1, 0.5, 0.25, 1);
    expect(next).toBe(QUAD_FLOATS);
    const corner = (i: number): number[] => Array.from(out.subarray(i * 8, i * 8 + 4));
    const near = (a: number[], b: number[]): void => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]));
    near(corner(0), [0, 0, 0.1, 0.2]);
    near(corner(1), [10, 0, 0.3, 0.2]);
    near(corner(2), [10, 20, 0.3, 0.4]);
    near(corner(3), [0, 20, 0.1, 0.4]);
    expect(Array.from(out.subarray(28, 32))).toEqual([1, 0.5, 0.25, 1]);
  });
});

describe('ShelfPacker', () => {
  it('never lets two places overlap, and keeps the gap between them', () => {
    const p = new ShelfPacker(256, 2);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 60; i++) {
      const w = 8 + ((i * 37) % 40);
      const h = 8 + ((i * 53) % 30);
      const at = p.place(w, h);
      if (!at) break;
      placed.push({ ...at, w, h });
    }
    expect(placed.length).toBeGreaterThan(20);
    for (const a of placed) {
      expect(a.x).toBeGreaterThanOrEqual(2);
      expect(a.y).toBeGreaterThanOrEqual(2);
      expect(a.x + a.w).toBeLessThanOrEqual(254);
      expect(a.y + a.h).toBeLessThanOrEqual(254);
      for (const b of placed) {
        if (a === b) continue;
        const apart = a.x + a.w + 2 <= b.x || b.x + b.w + 2 <= a.x || a.y + a.h + 2 <= b.y || b.y + b.h + 2 <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  it('says no when full, and starts again after a reset', () => {
    const p = new ShelfPacker(64, 2);
    expect(p.place(100, 10)).toBeNull();
    let n = 0;
    while (p.place(20, 20)) n++;
    expect(n).toBe(4);
    p.reset();
    expect(p.place(20, 20)).toEqual({ x: 2, y: 2 });
  });
});

describe('Mat2d', () => {
  it('means what a canvas means by translate, scale and rotate, in the same order', () => {
    // squashed about its feet and leaning, as a hopping body is drawn
    const m = new Mat2d().translate(100, 50).translate(0, 15).scale(1.07, 1 / 1.07).rotate(0.09).translate(0, -15);
    // the same by hand: the innermost is done to the point first
    let [x, y] = [3, -4];
    y -= 15;
    [x, y] = [x * Math.cos(0.09) - y * Math.sin(0.09), x * Math.sin(0.09) + y * Math.cos(0.09)];
    [x, y] = [x * 1.07, y / 1.07];
    y += 15;
    [x, y] = [x + 100, y + 50];
    expect(m.x(3, -4)).toBeCloseTo(x);
    expect(m.y(3, -4)).toBeCloseTo(y);
  });

  it('scales about a point', () => {
    const m = new Mat2d().translate(10, 20).scale(2.2, 2.2).translate(-10, -20);
    expect(m.x(10, 20)).toBeCloseTo(10);
    expect(m.y(10, 20)).toBeCloseTo(20);
    expect(m.x(11, 20)).toBeCloseTo(12.2);
    expect(m.size()).toBeCloseTo(2.2);
  });

  it('copies and starts again', () => {
    const a = new Mat2d().translate(5, 6).rotate(1);
    const b = new Mat2d().copy(a);
    expect(b.x(1, 2)).toBeCloseTo(a.x(1, 2));
    b.identity();
    expect([b.x(1, 2), b.y(1, 2)]).toEqual([1, 2]);
    expect(a.x(0, 0)).toBeCloseTo(5);
  });
});

describe('glAnswer', () => {
  it('goes by the default on a screen that has never said', () => {
    expect(glAnswer(null, null, true)).toBe(true);
    expect(glAnswer(null, null, false)).toBe(false);
  });

  it('remembers a no as well as a yes, whatever the default', () => {
    expect(glAnswer('0', null, true)).toBe(false);
    expect(glAnswer('1', null, false)).toBe(true);
  });

  it('takes the address over what is remembered', () => {
    expect(glAnswer('0', '1', false)).toBe(true);
    expect(glAnswer('1', '0', true)).toBe(false);
    expect(glAnswer(null, 'force', false)).toBe(true);
  });
});

describe('softwareRenderer', () => {
  it('knows the CPU pretending to be a GPU by its name', () => {
    expect(softwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe(true);
    expect(softwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(softwareRenderer('Microsoft Basic Render Driver')).toBe(true);
  });

  it('lets a real one through, and one that will not say', () => {
    expect(softwareRenderer('Mali-450 MP')).toBe(false);
    expect(softwareRenderer('ANGLE (Apple, Apple M1, OpenGL 4.1)')).toBe(false);
    expect(softwareRenderer(' WebKit WebGL')).toBe(false);
  });
});
