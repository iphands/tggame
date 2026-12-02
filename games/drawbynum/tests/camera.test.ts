import { describe, expect, it } from 'vitest';
import { FIT_PAD, MAX_CELL, cellAt, centredOn, clampView, fit, toCellX, toCellY, zoomAbout } from '../shared/src/camera';

describe('the camera', () => {
  it('fits the whole picture, centred, with a margin', () => {
    const v = fit(16, 16, 400, 600);
    expect(v.k).toBeCloseTo((400 - FIT_PAD * 2) / 16);
    expect(toCellX(v, 200)).toBeCloseTo(8);
    expect(toCellY(v, 300)).toBeCloseTo(8);
    expect(cellAt(v, 16, 16, FIT_PAD + 1, 300)).toBe(8 * 16);
  });

  it('finds the cell under a point at any zoom, and nothing off the picture', () => {
    for (const k of [3, 10, 37.5, 72]) {
      const v = { x: 2.25, y: -1.5, k };
      expect(cellAt(v, 10, 10, (5.5 - v.x) * k, (7.5 - v.y) * k)).toBe(7 * 10 + 5);
      expect(cellAt(v, 10, 10, (10.01 - v.x) * k, (7.5 - v.y) * k)).toBe(-1);
      expect(cellAt(v, 10, 10, (5.5 - v.x) * k, (-0.01 - v.y) * k)).toBe(-1);
    }
  });

  it('zooms about a point without moving what is under it', () => {
    const v = { x: 3, y: 4, k: 10 };
    const z = zoomAbout(v, 120, 80, 25);
    expect(z.k).toBe(25);
    expect(toCellX(z, 120)).toBeCloseTo(toCellX(v, 120));
    expect(toCellY(z, 80)).toBeCloseTo(toCellY(v, 80));
  });

  it('centres on a cell', () => {
    const v = centredOn(5.5, 7.5, 20, 300, 500);
    expect(cellAt(v, 10, 10, 150, 250)).toBe(7 * 10 + 5);
  });

  it('never zooms out past the fit or in past the biggest cell', () => {
    const base = fit(32, 24, 400, 600);
    expect(clampView({ x: 0, y: 0, k: 0.1 }, 32, 24, 400, 600)).toEqual(base);
    expect(clampView({ x: 0, y: 0, k: 999 }, 32, 24, 400, 600).k).toBe(MAX_CELL);
  });

  it('keeps a zoomed picture from being dragged off the screen', () => {
    const k = 40;
    const far = clampView({ x: 500, y: 500, k }, 32, 24, 400, 600);
    // the right and bottom edges of the picture sit a margin inside the screen
    expect((32 - far.x) * k).toBeCloseTo(400 - FIT_PAD);
    expect((24 - far.y) * k).toBeCloseTo(600 - FIT_PAD);
    const near = clampView({ x: -500, y: -500, k }, 32, 24, 400, 600);
    expect(-near.x * k).toBeCloseTo(FIT_PAD);
    expect(-near.y * k).toBeCloseTo(FIT_PAD);
  });

  it('centres an axis the picture does not fill', () => {
    // wide picture on a tall screen: fits across, floats in the middle down
    const v = clampView({ x: 0, y: 77, k: 10 }, 32, 8, 400, 600);
    expect(toCellY(v, 300)).toBeCloseTo(4);
  });
});
