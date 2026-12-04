/**
 * What every cell of the floor holds, worked out from what the server has said: the blocks, the
 * rim, and each rider's line from corner to corner and on to their bike. It comes out the same as
 * the server's own grid, so our own bike can be stopped at what it would hit instead of being
 * drawn riding through it.
 */
import { WALL } from '../../shared/src/ride';

/** A rider's line, as far as it is known for sure. */
export type Laid = {
  /** Its place among the riders; cells of its line hold `idx + 1`. */
  idx: number;
  /** x, y pairs from the start through every corner (and, once it has crashed, the cell it ended in). */
  pts: number[];
  /** Still riding: the line runs on from the last corner to the bike. */
  alive: boolean;
  x: number;
  y: number;
  /** Erased: it holds no cells any more. */
  gone: boolean;
};

/** Mark the rim: `ring` cells in from every edge are wall. */
export function wallRim(occ: Uint8Array, w: number, h: number, ring: number): void {
  for (let k = 0; k < ring; k++) {
    for (let x = k; x < w - k; x++) {
      occ[k * w + x] = WALL;
      occ[(h - 1 - k) * w + x] = WALL;
    }
    for (let y = k; y < h - k; y++) {
      occ[y * w + k] = WALL;
      occ[y * w + w - 1 - k] = WALL;
    }
  }
}

/** Lay a straight run of line, ends included, leaving walls and other lines as they are. */
function run(occ: Uint8Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number, mark: number): void {
  const dx = Math.sign(x1 - x0);
  const dy = Math.sign(y1 - y0);
  // lines only ever run along the grid; anything else is a line we know too little of to lay
  if (dx !== 0 && dy !== 0) return;
  let x = x0;
  let y = y0;
  for (let n = Math.abs(x1 - x0) + Math.abs(y1 - y0); n >= 0; n--) {
    if (x >= 0 && y >= 0 && x < w && y < h && !occ[y * w + x]) occ[y * w + x] = mark;
    x += dx;
    y += dy;
  }
}

/**
 * Fill `out` with the floor as it stands. `solid` is the bare floor (blocks as `WALL`, everything
 * else 0), `ring` how far the rim has moved in.
 */
export function buildGrid(solid: Uint8Array, w: number, h: number, ring: number, lines: Iterable<Laid>, out: Uint8Array): Uint8Array {
  out.set(solid);
  wallRim(out, w, h, ring);
  for (const l of lines) {
    if (l.gone) continue;
    const mark = l.idx + 1;
    const n = l.pts.length;
    for (let i = 0; i + 3 < n; i += 2) run(out, w, h, l.pts[i], l.pts[i + 1], l.pts[i + 2], l.pts[i + 3], mark);
    if (n >= 2) run(out, w, h, l.pts[n - 2], l.pts[n - 1], l.alive ? l.x : l.pts[n - 2], l.alive ? l.y : l.pts[n - 1], mark);
  }
  return out;
}
