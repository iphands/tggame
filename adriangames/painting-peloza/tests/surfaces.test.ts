import { describe, expect, it } from 'vitest';
import { findPlate, nailAt, PLATES } from '../shared/src/surfaces';

describe('plates', () => {
  it('has a left and a right hand, five nails each', () => {
    expect(PLATES.map((p) => p.id)).toEqual(['nails-left', 'nails-right']);
    for (const plate of PLATES) {
      expect(plate.nails).toHaveLength(5);
      expect(new Set(plate.nails.map((n) => n.id)).size).toBe(5);
      expect(plate.w).toBe(864);
      expect(plate.h).toBe(1536);
    }
  });

  it('keeps every nail inside the plate', () => {
    for (const plate of PLATES) {
      for (const nail of plate.nails) {
        expect(nail.points.length).toBeGreaterThanOrEqual(3);
        for (const [x, y] of nail.points) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(plate.w);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(plate.h);
        }
      }
    }
  });

  it('mirrors the right hand', () => {
    const left = findPlate('nails-left');
    const right = findPlate('nails-right');
    expect(left).not.toBeNull();
    expect(right).not.toBeNull();
    for (let i = 0; i < 5; i++) {
      const l = left!.nails[i];
      const r = right!.nails[i];
      expect(r.id).toBe(l.id);
      const lcx = l.points.reduce((a, p) => a + p[0], 0) / l.points.length;
      const rcx = r.points.reduce((a, p) => a + p[0], 0) / r.points.length;
      expect(Math.abs(lcx + rcx - 864)).toBeLessThan(1);
    }
  });

  it('finds a nail by its centre, and nothing off a nail', () => {
    const left = findPlate('nails-left')!;
    for (const nail of left.nails) {
      const cx = nail.points.reduce((a, p) => a + p[0], 0) / nail.points.length;
      const cy = nail.points.reduce((a, p) => a + p[1], 0) / nail.points.length;
      expect(nailAt(left, cx, cy)?.id).toBe(nail.id);
    }
    expect(nailAt(left, 100, 100)).toBeNull();
    expect(nailAt(left, 432, 1200)).toBeNull();
  });
});
