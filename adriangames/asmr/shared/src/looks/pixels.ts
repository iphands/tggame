/**
 * What the Pocket look is made of: a palette every picture is brought down to, falling sand, and a
 * bitmap alphabet. Pure numbers; `client/src/looks/pocket.ts` puts them on a screen.
 */
import type { Rng } from '@tggame/base/shared/rng';

/** The toy's whole paintbox, dark to light within each family. */
export const PALETTE: readonly string[] = [
  '#1a1633', '#33285c', '#4c4a9c', '#4f86d9', '#7fd0f0', '#d8f3ff',
  '#1f5c57', '#33a37a', '#8fe08a', '#7a2f4f', '#d94f74', '#ff8fb0',
  '#ffcbd8', '#a8592f', '#ee8a3a', '#ffc94d', '#fff0b0', '#ffffff',
  '#8e55c7', '#c99af2', '#5e5a78', '#a9a7c4',
];

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

/** For every colour (5 bits a channel), the place of the nearest one in `palette`. */
export function nearestTable(palette: readonly string[]): Uint8Array {
  const cols = palette.map(rgb);
  const table = new Uint8Array(32 * 32 * 32);
  for (let i = 0; i < table.length; i++) {
    const r = ((i >> 10) & 31) * 8.226;
    const g = ((i >> 5) & 31) * 8.226;
    const b = (i & 31) * 8.226;
    let best = Infinity;
    cols.forEach(([cr, cg, cb], k) => {
      const d = 2 * (r - cr) ** 2 + 4 * (g - cg) ** 2 + 3 * (b - cb) ** 2;
      if (d < best) {
        best = d;
        table[i] = k;
      }
    });
  }
  return table;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Bring an RGBA picture down to the palette, with a checker of the two nearest where it falls between. */
export function toPalette(px: Uint8ClampedArray, w: number, table: Uint8Array, palette: readonly string[], dither = 22): void {
  const cols = palette.map(rgb);
  for (let i = 0, k = 0; i < px.length; i += 4, k++) {
    const x = k % w;
    const y = (k / w) | 0;
    const d = ((BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * dither;
    const c = (v: number): number => {
      const n = v + d;
      return (n < 0 ? 0 : n > 255 ? 255 : n) >> 3;
    };
    const to = cols[table[(c(px[i]) << 10) | (c(px[i + 1]) << 5) | c(px[i + 2])]];
    px[i] = to[0];
    px[i + 1] = to[1];
    px[i + 2] = to[2];
    px[i + 3] = 255;
  }
}

/** Falling sand: a grid of cells, 0 for air and anything else a colour. */
export class SandBox {
  readonly cells: Uint8Array;
  private flip = false;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.cells = new Uint8Array(w * h);
  }

  /** Pour up to `n` grains of `colour` within `r` cells of a point; only air is filled. */
  pour(x: number, y: number, r: number, n: number, colour: number, rng: Rng): void {
    for (let i = 0; i < n; i++) {
      const px = Math.round(x + (rng() * 2 - 1) * r);
      const py = Math.round(y + (rng() * 2 - 1) * r);
      if (px < 0 || py < 0 || px >= this.w || py >= this.h) continue;
      const k = py * this.w + px;
      if (!this.cells[k]) this.cells[k] = colour;
    }
  }

  /** One step down: straight, or to a side that is free. No grain is ever lost here. */
  step(rng: Rng): void {
    const { w, h, cells } = this;
    this.flip = !this.flip;
    for (let y = h - 2; y >= 0; y--) {
      for (let n = 0; n < w; n++) {
        const x = this.flip ? n : w - 1 - n;
        const i = y * w + x;
        const c = cells[i];
        if (!c) continue;
        let to = -1;
        if (!cells[i + w]) to = i + w;
        else {
          const side = rng() < 0.5 ? -1 : 1;
          for (const s of [side, -side]) {
            const nx = x + s;
            if (nx >= 0 && nx < w && !cells[i + w + s] && !cells[i + s]) {
              to = i + w + s;
              break;
            }
          }
        }
        if (to >= 0) {
          cells[to] = c;
          cells[i] = 0;
        }
      }
    }
  }

  /** How full the box is, 0..1. */
  fill(): number {
    let n = 0;
    for (const c of this.cells) if (c) n++;
    return n / this.cells.length;
  }

  /** Let `share` of the bottom row run out, so a full box makes room by itself. */
  drain(share: number, rng: Rng): void {
    for (let i = this.cells.length - this.w; i < this.cells.length; i++) if (rng() < share) this.cells[i] = 0;
  }
}
