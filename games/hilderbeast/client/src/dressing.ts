/**
 * How a map is dressed: what each floor is laid with, where the rugs and windows are, and how its
 * thin walls stand up. All of it is worked out from the map, once, and none of it is a rule: bodies
 * and sight go by `GameMap.walls` exactly as before. No canvas in here, so the tests can read it.
 */
import { TILE } from '../../shared/src/constants';
import type { GameMap } from '../../shared/src/map';

/**
 * How tall a wall stands, in world units. Its top is drawn where the wall really is, and its south
 * face hangs this far down the screen below it: so nothing is ever hidden behind a wall, and a body
 * to the south of one is simply drawn in front of its face.
 */
export const WALL_H = 14;

export type Mat = 'planks' | 'checker' | 'parquet' | 'flags' | 'tiles' | 'grass' | 'gravel' | 'carpet';
/** A window in an outside wall that faces north or west (the moon is that way): where it is and where its light starts. */
export type Win = { dir: 'n' | 'w'; x: number; y: number; edge: number };
/** The walls of one row of squares, standing up. */
export type WallRow = {
  /** The tops: the wall pieces themselves, `[x0, y0, x1, y1]`. */
  caps: number[][];
  /** The faces that show, `[x0, x1, top]`: the south sides with no wall against them, each hanging `WALL_H` down from `top`. */
  faces: number[][];
  /** The lines round the tops, `[x0, y0, x1, y1]`. */
  lines: number[][];
  windows: Win[];
};

export type Dressing = {
  /** The floor colour of each square, row by row; null for a wall square. */
  fcol: (string | null)[];
  /** For a wall square inside the house, the floor colour beside each of its quarters (left to right, top row first). */
  quart: ((string | null)[] | null)[];
  /** What each floor square is laid with. */
  mat: (Mat | null)[];
  /** 1 where a rug lies. */
  rug: Uint8Array;
  windows: Win[];
  rows: WallRow[];
};

/** What a room's floor is laid with, going by the house it is in and what the room is called. */
export function matOf(mapName: string, room: string, z: number): Mat {
  const n = room.toLowerCase();
  if (/hedge/i.test(mapName)) return /fountain|pond|pool|birdbath|sundial|statue/.test(n) ? 'flags' : 'grass';
  if (/cellars/i.test(mapName)) return z % 3 === 0 ? 'tiles' : 'flags';
  if (/kitchen|bar$|laundry|linen|lift|dining|candy|dodgems|pen|stalls|bait|greenhouse/.test(n)) return 'checker';
  if (/library|parlour|nursery|suite|ballroom|lobby|toy|mirrors|big top|carousel|trunk|tack|keeper/.test(n)) return 'carpet';
  if (/cellar|coal|porch|dock|slipway|jetty|tank|chimney|ghost|threshing|boot/.test(n)) return 'flags';
  return z % 2 ? 'parquet' : 'planks';
}

