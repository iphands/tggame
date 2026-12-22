import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXACT, fillWidth, flood, isFill, newCanon, stamp, type Canon } from '../src/party/draw/fill.js';
import { INK, PAGE_H, PAGE_W, type Stroke } from '../src/party/draw/kit.js';

// The fill colour every test floods with: INK[6], sky blue.
const N = parseInt(INK[6].slice(1), 16);
const FILL = [(N >> 16) & 255, (N >> 8) & 255, N & 255];
const fillOf = (x: number, y: number): Stroke => ({ c: 6, w: 5, p: [x, y], f: 1 });

/** A page-sized buffer standing in for the drawing context flood reads and writes. */
function fakeCanon(paint?: (data: Uint8ClampedArray) => void) {
  const data = new Uint8ClampedArray(PAGE_W * PAGE_H * 4);
  paint?.(data);
  const puts: Uint8ClampedArray[] = [];
  const canon = {
    getImageData: () => ({ data, width: PAGE_W, height: PAGE_H }),
    putImageData: (img: { data: Uint8ClampedArray }) => void puts.push(img.data),
  };
  return { canon: canon as unknown as Canon, data, puts };
}

/** Stands in for the page's `document`: canvases with a 2D context that keeps what it is given. */
function stubDocument() {
  const canvases: { width: number; height: number }[] = [];
  const patches: { width: number; height: number; data: Uint8ClampedArray }[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const canvas = { width: 0, height: 0 };
      canvases.push(canvas);
      canvas.getContext = () => ({
        createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (img: { width: number; height: number; data: Uint8ClampedArray }) => void patches.push(img),
      });
      return canvas;
    },
  });
  return { canvases, patches };
}

/** Paints an opaque rectangle of `hex` into the buffer. */
function paintRect(data: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number, hex: string): void {
  const n = parseInt(hex.slice(1), 16);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = (y * PAGE_W + x) * 4;
      data[i] = (n >> 16) & 255;
      data[i + 1] = (n >> 8) & 255;
      data[i + 2] = n & 255;
      data[i + 3] = 255;
    }
}

