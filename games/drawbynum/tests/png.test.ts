import { afterEach, describe, expect, it, vi } from 'vitest';
import { cellsImage, lightness, rgbOf } from '../client/src/png';
import { fill, newProgress } from '../shared/src/progress';
import type { Puzzle } from '../shared/src/puzzle';

const tiny: Puzzle = {
  id: 'tiny',
  title: 'Tiny',
  w: 2,
  h: 2,
  palette: ['#ff0000', '#00ff00'],
  cells: Uint8Array.from([1, 2, 0, 1]),
};

afterEach(() => vi.unstubAllGlobals());

/** The page's `ImageData`, which node has none of. */
function stubImageData(): void {
  vi.stubGlobal(
    'ImageData',
    class {
      width: number;
      height: number;
      data: Uint8ClampedArray;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
        this.data = new Uint8ClampedArray(w * h * 4);
      }
    },
  );
}

const px = (data: Uint8ClampedArray, i: number): number[] => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]];

describe('rgbOf and lightness', () => {
  it('reads a colour off its hex', () => {
    expect(rgbOf('#ff8c00')).toEqual([255, 140, 0]);
    expect(rgbOf('#000000')).toEqual([0, 0, 0]);
    expect(rgbOf('#ffffff')).toEqual([255, 255, 255]);
  });

  it('weighs a colour by how light it looks', () => {
    expect(lightness('#000000')).toBe(0);
    expect(lightness('#ffffff')).toBeCloseTo(1, 6);
    expect(lightness('#ff0000')).toBeCloseTo(0.299, 6);
  });
});

describe('cellsImage', () => {
  it('shows every ask as its colour when there is no progress yet', () => {
    stubImageData();
    const img = cellsImage(tiny);
    expect(px(img.data, 0)).toEqual([255, 0, 0, 255]); // asks for red
    expect(px(img.data, 1)).toEqual([0, 255, 0, 255]); // asks for green
    expect(px(img.data, 2)).toEqual([0, 0, 0, 0]); // empty: nothing at all
    expect(px(img.data, 3)).toEqual([255, 0, 0, 255]);
  });

  it('pales the asks a progress has not done yet', () => {
    stubImageData();
    const pr = newProgress(tiny);
    expect(fill(tiny, pr, 1, 2)).toBe(true); // the green ask is done
    const img = cellsImage(tiny, pr);
    expect(px(img.data, 1)).toEqual([0, 255, 0, 255]); // done: its colour
    const pale = Math.round(208 + lightness('#ff0000') * 40);
    expect(px(img.data, 3)).toEqual([pale, pale, pale, 255]); // not done: a pale grey of it
    expect(px(img.data, 2)).toEqual([0, 0, 0, 0]); // empty stays empty whatever the progress says
  });
});
