import { describe, expect, it } from 'vitest';
import { COUSIN_NAMES } from '../shared/src/constants';
import { cousinCell, flipFor } from '../client/src/cousins';
import type { Batch } from '@tggame/base/client/gl/batch';
import { SIGHT_R } from '../shared/src/constants';
import { fanInto } from '../client/src/gl/fan';
import { bakedLine } from '../client/src/scene';
import { COS, RAYS, SIN, sightReach } from '../client/src/sight';

describe('fanInto', () => {
  /** A batch that only writes down the corners it is given. */
  function catcher(): { batch: Batch; corners: number[][] } {
    const corners: number[][] = [];
    return { corners, batch: { corner: (...v: number[]) => void corners.push(v) } as unknown as Batch };
  }
  const rays = new Float32Array(RAYS);
  for (let i = 0; i < RAYS; i++) rays[i] = i % 90 < 30 ? 60 : SIGHT_R;

  it('lights nothing past the outline of what is in sight', () => {
    const { batch, corners } = catcher();
    fanInto(batch, 300, 200, rays, SIGHT_R, 0, 0.25, 0.75, 0.5, 1, 1, 1, 1);
    // a triangle a ray, each written as a quad with its last corner on its first
    expect(corners.length).toBe(RAYS * 4);
    for (let i = 0; i < RAYS; i++) {
      const [apex, a, b, back] = corners.slice(i * 4, i * 4 + 4);
      expect(apex.slice(0, 2)).toEqual([300, 200]);
      expect(back.slice(0, 2)).toEqual([300, 200]);
      const prev = (i + RAYS - 1) % RAYS;
      expect(a[0]).toBeCloseTo(300 + COS[prev] * sightReach(rays, prev), 3);
      expect(b[0]).toBeCloseTo(300 + COS[i] * sightReach(rays, i), 3);
      expect(b[1]).toBeCloseTo(200 + SIN[i] * sightReach(rays, i), 3);
      expect(Math.hypot(b[0] - 300, b[1] - 200)).toBeLessThanOrEqual(sightReach(rays, i) + 1e-3);
    }
  });

  it('runs along the strip of colour from where we stand to as far as the lamp shines, and no further', () => {
    const { batch, corners } = catcher();
    // a lamp that shines only half as far as the eye reaches
    fanInto(batch, 0, 0, rays, SIGHT_R / 2, 0, 0.25, 0.75, 0.5, 1, 1, 1, 1);
    for (const c of corners) {
      expect(c[2]).toBeGreaterThanOrEqual(0.25);
      expect(c[2]).toBeLessThanOrEqual(0.75 + 1e-6);
      expect(c[3]).toBe(0.5);
    }
    expect(corners[0][2]).toBe(0.25);
    // the open rays reach past the lamp: the end of the strip, not beyond it
    expect(corners[40 * 4 + 2][2]).toBeCloseTo(0.75);
    // a wall 60 away (and the light that spills into it) is part of the way along
    const near = corners[10 * 4 + 2][2];
    expect(near).toBeGreaterThan(0.25);
    expect(near).toBeLessThan(0.75);
  });

  it('fades to nothing a little way past the outline when asked to be soft: straight out from each edge, on the side away from us', () => {
    const { batch, corners } = catcher();
    fanInto(batch, 0, 0, rays, SIGHT_R, 4, 0, 1, 0.5, 0.2, 0.3, 0.4, 0);
    expect(corners.length).toBe(RAYS * 8);
    for (let i = 0; i < RAYS; i++) {
      const [a, b, outB, outA] = corners.slice(i * 8 + 4, i * 8 + 8);
      expect(a.slice(4)).toEqual([0.2, 0.3, 0.4, 0]);
      expect(outA.slice(4)).toEqual([0, 0, 0, 0]);
      expect(outB.slice(4)).toEqual([0, 0, 0, 0]);
      // four units from the edge, at right angles to it
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const ox = outA[0] - a[0];
      const oy = outA[1] - a[1];
      expect(Math.hypot(ox, oy)).toBeCloseTo(4, 3);
      expect(ex * ox + ey * oy).toBeCloseTo(0, 2);
      // and outwards: further from where we stand than the middle of the edge is (or level with it, along a shadow's edge)
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      expect(mx * ox + my * oy).toBeGreaterThanOrEqual(-1e-3);
    }
  });
});

describe('bakedLine', () => {
  it('says what was baked and how long it took', () => {
    expect(bakedLine(310.4, 41, 84.6)).toBe('baked house 310 ms · 41 sprites 85 ms');
    expect(bakedLine(0, 2, 3)).toBe('baked 2 sprites 3 ms');
  });

  it('says nothing when nothing was', () => {
    expect(bakedLine(0, 0, 0)).toBe('');
  });
});

describe('the Cousin sheet', () => {
  it('has a cell for every look, row by row', () => {
    expect(COUSIN_NAMES).toHaveLength(16);
    expect(cousinCell(0)).toEqual({ sx: 0, sy: 0 });
    expect(cousinCell(3)).toEqual({ sx: 192, sy: 0 });
    expect(cousinCell(4)).toEqual({ sx: 0, sy: 64 });
    expect(cousinCell(15)).toEqual({ sx: 192, sy: 192 });
  });
  it('turns a Cousin to face the way it runs, and keeps its side running straight up or down', () => {
    expect(flipFor(false, Math.PI)).toBe(true);
    expect(flipFor(true, 0)).toBe(false);
    expect(flipFor(true, Math.PI / 2)).toBe(true);
    expect(flipFor(false, -Math.PI / 2)).toBe(false);
    expect(flipFor(false, Math.PI / 2 + 0.1)).toBe(false);
  });
});
