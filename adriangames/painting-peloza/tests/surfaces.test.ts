import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LENGTH, DEFAULT_SHAPE, LENGTHS, SHAPES,
  nailBounds, nailPath, nailPoint,
} from '../shared/src/nails';
import { findPlate, PLATES } from '../shared/src/surfaces';

describe('plates', () => {
  it('has a left and a right hand, five nails each, with stable original artwork', () => {
    expect(PLATES.map((p) => p.id)).toEqual(['nails-left', 'nails-right']);
    for (const plate of PLATES) {
      expect(plate.nails).toHaveLength(5);
      expect(new Set(plate.nails.map((n) => n.id)).size).toBe(5);
      expect(plate.image).toMatch(/^\.\/plates\/.+\.png$/);
      expect(plate.cleanImage).toMatch(/^\.\/plates\/.+\.png$/);
      expect(plate.glossImage).toMatch(/^\.\/plates\/.+\.png$/);
      expect(plate.maskTemplate).toContain('{nail}');
      expect(plate.w).toBe(864);
      expect(plate.h).toBe(1536);
      for (const nail of plate.nails) {
        expect(nail.centre[0]).toBeGreaterThanOrEqual(0);
        expect(nail.centre[0]).toBeLessThanOrEqual(plate.w);
        expect(nail.centre[1]).toBeGreaterThanOrEqual(0);
        expect(nail.centre[1]).toBeLessThanOrEqual(plate.h);
        expect(nail.geometry.width).toBeGreaterThan(0);
        expect(nail.geometry.length).toBeGreaterThan(0);
        expect(nail.contour).toMatch(/^M[\d.\sCLZ-]+Z$/);
      }
    }
  });

  it('mirrors the right hand without changing the hand picture', () => {
    const left = findPlate('nails-left');
    const right = findPlate('nails-right');
    expect(left).not.toBeNull();
    expect(right).not.toBeNull();
    expect(right!.image).toBe('./plates/right.png');
    for (let i = 0; i < 5; i++) {
      const l = left!.nails[i];
      const r = right!.nails[i];
      expect(r.id).toBe(l.id);
      expect(r.centre[0]).toBe(864 - l.centre[0]);
      expect(r.centre[1]).toBe(l.centre[1]);
      expect(r.geometry.cuticle[0]).toBe(864 - l.geometry.cuticle[0]);
      expect(r.geometry.cuticle[1]).toBe(l.geometry.cuticle[1]);
      expect(r.geometry.angle).toBe(180 - l.geometry.angle);
      expect(r.geometry.flipX).toBe(true);
      expect(l.geometry.flipX).toBe(false);
      const lNums = l.contour.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      const rNums = r.contour.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      expect(lNums.length).toBe(rNums.length);
      for (let k = 0; k < lNums.length; k += 2) {
        expect(rNums[k]).toBeCloseTo(864 - lNums[k]);
        expect(rNums[k + 1]).toBeCloseTo(lNums[k + 1]);
      }
    }
  });
});

describe('selectable nail geometry', () => {
  it('offers four shapes and three lengths with almond/medium defaults', () => {
    expect(SHAPES.map((s) => s.id)).toEqual(['almond', 'square', 'oval', 'stiletto']);
    expect(LENGTHS.map((l) => l.id)).toEqual(['short', 'medium', 'long']);
    expect(DEFAULT_SHAPE).toBe('almond');
    expect(DEFAULT_LENGTH).toBe('medium');
  });

  it('keeps the cuticle fixed while the tip moves for each length', () => {
    const plate = findPlate('nails-left')!;
    for (const nail of plate.nails) {
      const g = nail.geometry;
      for (const length of LENGTHS) {
        expect(nailPoint(g, 0, 0)).toEqual(g.cuticle);
        const scale = length.scale;
        const tip = nailPoint(g, 0, g.length * scale);
        expect(Math.hypot(tip[0] - g.cuticle[0], tip[1] - g.cuticle[1])).toBeCloseTo(g.length * scale);
      }
      const shortTip = nailPoint(g, 0, g.length * LENGTHS[0].scale);
      const longTip = nailPoint(g, 0, g.length * LENGTHS[2].scale);
      expect(Math.hypot(longTip[0] - g.cuticle[0], longTip[1] - g.cuticle[1]))
        .toBeGreaterThan(Math.hypot(shortTip[0] - g.cuticle[0], shortTip[1] - g.cuticle[1]));
    }
  });

  it('creates a non-empty bounded path for every shape and length on both hands', () => {
    for (const plate of PLATES) {
      for (const nail of plate.nails) {
        for (const shape of SHAPES) {
          for (const length of LENGTHS) {
            const commands = nailPath(nail.geometry, shape.id, length.id);
            expect(commands.length).toBeGreaterThan(0);
            expect(commands.at(-1)?.kind).toBe('close');
            const [x0, y0, x1, y1] = nailBounds(nail.geometry, shape.id, length.id);
            expect(x1).toBeGreaterThan(x0);
            expect(y1).toBeGreaterThan(y0);
            expect(x0).toBeGreaterThanOrEqual(-100);
            expect(y0).toBeGreaterThanOrEqual(-100);
            expect(x1).toBeLessThan(plate.w + 100);
            expect(y1).toBeLessThan(plate.h + 100);
          }
        }
      }
    }
  });

  it('mirrors local nail points on the right hand', () => {
    const left = findPlate('nails-left')!;
    const right = findPlate('nails-right')!;
    for (let i = 0; i < left.nails.length; i++) {
      const l = left.nails[i].geometry;
      const r = right.nails[i].geometry;
      for (const [x, y] of [[0, 0], [10, 20], [-10, 40]] as const) {
        const lp = nailPoint(l, x, y);
        const rp = nailPoint(r, x, y);
        expect(rp[0]).toBeCloseTo(864 - lp[0]);
        expect(rp[1]).toBeCloseTo(lp[1]);
      }
    }
  });
});