const px = (data: Uint8ClampedArray, x: number, y: number): number[] => {
  const i = (y * PAGE_W + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
};

afterEach(() => vi.unstubAllGlobals());

describe('isFill', () => {
  it('is the stroke that marks a bucket fill', () => {
    expect(isFill({ c: 0, w: 5, p: [10, 20], f: 1 })).toBe(true);
    expect(isFill({ c: 0, w: 5, p: [10, 20] })).toBe(false);
  });
});

describe('newCanon', () => {
  it('is the page at one pixel per page unit', () => {
    const { canvases } = stubDocument();
    newCanon();
    expect(canvases[0].width).toBe(PAGE_W);
    expect(canvases[0].height).toBe(PAGE_H);
  });
});

describe('flood', () => {
  it('a tap on bare paper floods the whole page from underneath', () => {
    const { canon, data } = fakeCanon();
    const { patches } = stubDocument();
    const patch = flood(canon, fillOf(500, 375));
    expect(patch?.under).toBe(true);
    for (const [x, y] of [[0, 0], [PAGE_W - 1, 0], [0, PAGE_H - 1], [PAGE_W - 1, PAGE_H - 1], [500, 375]])
      expect(px(data, x, y)).toEqual([...FILL, 255]);
    // the patch is the same area, and canon was told to take the change back
    expect(patches).toHaveLength(1);
    expect(px(patches[0].data, 500, 375)).toEqual([...FILL, 255]);
  });

  it('a tap on a spot that is already that colour does nothing', () => {
    const { canon } = fakeCanon((d) => paintRect(d, 490, 370, 510, 380, INK[6]));
    expect(flood(canon, fillOf(500, 375))).toBeNull();
  });

  it('an area walled off takes only its own fill, walls and all beyond untouched', () => {
    const ink = INK[0];
    const { canon, data } = fakeCanon((d) => {
      paintRect(d, 100, 100, 160, 103, ink); // top
      paintRect(d, 100, 137, 160, 140, ink); // bottom
      paintRect(d, 100, 100, 103, 140, ink); // left
      paintRect(d, 157, 100, 160, 140, ink); // right
    });
    stubDocument();
    const patch = flood(canon, fillOf(130, 120)); // the room between the walls
    expect(patch?.under).toBe(true);
    expect(px(data, 130, 120)).toEqual([...FILL, 255]); // the room took the fill
    expect(px(data, 103, 120)).toEqual([31, 36, 64, 255]); // the wall it touched stayed ink
    expect(px(data, 100, 120)).toEqual([31, 36, 64, 255]); // and the wall's far side
    expect(px(data, 90, 120)).toEqual([0, 0, 0, 0]); // beyond it, bare paper is still bare
  });

  it('a tap on an inked spot replaces that colour and grows the area by a pixel', () => {
    const { canon, data } = fakeCanon((d) => paintRect(d, 500, 300, 505, 305, '#e63946')); // a 6x6 red block
    stubDocument();
    const patch = flood(canon, fillOf(502, 302));
    expect(patch?.under).toBe(false);
    expect(px(data, 502, 302)).toEqual([...FILL, 255]); // the spot itself
    expect(px(data, 499, 302)).toEqual([...FILL, 255]); // the rim: one pixel out, so no pale seam is left
    expect(px(data, 498, 302)).toEqual([0, 0, 0, 0]); // and no further than that
  });
});

describe('fillWidth', () => {
  /** A room of 100..199 by 100..179 with a gap of ten in its right wall. */
  const leaky = (d: Uint8ClampedArray) => {
    paintRect(d, 95, 95, 204, 99, INK[0]);
    paintRect(d, 95, 180, 204, 184, INK[0]);
    paintRect(d, 95, 95, 99, 184, INK[0]);
    paintRect(d, 200, 95, 204, 134, INK[0]);
    paintRect(d, 200, 145, 204, 184, INK[0]);
  };

  it('closes the gap a fill would leak through, and the fill then stays in', () => {
    const { canon, data } = fakeCanon(leaky);
    stubDocument();
    const w = fillWidth(canon, 150, 140);
    expect(w).toBeGreaterThan(10);
    flood(canon, { ...fillOf(150, 140), w });
    expect(px(data, 100, 100)).toEqual([...FILL, 255]);
    expect(px(data, 215, 140)).toEqual([0, 0, 0, 0]);
  });

  it('does the same on a page already filled with another colour', () => {
    const { canon, data } = fakeCanon((d) => {
      paintRect(d, 0, 0, PAGE_W - 1, PAGE_H - 1, INK[3]);
      leaky(d);
    });
    stubDocument();
    const before = px(data, 215, 140);
    flood(canon, { ...fillOf(150, 140), w: fillWidth(canon, 150, 140) });
    expect(px(data, 150, 140)).toEqual([...FILL, 255]);
    expect(px(data, 215, 140)).toEqual(before);
  });

  it('is the plain width when there is nothing to close, and that width closes nothing', () => {
    expect(fillWidth(fakeCanon().canon, 500, 375)).toBe(EXACT);
    const { canon, data } = fakeCanon(leaky);
    stubDocument();
    flood(canon, { ...fillOf(150, 140), w: EXACT });
    expect(px(data, 800, 600)).toEqual([...FILL, 255]); // a drawing from before looks as it did
  });
});

describe('stamp', () => {
  /** The page a patch is stamped on: it keeps the composite mode and the draw call. */
  function fakeTarget() {
    const ops: string[] = [];
    let drawn: number[] = [];
    let composite = '';
    const ctx = {
      save: () => ops.push('save'),
      restore: () => ops.push('restore'),
      set globalCompositeOperation(v: string) {
        composite = v;
      },
      get globalCompositeOperation() {
        return composite;
      },
      imageSmoothingEnabled: false,
      drawImage: (_img: unknown, _x: number, _y: number, w: number, h: number) => {
        drawn = [w, h];
        ops.push('draw');
      },
    };
    return {
      ctx: ctx as unknown as CanvasRenderingContext2D,
      ops,
      drawn: () => drawn,
      composite: () => composite,
    };
  }

  it('lays the patch over the page when the fill sat on ink', () => {
    const t = fakeTarget();
    stamp(t.ctx, { image: {} as HTMLCanvasElement, under: false }, 2);
    expect(t.composite()).toBe('source-over');
    expect(t.drawn()).toEqual([PAGE_W * 2, PAGE_H * 2]);
    expect(t.ops).toEqual(['save', 'draw', 'restore']);
  });

  it('lays it under the ink when the flood came from bare paper', () => {
    const t = fakeTarget();
    stamp(t.ctx, { image: {} as HTMLCanvasElement, under: true }, 1);
    expect(t.composite()).toBe('destination-over');
    expect(t.drawn()).toEqual([PAGE_W, PAGE_H]);
  });
});
