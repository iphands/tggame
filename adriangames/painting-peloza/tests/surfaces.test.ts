import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LENGTH, DEFAULT_SHAPE, LENGTHS, nailPoint, SHAPES } from '../shared/src/nails';
import { isOriginal, mirrorPath, nailArt, pathCentre, STYLE_PATCH, stylePictures } from '../shared/src/nailArt';
import { findPlate, PLATES } from '../shared/src/surfaces';

describe('plates', () => {
  it('has a left and a right hand, five nails each, with stable original artwork', () => {
    expect(PLATES.map((p) => p.id)).toEqual(['nails-left', 'nails-right']);
    for (const plate of PLATES) {
      expect(plate.nails).toHaveLength(5);
      expect(new Set(plate.nails.map((n) => n.id)).size).toBe(5);
      expect(plate.image).toMatch(/^\.\/plates\/.+\.png$/);
      expect(plate.glossImage).toMatch(/^\.\/plates\/.+\.png$/);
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

  const numbers = (path: string): [number, number][] => {
    const n = path.match(/-?[\d.]+/g)!.map(Number);
    return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
  };

  it('has painted nails and shine on disk for every style but the original', () => {
    for (const shape of SHAPES) {
      for (const length of LENGTHS) {
        const pictures = stylePictures(shape.id, length.id);
        expect(pictures === null).toBe(isOriginal(shape.id, length.id));
        for (const file of pictures ? [pictures.nails, pictures.gloss] : []) {
          expect(existsSync(`client/public/${file}`), file).toBe(true);
        }
      }
    }
  });

  it('has its own traced outline for every nail in every style, inside the painted patch', () => {
    const { x, y, side } = STYLE_PATCH;
    const plate = findPlate('nails-left')!;
    for (const nail of plate.nails) {
      const seen = new Set<string>();
      for (const shape of SHAPES) {
        for (const length of LENGTHS) {
          const art = nailArt(plate, nail, shape.id, length.id);
          seen.add(art.contour);
          expect(art.contour).toMatch(/^M[\d.\sCLZ-]+Z$/);
          for (const [px, py] of numbers(art.contour)) {
            expect(px).toBeGreaterThan(x);
            expect(px).toBeLessThan(x + side);
            expect(py).toBeGreaterThan(y);
            expect(py).toBeLessThan(y + side);
          }
          // The smile line lies on the nail, in its outer half.
          expect(art.smile[0]).toBeGreaterThan(art.tip * 0.4);
          expect(art.smile[0]).toBeLessThan(art.tip);
        }
      }
      expect(seen.size).toBe(SHAPES.length * LENGTHS.length);
    }
  });

  it('keeps the cuticle where it is while the tip grows with each length', () => {
    const plate = findPlate('nails-left')!;
    for (const nail of plate.nails) {
      const [cx, cy] = nail.geometry.cuticle;
      const start = (path: string): number => Math.min(...numbers(path).map(([px, py]) => Math.hypot(px - cx, py - cy)));
      for (const shape of SHAPES) {
        const arts = LENGTHS.map((l) => nailArt(plate, nail, shape.id, l.id));
        for (const art of arts) expect(Math.abs(start(art.contour) - start(nail.contour))).toBeLessThan(6);
        expect(arts[1].tip).toBeGreaterThan(arts[0].tip + 2);
        expect(arts[2].tip).toBeGreaterThan(arts[1].tip + 8);
      }
    }
  });

  it('mirrors every style onto the right hand', () => {
    const left = findPlate('nails-left')!, right = findPlate('nails-right')!;
    left.nails.forEach((nail, i) => {
      for (const shape of SHAPES) {
        for (const length of LENGTHS) {
          const l = nailArt(left, nail, shape.id, length.id);
          const r = nailArt(right, right.nails[i], shape.id, length.id);
          expect(r.tip).toBeCloseTo(l.tip);
          expect(r.smile).toEqual(l.smile);
          expect(pathCentre(r.contour)[0]).toBeCloseTo(864 - pathCentre(l.contour)[0], 0);
          expect(pathCentre(r.contour)[1]).toBeCloseTo(pathCentre(l.contour)[1], 0);
        }
      }
    });
    expect(mirrorPath('M10.5 20 L30 -4.5 Z', 864)).toBe('M853.5 20 L834 -4.5 Z');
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
