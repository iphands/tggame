import { describe, expect, it } from 'vitest';
import { findPlate, PLATES } from '../shared/src/surfaces';

describe('plates', () => {
  it('has a left and a right hand, five nails each, each with a mask', () => {
    expect(PLATES.map((p) => p.id)).toEqual(['nails-left', 'nails-right']);
    for (const plate of PLATES) {
      expect(plate.nails).toHaveLength(5);
      expect(new Set(plate.nails.map((n) => n.id)).size).toBe(5);
      expect(plate.image).toMatch(/^\.\/plates\/.+\.png$/);
      expect(plate.mask).toMatch(/^\.\/plates\/mask-.+\.png$/);
      expect(plate.w).toBe(864);
      expect(plate.h).toBe(1536);
      for (const nail of plate.nails) {
        expect(nail.centre[0]).toBeGreaterThanOrEqual(0);
        expect(nail.centre[0]).toBeLessThanOrEqual(plate.w);
        expect(nail.centre[1]).toBeGreaterThanOrEqual(0);
        expect(nail.centre[1]).toBeLessThanOrEqual(plate.h);
      }
    }
  });

  it('mirrors the right hand', () => {
    const left = findPlate('nails-left');
    const right = findPlate('nails-right');
    expect(left).not.toBeNull();
    expect(right).not.toBeNull();
    for (let i = 0; i < 5; i++) {
      expect(right!.nails[i].id).toBe(left!.nails[i].id);
      expect(right!.nails[i].centre[0]).toBe(864 - left!.nails[i].centre[0]);
      expect(right!.nails[i].centre[1]).toBe(left!.nails[i].centre[1]);
    }
  });
});