/** A number from 0 up to 1 that is always the same for the same two whole numbers: the grain in a board, which squares get a window. */
export function hash(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The parts of `a..b` that none of `covered` lies over. */
function gaps(a: number, b: number, covered: number[][]): number[][] {
  covered.sort((p, q) => p[0] - q[0]);
  const out: number[][] = [];
  let at = a;
  for (const [s, e] of covered) {
    if (s > at + 0.5) out.push([at, Math.min(s, b)]);
    at = Math.max(at, e);
  }
  if (at < b - 0.5) out.push([at, b]);
  return out;
}

/**
 * A square's wall pieces that run along axis `ax` (0 across, 1 down), taken together: how far they
 * reach along it, and how thick they are across it, as `[from, to, near, far]`. Null if none do.
 */
function across(pieces: number[][], ax: 0 | 1): number[] | null {
  const run = pieces.filter((p) => p[2 + ax] - p[ax] > p[3 - ax] - p[1 - ax]);
  if (!run.length) return null;
  return [Math.min(...run.map((p) => p[ax])), Math.max(...run.map((p) => p[2 + ax])), Math.min(...run.map((p) => p[1 - ax])), Math.max(...run.map((p) => p[3 - ax]))];
}

const NONE: number[][] = [];
const made = new WeakMap<GameMap, Dressing>();

export function dressingOf(map: GameMap): Dressing {
  let d = made.get(map);
  if (!d) {
    d = dress(map);
    made.set(map, d);
  }
  return d;
}

function dress(map: GameMap): Dressing {
  const { cols, lines } = map;
  const n = cols * lines;
  const garden = /hedge/i.test(map.name);
  const solid = (c: number, r: number): boolean => c < 0 || r < 0 || c >= cols || r >= lines || map.solid[r * cols + c] === 1;
  const hall = map.look.hall ?? map.look.floors[0];
  const roomMats = map.rooms.map((room, z) => matOf(map.name, room.name, z));
  const fcol: (string | null)[] = new Array(n).fill(null);
  const mat: (Mat | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (map.solid[i]) continue;
    const z = map.zone[i];
    fcol[i] = z >= 0 ? map.look.floors[z % map.look.floors.length] : hall;
    mat[i] = z >= 0 ? (roomMats[z] ?? 'planks') : garden ? 'gravel' : 'tiles';
  }
  const fc = (c: number, r: number): string | null => (c < 0 || r < 0 || c >= cols || r >= lines ? null : fcol[r * cols + c]);
  // a wall square is floor too, all but its bar: each quarter takes the floor beside it
  const quart: ((string | null)[] | null)[] = new Array(n).fill(null);
  for (let r = 0; r < lines; r++) {
    for (let c = 0; c < cols; c++) {
      if (!map.solid[r * cols + c]) continue;
      const q = [0, 1, 2, 3].map((k) => {
        const dx = k & 1 ? 1 : -1;
        const dy = k >> 1 ? 1 : -1;
        return fc(c + dx, r) ?? fc(c, r + dy) ?? fc(c + dx, r + dy);
      });
      if (q.some(Boolean)) quart[r * cols + c] = q;
    }
  }

  // a rug lies on the squares of a carpeted room that are a square clear of its walls,
  // and only where that is at least two squares each way: a strip one square wide is not a rug
  const wide = new Uint8Array(n);
  const rug = new Uint8Array(n);
  for (let r = 1; r < lines - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const i = r * cols + c;
      const z = map.zone[i];
      if (map.solid[i] || z < 0 || mat[i] !== 'carpet') continue;
      let inner = true;
      for (let dr = -1; dr <= 1 && inner; dr++) for (let dc = -1; dc <= 1; dc++) if (solid(c + dc, r + dr) || map.zone[(r + dr) * cols + c + dc] !== z) inner = false;
      if (inner) wide[i] = 1;
    }
  }
  for (let i = 0; i < n; i++) {
    if (!wide[i]) continue;
    for (const [dc, dr] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const j = i + dr * cols + dc;
      if (wide[j] && wide[j + 1] && wide[j + cols] && wide[j + cols + 1]) {
        rug[i] = 1;
        break;
      }
    }
  }

  const piecesAt = (c: number, r: number): number[][] => (c < 0 || r < 0 || c >= cols || r >= lines ? NONE : map.walls[r * cols + c]);
  const rows: WallRow[] = Array.from({ length: lines }, () => ({ caps: [], faces: [], lines: [], windows: [] }));

  // windows: in a wall with nothing but night on its north or west side and floor on the other. A garden has none, nor has a cellar.
  const windows: Win[] = [];
  if (!garden && !/cellars/i.test(map.name)) {
    const out = (c: number, r: number): boolean => c < 0 || r < 0 || c >= cols || r >= lines || (map.solid[r * cols + c] === 1 && piecesAt(c, r).length === 0);
    for (let r = 0; r < lines; r++) {
      for (let c = 0; c < cols; c++) {
        const ps = piecesAt(c, r);
        if (!ps.length) continue;
        let win: Win | null = null;
        if (out(c, r - 1) && !solid(c, r + 1) && hash(c, r) < 0.4 && hash(c - 1, r) >= 0.4) {
          const span = across(ps, 0);
          if (span && span[0] <= c * TILE + 0.5 && span[1] >= (c + 1) * TILE - 0.5) win = { dir: 'n', x: c * TILE + TILE / 2, y: (span[2] + span[3]) / 2, edge: span[3] };
        } else if (out(c - 1, r) && !solid(c + 1, r) && hash(c + 9, r + 3) < 0.4 && hash(c + 9, r + 2) >= 0.4) {
          const span = across(ps, 1);
          if (span && span[0] <= r * TILE + 0.5 && span[1] >= (r + 1) * TILE - 0.5) win = { dir: 'w', x: (span[2] + span[3]) / 2, y: r * TILE + TILE / 2, edge: span[3] };
        }
        if (win) {
          windows.push(win);
          rows[r].windows.push(win);
        }
      }
    }
  }

  // the walls standing up: each piece is a top; where nothing stands against a side, that side
  // gets a line, and on the south side a face as well
  const E = 0.6;
  for (let r = 0; r < lines; r++) {
    for (let c = 0; c < cols; c++) {
      for (const P of piecesAt(c, r)) {
        const S: number[][] = [];
        const N: number[][] = [];
        const East: number[][] = [];
        const West: number[][] = [];
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            for (const Q of piecesAt(c + dc, r + dr)) {
              if (Q === P) continue;
              const xs = [Math.max(P[0], Q[0]), Math.min(P[2], Q[2])];
              const ys = [Math.max(P[1], Q[1]), Math.min(P[3], Q[3])];
              if (xs[1] > xs[0]) {
                if (Q[1] <= P[3] + E && Q[3] > P[3] + E) S.push(xs);
                if (Q[3] >= P[1] - E && Q[1] < P[1] - E) N.push(xs);
              }
              if (ys[1] > ys[0]) {
                if (Q[0] <= P[2] + E && Q[2] > P[2] + E) East.push(ys);
                if (Q[2] >= P[0] - E && Q[0] < P[0] - E) West.push(ys);
              }
            }
          }
        }
        const row = rows[r];
        row.caps.push(P);
        for (const [a, b] of gaps(P[0], P[2], S)) {
          row.faces.push([a, b, P[3]]);
          row.lines.push([a, P[3], b, P[3]]);
        }
        for (const [a, b] of gaps(P[0], P[2], N)) row.lines.push([a, P[1], b, P[1]]);
        for (const [a, b] of gaps(P[1], P[3], East)) row.lines.push([P[2], a, P[2], b]);
        for (const [a, b] of gaps(P[1], P[3], West)) row.lines.push([P[0], a, P[0], b]);
      }
    }
  }
  return { fcol, quart, mat, rug, windows, rows };
}
