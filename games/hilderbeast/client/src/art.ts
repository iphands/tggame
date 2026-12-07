/** Everything on the floor of the house, drawn in code. */
import { BODY_R, F_BEAST, F_BOOST, F_CONVERT, F_DASH, F_GHOST, F_HELD, F_HURT, F_SCARE_SHIFT, F_WORK, SCARE_MAX, TILE } from '../../shared/src/constants';
import { SPIKES_UP, SPIKES_WARN, T_CREAK, T_FLOOR, T_GOO, T_SPIKE, T_WALL, spikesAt, type GameMap } from '../../shared/src/map';
import { WALL_H, dressingOf, hash, type Dressing, type Mat } from './dressing';
import { HILDER_BOX, hilderSprite } from './hilder';

export const INK = '#120f1c';
export const NIGHT = '#0c0a14';
const PAPER = '#f4ecd8';
type Ctx = CanvasRenderingContext2D;

const shades = new Map<string, string>();
/** `hex` towards white by `k`, or towards black by `-k`. */
function shade(hex: string, k: number): string {
  const q = Math.round(k * 40);
  const key = hex + q;
  let s = shades.get(key);
  if (!s) {
    const t = Math.abs(q / 40);
    const to = q > 0 ? 255 : 0;
    const part = (at: number): number => {
      const v = parseInt(hex.slice(at, at + 2), 16);
      return Math.round(v + (to - v) * t);
    };
    s = `rgb(${part(1)},${part(3)},${part(5)})`;
    shades.set(key, s);
  }
  return s;
}

/** A soft round light, for drawing with `lighter`. `rgb` is three numbers, as `'255,210,63'`. */
export function glow(c: Ctx, x: number, y: number, r: number, rgb: string, a: number): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

const RUGS = ['#8f2f3f', '#2f5f8f', '#6a4a9a', '#2f7a5a', '#a8672a'];
const T = TILE;
const H = TILE / 2;

/** One square of each kind of floor, at `(x, y)`: `col` and `r` are its square, `base` its room's colour. */
const LAY: Record<Mat, (c: Ctx, x: number, y: number, col: number, r: number, base: string, d: Dressing, i: number, map: GameMap) => void> = {
  // boards two to a square, three squares long, each a shade of its own
  planks(c, x, y, col, r, base) {
    for (let k = 0; k < 2; k++) {
      const br = r * 2 + k;
      const off = (br * 7) % 3;
      const seg = Math.floor((col + off) / 3);
      c.fillStyle = shade(base, (hash(br, seg) - 0.5) * 0.2);
      c.fillRect(x, y + k * H, T + 0.5, H + 0.5);
      c.fillStyle = 'rgba(0,0,0,0.2)';
      c.fillRect(x, y + k * H, T, 1.2);
      if ((col + off) % 3 === 0) c.fillRect(x, y + k * H, 1.5, H);
      if (hash(br * 31 + col, seg + 7) < 0.08) {
        c.beginPath();
        c.ellipse(x + 8 + hash(col, br) * 24, y + k * H + 10, 3.2, 1.6, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  },
  checker(c, x, y, col, r, base) {
    for (let k = 0; k < 4; k++) {
      c.fillStyle = (col * 2 + (k & 1) + r * 2 + (k >> 1)) % 2 ? shade(base, 0.22) : shade(base, -0.16);
      c.fillRect(x + (k & 1) * H, y + (k >> 1) * H, H + 0.5, H + 0.5);
    }
  },
  // little blocks of three strips, turned about
  parquet(c, x, y, col, r, base) {
    for (let k = 0; k < 4; k++) {
      const bx = x + (k & 1) * H;
      const by = y + (k >> 1) * H;
      const turned = (col * 2 + (k & 1) + r * 2 + (k >> 1)) % 2;
      c.fillStyle = shade(base, turned ? 0.07 : -0.05);
      c.fillRect(bx, by, H + 0.5, H + 0.5);
      c.fillStyle = 'rgba(0,0,0,0.16)';
      for (let s = 0; s < 3; s++) {
        if (turned) c.fillRect(bx, by + (s * H) / 3, H, 1);
        else c.fillRect(bx + (s * H) / 3, by, 1, H);
      }
    }
  },
  // flagstones: one to a square, or two
  flags(c, x, y, col, r, base) {
    c.fillStyle = shade(base, -0.34);
    c.fillRect(x, y, T + 0.5, T + 0.5);
    const cut = hash(col, r);
    const slabs = cut < 0.28 ? [[0, 0, H, T], [H, 0, H, T]] : cut < 0.5 ? [[0, 0, T, H], [0, H, T, H]] : [[0, 0, T, T]];
    slabs.forEach(([sx, sy, sw, sh], i) => {
      c.fillStyle = shade(base, (hash(col * 5 + i, r * 3) - 0.5) * 0.22);
      c.beginPath();
      c.roundRect(x + sx + 1.2, y + sy + 1.2, sw - 2.4, sh - 2.4, 2.5);
      c.fill();
    });
  },
  tiles(c, x, y, col, r, base) {
    c.fillStyle = shade(base, -0.28);
    c.fillRect(x, y, T + 0.5, T + 0.5);
    for (let k = 0; k < 4; k++) {
      c.fillStyle = shade(base, (hash(col * 2 + (k & 1), r * 2 + (k >> 1)) - 0.5) * 0.12 + 0.05);
      c.fillRect(x + (k & 1) * H + 0.8, y + (k >> 1) * H + 0.8, H - 1.6, H - 1.6);
    }
  },
  grass(c, x, y, col, r, base) {
    c.fillStyle = shade(base, (hash(col, r) - 0.5) * 0.12);
    c.fillRect(x, y, T + 0.5, T + 0.5);
    c.strokeStyle = shade(base, 0.2);
    c.lineWidth = 1.4;
    c.beginPath();
    for (let k = 0; k < 4; k++) {
      const gx = x + 4 + hash(col * 4 + k, r) * 32;
      const gy = y + 8 + hash(col, r * 4 + k) * 28;
      c.moveTo(gx - 3, gy);
      c.lineTo(gx - 1, gy - 6);
      c.moveTo(gx, gy);
      c.lineTo(gx + 1, gy - 7);
      c.moveTo(gx + 3, gy);
      c.lineTo(gx + 4, gy - 5);
    }
    c.stroke();
    if (hash(col + 3, r + 11) < 0.1) {
      c.fillStyle = hash(col, r + 5) < 0.5 ? PAPER : '#ffd23f';
      c.beginPath();
      c.arc(x + 10 + hash(r, col) * 20, y + 10 + hash(col, r + 1) * 20, 2, 0, Math.PI * 2);
      c.fill();
    }
  },
  gravel(c, x, y, col, r, base) {
    c.fillStyle = shade(base, 0.05);
    c.fillRect(x, y, T + 0.5, T + 0.5);
    for (let k = 0; k < 9; k++) {
      c.fillStyle = k % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.16)';
      c.fillRect(x + hash(col * 9 + k, r) * 37, y + hash(col, r * 9 + k) * 37, 2.6, 2.2);
    }
  },
  // carpet, and where the room is big enough a rug on it: a gold band inside its edge, a fringe at its two ends
  carpet(c, x, y, col, r, base, d, i, map) {
    c.fillStyle = shade(base, 0.05);
    c.fillRect(x, y, T + 0.5, T + 0.5);
    if (!d.rug[i]) {
      for (let k = 0; k < 5; k++) {
        c.fillStyle = k % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
        c.fillRect(x + hash(col * 7 + k, r) * 38, y + hash(col, r * 7 + k) * 38, 2, 2);
      }
      return;
    }
    const wool = RUGS[map.zone[i] % RUGS.length];
    const n = !d.rug[i - map.cols];
    const s = !d.rug[i + map.cols];
    const w = !d.rug[i - 1];
    const e = !d.rug[i + 1];
    c.fillStyle = wool;
    c.fillRect(x, y, T + 0.5, T + 0.5);
    c.fillStyle = shade(wool, (col + r) % 2 ? 0.14 : -0.14);
    c.beginPath();
    c.moveTo(x + 20, y + 8);
    c.lineTo(x + 32, y + 20);
    c.lineTo(x + 20, y + 32);
    c.lineTo(x + 8, y + 20);
    c.fill();
    c.fillStyle = '#e2bd62';
    if (n) c.fillRect(x + (w ? 5 : 0), y + 5, T - (w ? 5 : 0) - (e ? 5 : 0), 3);
    if (s) c.fillRect(x + (w ? 5 : 0), y + T - 8, T - (w ? 5 : 0) - (e ? 5 : 0), 3);
    if (w) c.fillRect(x + 5, y + (n ? 5 : 0), 3, T - (n ? 5 : 0) - (s ? 5 : 0));
    if (e) c.fillRect(x + T - 8, y + (n ? 5 : 0), 3, T - (n ? 5 : 0) - (s ? 5 : 0));
    c.fillStyle = PAPER;
    if (w) for (let k = 0; k < 7; k++) c.fillRect(x - 4, y + 2 + k * 5.6, 4, 1.6);
    if (e) for (let k = 0; k < 7; k++) c.fillRect(x + T, y + 2 + k * 5.6, 4, 1.6);
  },
};

/** How far the moon reaches across the floor from a window, and how far it leans. */
const MOON_REACH = 84;
const MOON_LEAN = 26;

/** The floor of the house is kept as one picture, of no more than this many pixels. */
const FLOOR_PIXELS = 8_000_000;
/** The walls are kept as one picture too, of no more than this many: flat fills and straight lines,
 * so they stand a shade softer than the floor's and cost half the memory. */
const WALL_PIXELS = 4_000_000;

/** How sharp `housePicture` should be baked for a screen showing `px` pixels to the world unit. */
export function floorSharp(map: GameMap, px: number): number {
  return Math.min(2, Math.sqrt(FLOOR_PIXELS / (map.w * map.h)), Math.ceil(px * 4) / 4);
}

/** And `wallPicture`. */
export function wallSharp(map: GameMap, px: number): number {
  return Math.min(2, Math.sqrt(WALL_PIXELS / (map.w * (map.h + WALL_H))), Math.ceil(px * 4) / 4);
}

/**
 * Everything about the house that never changes, as one picture `k` pixels to the world unit:
 * the floors (each room laid to suit its name), the room names, the moon through the windows and
 * the shadows the walls throw. Drawn once and kept; the traps go over it each frame, and the walls'
 * own picture (`wallPicture`) over them.
 */
export function housePicture(map: GameMap, k: number): HTMLCanvasElement {
  const d = dressingOf(map);
  const pic = document.createElement('canvas');
  pic.width = Math.ceil(map.w * k);
  pic.height = Math.ceil(map.h * k);
  const c = pic.getContext('2d')!;
  c.scale(k, k);
  c.fillStyle = INK;
  c.fillRect(0, 0, map.w, map.h);
  for (let r = 0; r < map.lines; r++) {
    for (let col = 0; col < map.cols; col++) {
      const i = r * map.cols + col;
      const base = d.fcol[i];
      const mat = d.mat[i];
      if (base && mat) {
        LAY[mat](c, col * T, r * T, col, r, base, d, i, map);
        continue;
      }
      // a wall square is floor too, all but its thin wall: a plain border in the colour of the room beside it
      const q = d.quart[i];
      if (!q) continue;
      for (let j = 0; j < 4; j++) {
        const fill = q[j];
        if (!fill) continue;
        c.fillStyle = shade(fill, -0.2);
        c.fillRect(col * T + (j & 1) * H, r * T + (j >> 1) * H, H + 0.5, H + 0.5);
      }
    }
  }
  // room names, faint on the floor, where there is room to read them
  c.fillStyle = 'rgba(255,255,255,0.1)';
  c.font = `${T * 1.1}px Chewy, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const room of map.rooms) {
    if (room.x1 - room.x0 < 6) continue;
    c.fillText(room.name, ((room.lx ?? (room.x0 + room.x1) / 2) + 0.5) * T, ((room.ly ?? (room.y0 + room.y1) / 2) + 0.5) * T);
  }
  // the moon through each window: two panes of light lying across the floor
  for (const w of d.windows) {
    const north = w.dir === 'n';
    const g = north ? c.createLinearGradient(0, w.edge, 0, w.edge + MOON_REACH) : c.createLinearGradient(w.edge, 0, w.edge + MOON_REACH, 0);
    g.addColorStop(0, 'rgba(165,198,255,0.34)');
    g.addColorStop(1, 'rgba(165,198,255,0)');
    c.fillStyle = g;
    for (const [a, b] of [[-13, -1.5], [1.5, 13]]) {
      c.beginPath();
      if (north) {
        c.moveTo(w.x + a, w.edge);
        c.lineTo(w.x + b, w.edge);
        c.lineTo(w.x + b + MOON_LEAN, w.edge + MOON_REACH);
        c.lineTo(w.x + a + MOON_LEAN, w.edge + MOON_REACH);
      } else {
        c.moveTo(w.edge, w.y + a);
        c.lineTo(w.edge, w.y + b);
        c.lineTo(w.edge + MOON_REACH, w.y + b + MOON_LEAN);
        c.lineTo(w.edge + MOON_REACH, w.y + a + MOON_LEAN);
      }
      c.fill();
    }
  }
  // the shadow of every wall, down and to the right: one shape, so where two overlap it is no darker
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath();
  for (const pieces of map.walls) for (const [wx0, wy0, wx1, wy1] of pieces) c.rect(wx0 + 2, wy0 + 2, wx1 - wx0 + 9, wy1 - wy0 + 5 + WALL_H);
  c.fill();
  return pic;
}

/** Where a window's moonlight lies thickest on the floor: for whoever lights the house. */
export function moonSpots(map: GameMap): { x: number; y: number }[] {
  return dressingOf(map).windows.map((w) => (w.dir === 'n' ? { x: w.x + 12, y: w.y + 44 } : { x: w.x + 44, y: w.y + 12 }));
}

/** The traps between these world coordinates. `timeMs` is how far into the round we are, which is what the spikes go by. */
export function drawTraps(c: Ctx, map: GameMap, x0: number, y0: number, x1: number, y1: number, timeMs: number, now: number): void {
  const c0 = Math.max(0, Math.floor(x0 / T));
  const c1 = Math.min(map.cols - 1, Math.floor(x1 / T));
  const r0 = Math.max(0, Math.floor(y0 / T));
  const r1 = Math.min(map.lines - 1, Math.floor(y1 / T));
  for (let r = r0; r <= r1; r++) {
    for (let col = c0; col <= c1; col++) {
      const kind = map.kind[r * map.cols + col];
      if (kind === T_GOO) drawGoo(c, col * T, r * T, col, r, now);
      else if (kind === T_SPIKE) drawSpikes(c, col * T, r * T, spikesAt(timeMs, col, r));
      else if (kind === T_CREAK) drawCreak(c, col * T, r * T);
    }
  }
}

/** The margin `wallPicture` leaves round the house, in world units: no stroke's overhang ever clips. */
export const WALL_MARGIN = 2;

/**
 * The whole house's walls as one picture, `k` pixels to the world unit, world (-M,-M) at its top
 * left: every face that shows (the south side of a wall, hanging below it), then every top over
 * them, the lines round the tops, and the glass of the windows. The tops are where the walls really
 * are, so what a body bumps into and what sight stops at is what is drawn; bodies are drawn after,
 * in front of the faces. A house has no walls that move, so the picture is drawn once and blitted.
 */
export function wallPicture(map: GameMap, k: number): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  pic.width = Math.ceil((map.w + WALL_MARGIN * 2) * k);
  pic.height = Math.ceil((map.h + WALL_H + WALL_MARGIN * 2) * k);
  const c = pic.getContext('2d')!;
  c.scale(k, k);
  c.translate(WALL_MARGIN, WALL_MARGIN);
  wallRows(c, map, 0, map.lines - 1, -Infinity, Infinity);
  return pic;
}

/** Rows `r0..r1` of walls that cross `x0..x1`: faces first, then tops, lines and glass over them. */
function wallRows(c: Ctx, map: GameMap, r0: number, r1: number, x0: number, x1: number): void {
  const rows = dressingOf(map).rows;
  const look = map.look;
  for (let r = r0; r <= r1; r++) {
    for (const [a, b, top] of rows[r].faces) {
      if (b < x0 || a > x1) continue;
      c.fillStyle = shade(look.wall, 0.2);
      c.fillRect(a, top, b - a, WALL_H);
      c.fillStyle = 'rgba(0,0,0,0.32)';
      c.fillRect(a, top + WALL_H - 3.5, b - a, 3.5);
      c.fillStyle = 'rgba(255,255,255,0.07)';
      c.fillRect(a, top, b - a, 2.5);
    }
  }
  c.fillStyle = look.wallTop;
  for (let r = r0; r <= r1; r++) for (const [wx0, wy0, wx1, wy1] of rows[r].caps) if (wx1 >= x0 && wx0 <= x1) c.fillRect(wx0 - 0.3, wy0 - 0.3, wx1 - wx0 + 0.6, wy1 - wy0 + 0.6);
  c.strokeStyle = 'rgba(12,10,20,0.7)';
  c.lineWidth = 1.6;
  c.beginPath();
  for (let r = r0; r <= r1; r++) {
    for (const [lx0, ly0, lx1, ly1] of rows[r].lines) {
      if (lx1 < x0 || lx0 > x1) continue;
      c.moveTo(lx0, ly0);
      c.lineTo(lx1, ly1);
    }
  }
  c.stroke();
  c.lineWidth = 1.2;
  c.strokeStyle = INK;
  for (let r = r0; r <= r1; r++) {
    for (const w of rows[r].windows) {
      const north = w.dir === 'n';
      const gx = w.x - (north ? 13 : 3.2);
      const gy = w.y - (north ? 3.2 : 13);
      const gw = north ? 26 : 6.4;
      const gh = north ? 6.4 : 26;
      c.fillStyle = '#b4d0ff';
      c.fillRect(gx, gy, gw, gh);
      c.strokeRect(gx, gy, gw, gh);
      c.beginPath();
      if (north) {
        c.moveTo(w.x, gy);
        c.lineTo(w.x, gy + gh);
      } else {
        c.moveTo(gx, w.y);
        c.lineTo(gx + gw, w.y);
      }
      c.stroke();
    }
  }
}

/** The colour of the blobs that drift about in a pool of goo. */
export const GOO_BLOB = '#8fd94a';

/** The pool itself, in the square whose corner is `(x, y)`. */
export function gooPool(c: Ctx, x: number, y: number): void {
  c.fillStyle = '#4f8f2f';
  c.beginPath();
  c.roundRect(x + 1, y + 1, TILE - 2, TILE - 2, 9);
  c.fill();
}

/** Blob `i` (of three) of the goo in square `(col, r)`: `out` is filled with where it is from the square's corner, and how big. */
export function gooBlob(i: number, col: number, r: number, now: number, out: number[]): number[] {
  const a = now / 700 + col * 2.1 + r * 1.3 + i * 2.2;
  out[0] = TILE / 2 + Math.cos(a) * 9;
  out[1] = TILE / 2 + Math.sin(a * 1.3) * 9;
  out[2] = 3 + ((i + col + r) % 3);
  return out;
}

const blob = [0, 0, 0];

/** Goo: a sticky green pool that slows a Cousin down. */
function drawGoo(c: Ctx, x: number, y: number, col: number, r: number, now: number): void {
  gooPool(c, x, y);
  c.fillStyle = GOO_BLOB;
  for (let i = 0; i < 3; i++) {
    gooBlob(i, col, r, now, blob);
    c.beginPath();
    c.arc(x + blob[0], y + blob[1], blob[2], 0, Math.PI * 2);
    c.fill();
  }
}

/** Spikes: holes in a plate when down, an amber plate when about to rise, steel points when up. */
export function drawSpikes(c: Ctx, x: number, y: number, state: number): void {
  c.fillStyle = state === SPIKES_WARN ? '#b9772a' : '#3b3a44';
  c.strokeStyle = INK;
  c.lineWidth = 2;
  c.beginPath();
  c.roundRect(x + 3, y + 3, TILE - 6, TILE - 6, 4);
  c.fill();
  c.stroke();
  for (let i = 0; i < 9; i++) {
    const px = x + 10 + (i % 3) * 10;
    const py = y + 12 + Math.floor(i / 3) * 10;
    if (state === SPIKES_UP) {
      c.fillStyle = '#e8ecf4';
      c.beginPath();
      c.moveTo(px - 4, py + 3);
      c.lineTo(px, py - 9);
      c.lineTo(px + 4, py + 3);
      c.closePath();
      c.fill();
      c.stroke();
    } else {
      c.fillStyle = state === SPIKES_WARN ? '#ffd23f' : '#15141c';
      c.beginPath();
      c.arc(px, py, state === SPIKES_WARN ? 2.6 : 2, 0, Math.PI * 2);
      c.fill();
    }
  }
}

/** A creaky board: a pale, cracked plank. Easy to miss in a hurry. */
export function drawCreak(c: Ctx, x: number, y: number): void {
  c.fillStyle = 'rgba(244,236,216,0.2)';
  c.fillRect(x + 2, y + 6, TILE - 4, TILE - 12);
  c.strokeStyle = 'rgba(18,15,28,0.65)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x + 6, y + 14);
  c.lineTo(x + 15, y + 19);
  c.lineTo(x + 22, y + 15);
  c.lineTo(x + 33, y + 24);
  c.moveTo(x + 15, y + 19);
  c.lineTo(x + 13, y + 28);
  c.stroke();
}

/** The whole map as a small picture, `px` pixels to the square: walls and traps. For the minimap and the lobby. */
export function mapPicture(map: GameMap, px: number): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  pic.width = map.cols * px;
  pic.height = map.lines * px;
  const m = pic.getContext('2d')!;
  // only the house is lit: what is outside it stays dark
  for (let r = 0; r < map.lines; r++) {
    for (let col = 0; col < map.cols; col++) {
      const kind = map.kind[r * map.cols + col];
      if (kind === T_WALL) {
        // the part of a wall square that is not bar is floor, if it is inside the house at all
        if (map.walls[r * map.cols + col].length) {
          m.fillStyle = 'rgba(244,236,216,0.22)';
          m.fillRect(col * px, r * px, px, px);
        }
        continue;
      }
      if (kind === T_FLOOR) {
        m.fillStyle = 'rgba(244,236,216,0.22)';
        m.fillRect(col * px, r * px, px, px);
        continue;
      }
      m.fillStyle = kind === T_GOO ? '#6fb93a' : kind === T_SPIKE ? '#ff5d73' : 'rgba(244,236,216,0.45)';
      m.fillRect(col * px, r * px, px, px);
    }
  }
  // the walls: the bars themselves, to scale, and never too thin to see
  m.fillStyle = 'rgba(12,10,20,0.95)';
  const k = px / TILE;
  for (const pieces of map.walls) for (const [x0, y0, x1, y1] of pieces) m.fillRect(x0 * k, y0 * k, Math.max(1.5, (x1 - x0) * k), Math.max(1.5, (y1 - y0) * k));
  return pic;
}

/** How big a Cousin (and a ghost) is drawn, and a Beast: the `r` their parts are sized by. */
export const COUSIN_R = BODY_R * 1.15;
export const BEAST_R = BODY_R * 1.45;

/** The shadow under a body `r` big standing at `(x, y)`. */
export function shadow(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath();
  c.ellipse(x, y + r * 0.85, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
  c.fill();
}

/** Where a Cousin's eye is from the middle of it (`side` -1 or 1), looking the way `(lx, ly)` points. Its pupil is `r * 0.12` further that way. */
export const eyeX = (r: number, side: number, lx: number): number => side * r * 0.38 + lx * r * 0.14;
export const eyeY = (r: number, ly: number): number => -r * 0.12 + ly * r * 0.14;

/** The white of an eye at `(x, y)`. */
export function eyeWhite(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = '#fff';
  c.strokeStyle = INK;
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(x, y, r * 0.27, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

/** And its pupil. */
export function eyePupil(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = INK;
  c.beginPath();
  c.arc(x, y, r * 0.12, 0, Math.PI * 2);
  c.fill();
}

/**
 * How a Cousin stands this frame: where its middle is drawn (it bobs at a crank, hops when hurt
 * and as it walks, shivers when a Beast is near), and when it is hopping along, how squashed it
 * is about its feet and how far it leans.
 */
export type Pose = { x: number; y: number; hop: boolean; squash: number; lean: number };
const pose: Pose = { x: 0, y: 0, hop: false, squash: 1, lean: 0 };

/** The pose of a Cousin: see `drawCousin` for what goes in. The same object every time: read it before asking again. */
export function cousinPose(x: number, y: number, facing: number, flags: number, t: number, walk: number): Pose {
  // cranking a chore, or hopping about after the spikes
  const bob = flags & F_WORK ? Math.sin(t / 60) * 1.5 : flags & F_HURT ? -Math.abs(Math.sin(t / 90)) * 4 : 0;
  // a Beast is near: a shiver, quicker and wider the nearer it is. Only the drawing shakes; they are where they are
  const scare = (flags >> F_SCARE_SHIFT) & SCARE_MAX;
  const shiver = scare ? Math.sin(t / (26 - scare * 4) + x) * (0.5 + scare * 0.55) : 0;
  const hopping = walk >= 0 && !(flags & (F_WORK | F_HURT));
  pose.x = x + shiver;
  pose.y = y + bob + (scare ? Math.cos(t / 19 + y) * scare * 0.25 : 0) - (hopping ? Math.abs(Math.sin(walk * 0.2)) * 3.5 : 0);
  pose.hop = hopping;
  // squashed about its feet, not its middle
  pose.squash = hopping ? 1 + Math.cos(walk * 0.4) * 0.07 : 1;
  pose.lean = Math.cos(facing) * 0.09;
  return pose;
}

/** A Cousin's body about its own middle: the round of it, its jumper's stripes, its bobble hat. */
export function cousinTorso(c: Ctx, r: number, color: string): void {
  c.fillStyle = color;
  c.strokeStyle = INK;
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  // jumper stripes
  c.save();
  c.clip();
  c.strokeStyle = 'rgba(0,0,0,0.22)';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(-r, r * 0.35);
  c.lineTo(r, r * 0.35);
  c.moveTo(-r, r * 0.7);
  c.lineTo(r, r * 0.7);
  c.stroke();
  c.restore();
  // bobble hat
  c.fillStyle = PAPER;
  c.strokeStyle = INK;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-r * 0.75, -r * 0.62);
  c.quadraticCurveTo(0, -r * 1.75, r * 0.75, -r * 0.62);
  c.closePath();
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(0, -r * 1.3, r * 0.24, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.stroke();
}

/** The wobbly little mouth of a frightened Cousin. */
export function cousinMouth(c: Ctx, r: number): void {
  c.strokeStyle = INK;
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(-r * 0.28, r * 0.42);
  for (let i = 1; i <= 4; i++) c.lineTo(-r * 0.28 + i * r * 0.14, r * 0.42 + (i % 2 ? -1 : 1) * r * 0.07);
  c.stroke();
}

/** Where bead of sweat `i` (0 or 1) is from the middle of a Cousin: one each side, falling. */
export const sweatX = (r: number, i: number): number => (i ? -1 : 1) * r * 0.95;
export const sweatY = (r: number, i: number, t: number): number => -r * 0.5 + ((t / 500 + i * 0.5) % 1) * r * 0.7;

/** A bead of sweat at `(x, y)`. */
export function sweatDrop(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = '#9fdcff';
  c.strokeStyle = INK;
  c.lineWidth = 1.6;
  c.beginPath();
  c.ellipse(x, y, r * 0.09, r * 0.15, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

/**
 * A Cousin: a round little person in a knitted jumper and a bobble hat. `facing` in radians, `t` in ms.
 * `walk` is how far it has walked, in world units, while it is on the move (it hops along, and
 * squashes as it lands), and -1 when it stands still or should not bounce.
 *
 * It is made of parts (`cousinTorso`, `eyeWhite`, `eyePupil`, `cousinMouth`, `sweatDrop`) put
 * where `cousinPose` says: the GPU's drawing bakes each part once and puts them the same way.
 */
export function drawCousin(c: Ctx, x: number, y: number, color: string, facing: number, flags: number, t: number, walk = -1): void {
  const r = COUSIN_R;
  const lx = Math.cos(facing);
  const ly = Math.sin(facing);
  const scare = (flags >> F_SCARE_SHIFT) & SCARE_MAX;
  shadow(c, x, y, r);
  if (flags & F_BOOST) {
    c.strokeStyle = 'rgba(255,255,255,0.5)';
    c.lineWidth = 2;
    c.beginPath();
    for (const o of [-0.5, 0, 0.5]) {
      c.moveTo(x - lx * r * 1.2 - ly * r * o, y - ly * r * 1.2 + lx * r * o);
      c.lineTo(x - lx * r * 2.1 - ly * r * o, y - ly * r * 2.1 + lx * r * o);
    }
    c.stroke();
  }
  c.save();
  const p = cousinPose(x, y, facing, flags, t, walk);
  c.translate(p.x, p.y);
  if (p.hop) {
    c.translate(0, r);
    c.scale(p.squash, 1 / p.squash);
    c.rotate(p.lean);
    c.translate(0, -r);
  }
  cousinTorso(c, r, color);
  for (const side of [-1, 1]) {
    const ex = eyeX(r, side, lx);
    const ey = eyeY(r, ly);
    eyeWhite(c, ex, ey, r);
    eyePupil(c, ex + lx * r * 0.12, ey + ly * r * 0.12, r);
  }
  if (scare) {
    // a wobbly little mouth, and from the second fright on, beads of sweat
    cousinMouth(c, r);
    for (let i = 0; i < scare - 1; i++) sweatDrop(c, sweatX(r, i), sweatY(r, i, t), r);
  }
  c.restore();
}

/** How tall Hilder is drawn, head to toe, in world units: her head is about as wide as a Cousin. */
const HILDER_H = 100;
const HILDER_W = (HILDER_H * HILDER_BOX.w) / HILDER_BOX.h;
/** Where the middle of her is across, and her soles, as a share of the drawing's width and height. */
const MID_X = (HILDER_BOX.cx - HILDER_BOX.x) / HILDER_BOX.w;
const FEET_Y = (HILDER_BOX.feet - HILDER_BOX.y) / HILDER_BOX.h;
/** How far below the middle of her body her feet stand: on her shadow. */
const FEET_AT = 22;

/** Hilder's picture, from her feet: how big it is drawn and where its top left goes; and how far below the middle of her body her feet stand. */
export const HILDER_AT = { x: -HILDER_W * MID_X, y: -HILDER_H * FEET_Y, w: HILDER_W, h: HILDER_H, feet: FEET_AT };

/** How far a Beast leans (radians): the way she is going, and a waddle. */
export const beastTilt = (facing: number, t: number): number => Math.cos(facing) * 0.1 + Math.sin(t / 160) * 0.05;

/** The streaks behind a Beast at a boost or a dash: `each` is called with the two ends of every one. */
export function beastStreaks(x: number, y: number, facing: number, each: (x0: number, y0: number, x1: number, y1: number) => void): void {
  const r = BEAST_R;
  const lx = Math.cos(facing);
  const ly = Math.sin(facing);
  for (const o of [-0.7, -0.25, 0.25, 0.7]) each(x - lx * r * 1.1 - ly * r * o, y - ly * r * 1.1 + lx * r * o, x - lx * r * 2.4 - ly * r * o, y - ly * r * 2.4 + lx * r * o);
}

/** Their colour: red at a dash, violet at a boost. And how wide they are. */
export const beastStreakColor = (flags: number): string => (flags & F_DASH ? 'rgba(255,93,115,0.75)' : 'rgba(179,136,255,0.6)');
export const BEAST_STREAK_W = 3;

/** Hilder's picture, standing with her feet at the origin. False (and nothing drawn) until it has loaded. */
export function hilderPicture(c: Ctx, color: string, angry: boolean): boolean {
  const img = hilderSprite(color, angry);
  if (img) c.drawImage(img, HILDER_AT.x, HILDER_AT.y, HILDER_AT.w, HILDER_AT.h);
  return !!img;
}

/** A Hilder Beast: Hilder herself (`hilder.ts`), in her bikini shirt, the bikini in her player's colour. */
export function drawBeast(c: Ctx, x: number, y: number, color: string, facing: number, flags: number, t: number): void {
  const r = BEAST_R;
  shadow(c, x, y + 8, r);
  if (flags & (F_BOOST | F_DASH)) {
    c.strokeStyle = beastStreakColor(flags);
    c.lineWidth = BEAST_STREAK_W;
    c.beginPath();
    beastStreaks(x, y, facing, (x0, y0, x1, y1) => {
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
    });
    c.stroke();
  }
  c.save();
  // standing on her feet: leaning the way she is going, a waddle, and bigger in a dash
  c.translate(x, y + FEET_AT);
  c.rotate(beastTilt(facing, t));
  if (flags & F_DASH) c.scale(1.12, 1.12);
  if (flags & (F_HELD | F_CONVERT)) c.globalAlpha = 0.75;
  if (!hilderPicture(c, color, (flags & (F_BOOST | F_DASH)) !== 0)) {
    // the frame or two before her picture is ready
    c.fillStyle = '#b9a3c9';
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(0, -FEET_AT, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  c.restore();
}

/** How much of a ghost is there: every part of it is drawn this faint. */
export const GHOST_ALPHA = 0.72;
/** How far a ghost at `x` has drifted up or down. */
export const ghostBob = (x: number, t: number): number => Math.sin(t / 420 + x) * 2.5;

/** A ghost's sheet about its middle, its hem rippling with `t`. */
export function ghostSheet(c: Ctx, r: number, t: number): void {
  c.fillStyle = '#eef0ff';
  c.strokeStyle = INK;
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(0, -r * 0.1, r, Math.PI, 0);
  c.lineTo(r, r * 0.95);
  // the hem ripples
  for (let i = 0; i < 4; i++) {
    const x0 = r - (i * r) / 2;
    c.quadraticCurveTo(x0 - r / 4, r * (0.55 + 0.12 * Math.sin(t / 160 + i)), x0 - r / 2, r * 0.95);
  }
  c.closePath();
  c.fill();
  c.stroke();
}

/** The bobble it still wears, in its player's colour. */
export function ghostBobble(c: Ctx, r: number, color: string): void {
  c.fillStyle = color;
  c.strokeStyle = INK;
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(0, -r * 1.2, r * 0.24, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

/** Where a ghost's eye (`side` -1 or 1) and its mouth are from its middle, looking the way `(lx, ly)` points. */
export const ghostEyeX = (r: number, side: number, lx: number): number => side * r * 0.36 + lx * r * 0.15;
export const ghostEyeY = (r: number, ly: number): number => -r * 0.15 + ly * r * 0.15;
export const ghostMouthX = (r: number, lx: number): number => lx * r * 0.15;
export const ghostMouthY = (r: number, ly: number): number => r * 0.3 + ly * r * 0.1;

/** A ghost's eye at `(x, y)`: a dark hole. */
export function ghostEye(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = INK;
  c.beginPath();
  c.ellipse(x, y, r * 0.14, r * 0.22, 0, 0, Math.PI * 2);
  c.fill();
}

/** And its mouth. */
export function ghostMouth(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = INK;
  c.beginPath();
  c.ellipse(x, y, r * 0.13, r * 0.17, 0, 0, Math.PI * 2);
  c.fill();
}

/** A caught Cousin's ghost: a pale sheet with a wavy hem, still wearing its bobble in the player's colour. */
export function drawGhost(c: Ctx, x: number, y: number, color: string, facing: number, t: number): void {
  const r = COUSIN_R;
  const lx = Math.cos(facing);
  const ly = Math.sin(facing);
  c.save();
  c.translate(x, y + ghostBob(x, t));
  c.globalAlpha = GHOST_ALPHA;
  ghostSheet(c, r, t);
  ghostBobble(c, r, color);
  for (const side of [-1, 1]) ghostEye(c, ghostEyeX(r, side, lx), ghostEyeY(r, ly), r);
  ghostMouth(c, ghostMouthX(r, lx), ghostMouthY(r, ly), r);
  c.restore();
}

/** Which of the three a body is drawn as this frame. A Cousin turning into a Beast flickers between the two. */
export function bodyKind(flags: number, t: number): 'ghost' | 'beast' | 'cousin' {
  if (flags & F_GHOST) return 'ghost';
  const turning = flags & F_CONVERT && Math.floor(t / 110) % 2 === 0;
  return flags & F_BEAST && !turning ? 'beast' : 'cousin';
}

/** Whichever the flags say this body is. */
export function drawBody(c: Ctx, x: number, y: number, color: string, facing: number, flags: number, t: number, walk = -1): void {
  const kind = bodyKind(flags, t);
  if (kind === 'ghost') drawGhost(c, x, y, color, facing, t);
  else if (kind === 'beast') drawBeast(c, x, y, color, facing, flags, t);
  else drawCousin(c, x, y, color, facing, flags & ~F_BOOST, t, walk);
}

/** How far a pill at `x` that is there to be had has bobbed. */
export const pillBob = (x: number, t: number): number => Math.sin(t / 300 + x) * 2;

export function drawPill(c: Ctx, x: number, y: number, t: number, there: boolean): void {
  c.save();
  c.translate(x, y + (there ? pillBob(x, t) : 0));
  c.rotate(-0.5);
  c.globalAlpha = there ? 1 : 0.18;
  c.lineWidth = 2;
  c.strokeStyle = INK;
  c.fillStyle = PAPER;
  c.beginPath();
  c.roundRect(-11, -5.5, 22, 11, 5.5);
  c.fill();
  c.stroke();
  c.fillStyle = '#ffd23f';
  c.beginPath();
  c.roundRect(0, -5.5, 11, 11, [0, 5.5, 5.5, 0]);
  c.fill();
  c.stroke();
  c.restore();
}

/** The light under a pill: its colour, how far it reaches, and how strong it is this moment. */
export const PILL_GLOW = '255,210,63';
export const PILL_GLOW_R = 30;
export const pillGlowA = (t: number, i: number): number => 0.22 + 0.08 * Math.sin(t / 260 + i);

/** Star `k` (0 or 1) of pill `i` at `(x, y)`: `out` is filled with where it is and how big, as it turns about the pill and twinkles. */
export function pillStarAt(x: number, y: number, t: number, i: number, k: number, out: number[]): number[] {
  const a = t / 600 + i * 1.7 + k * Math.PI;
  out[0] = x + Math.cos(a) * 15;
  out[1] = y - 3 + Math.sin(a) * 9;
  out[2] = 2 + (0.5 + 0.5 * Math.sin(t / 170 + i + k * 2)) * 3.5;
  return out;
}

/** A four-pointed star `r` big at `(sx, sy)`. */
export function pillStar(c: Ctx, sx: number, sy: number, r: number): void {
  c.fillStyle = '#fff6c9';
  c.beginPath();
  c.moveTo(sx, sy - r);
  c.quadraticCurveTo(sx, sy, sx + r, sy);
  c.quadraticCurveTo(sx, sy, sx, sy + r);
  c.quadraticCurveTo(sx, sy, sx - r, sy);
  c.quadraticCurveTo(sx, sy, sx, sy - r);
  c.fill();
}

const star = [0, 0, 0];

/** A pill that is there to be had catches the eye: a soft light under it and two stars that turn about it and twinkle. */
export function drawPillGlow(c: Ctx, x: number, y: number, t: number, i: number): void {
  c.globalCompositeOperation = 'lighter';
  glow(c, x, y, PILL_GLOW_R, PILL_GLOW, pillGlowA(t, i));
  c.globalCompositeOperation = 'source-over';
  for (let k = 0; k < 2; k++) {
    pillStarAt(x, y, t, i, k, star);
    pillStar(c, star[0], star[1], star[2]);
  }
}

/** Where the lamp a Cousin at `(x, y)` carries is: held out the way it is facing. */
export const lanternX = (x: number, facing: number): number => x + Math.cos(facing) * 15;
export const lanternY = (y: number, facing: number): number => y + 7 + Math.sin(facing) * 8;
/** Its light: the colour, how strong, and how far it reaches as it flickers. */
export const LANTERN_GLOW = '255,200,110';
export const LANTERN_GLOW_A = 0.55;
export const lanternGlowR = (t: number): number => 20 + Math.sin(t / 80) * 1.5;

/** The lamp itself, at `(lx, ly)`. */
export function lanternBody(c: Ctx, lx: number, ly: number): void {
  c.strokeStyle = INK;
  c.lineWidth = 1.8;
  c.fillStyle = '#ffe9a8';
  c.beginPath();
  c.roundRect(lx - 3.6, ly - 4.5, 7.2, 9, 2);
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(lx, ly - 6, 2.6, Math.PI, 0);
  c.stroke();
}

/** The lamp a Cousin carries, held out the way it is facing. Only our own is drawn: it is what we see by. */
export function drawLantern(c: Ctx, x: number, y: number, facing: number, t: number): void {
  const lx = lanternX(x, facing);
  const ly = lanternY(y, facing);
  lanternBody(c, lx, ly);
  c.globalCompositeOperation = 'lighter';
  glow(c, lx, ly, lanternGlowR(t), LANTERN_GLOW, LANTERN_GLOW_A);
  c.globalCompositeOperation = 'source-over';
}

/** The four corners (x then y of each, in order round it) of the shadow a body at `(x, y)` throws away from a light at `(fromX, fromY)`: longer the further off it stands. */
export function castShadowQuad(fromX: number, fromY: number, x: number, y: number, beast: boolean, out: number[]): number[] {
  const dx = x - fromX;
  const dy = y - fromY;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const len = (beast ? 62 : 36) * Math.min(1, 0.5 + d / 400);
  const wd = beast ? 15 : 11;
  const by = y + (beast ? 22 : 11);
  out[0] = x - uy * wd;
  out[1] = by + ux * wd * 0.6;
  out[2] = x + ux * len - uy * wd * 1.3;
  out[3] = by + uy * len + ux * wd * 0.8;
  out[4] = x + ux * len + uy * wd * 1.3;
  out[5] = by + uy * len - ux * wd * 0.8;
  out[6] = x + uy * wd;
  out[7] = by - ux * wd * 0.6;
  return out;
}

const quad = [0, 0, 0, 0, 0, 0, 0, 0];

/** The shadow a body at `(x, y)` throws on the floor, away from a light at `(fromX, fromY)`. */
export function drawCastShadow(c: Ctx, fromX: number, fromY: number, x: number, y: number, beast: boolean): void {
  castShadowQuad(fromX, fromY, x, y, beast, quad);
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath();
  c.moveTo(quad[0], quad[1]);
  c.lineTo(quad[2], quad[3]);
  c.lineTo(quad[4], quad[5]);
  c.lineTo(quad[6], quad[7]);
  c.fill();
}

/** One of our own side who is out of sight, drawn over the dark at `(x, y)`: a diamond for a Beast, a dot for a Cousin. */
export function drawMarker(c: Ctx, x: number, y: number, color: string, beast: boolean): void {
  c.fillStyle = color;
  c.strokeStyle = INK;
  c.lineWidth = 2;
  c.beginPath();
  if (beast) {
    c.moveTo(x, y - 9);
    c.lineTo(x + 9, y);
    c.lineTo(x, y + 9);
    c.lineTo(x - 9, y);
    c.closePath();
  } else c.arc(x, y, 7, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}
/** How faint a marker and its name are. */
export const MARKER_ALPHA = 0.8;

/** A pair of Beast doors shares a colour and a number: red 1, blue 2, green 3. Go in one, come out of its twin. */
export const PORTAL_COLORS = [
  { deep: '#8f1f2d', bright: '#ff5d73' },
  { deep: '#1f4f9f', bright: '#5aa9ff' },
  { deep: '#1f7a3a', bright: '#4fe07f' },
];

/**
 * One end of a Beast door: a swirl in the floor, in its pair's colour and with its pair's
 * number (so the pairs can be told apart without the colours). Brighter for a moment when a
 * Beast comes through. `pair` is 0, 1 or 2.
 */
export function drawPortal(c: Ctx, x: number, y: number, t: number, flare: number, pair: number): void {
  const look = PORTAL_COLORS[pair % PORTAL_COLORS.length];
  c.save();
  c.translate(x, y);
  const g = c.createRadialGradient(0, 0, 2, 0, 0, 22);
  g.addColorStop(0, flare > 0 ? '#ffffff' : '#0c0a14');
  g.addColorStop(0.6, look.deep);
  g.addColorStop(1, 'rgba(12,10,20,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, 22 + flare * 14, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = look.bright;
  c.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    const a = t / 500 + (i * Math.PI * 2) / 3;
    c.beginPath();
    c.arc(0, 0, 10 + i * 3.5, a, a + 1.8);
    c.stroke();
  }
  c.font = 'bold 13px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.strokeText(String(pair + 1), 0, 1);
  c.fillStyle = '#fff';
  c.fillText(String(pair + 1), 0, 1);
  c.restore();
}

/** How far round a chore's crank is: turning while somebody works it. */
export const taskAngle = (t: number, busy: boolean): number => (busy ? t / 110 : 0.6);
/** The ring round a chore that fills as it is worked: how far out, how wide, its colour. */
export const TASK_RING = { r: 22, w: 5, color: '#ffd23f' };

/** A chore's box about its middle, ticked when it is done. */
export function taskBox(c: Ctx, done: boolean): void {
  c.lineWidth = 2.5;
  c.strokeStyle = INK;
  c.fillStyle = done ? '#3ddc97' : '#c98b5b';
  c.beginPath();
  c.roundRect(-14, -14, 28, 28, 5);
  c.fill();
  c.stroke();
  if (done) {
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(-7, 0);
    c.lineTo(-2, 6);
    c.lineTo(8, -6);
    c.stroke();
  }
}

/** Its crank, turned to `a`. */
export function taskHandle(c: Ctx, a: number): void {
  c.strokeStyle = INK;
  c.lineWidth = 3.5;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
  c.stroke();
  c.fillStyle = PAPER;
  c.beginPath();
  c.arc(Math.cos(a) * 9, Math.sin(a) * 9, 3.5, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

/** The dark ring the filling one runs in. */
export function taskTrack(c: Ctx): void {
  c.strokeStyle = 'rgba(0,0,0,0.45)';
  c.lineWidth = TASK_RING.w;
  c.beginPath();
  c.arc(0, 0, TASK_RING.r, 0, Math.PI * 2);
  c.stroke();
}

/** A chore: a crank on a box, with a ring that fills as it is worked. `progress` 0 to 100. */
export function drawTask(c: Ctx, x: number, y: number, progress: number, t: number, busy: boolean): void {
  const done = progress >= 100;
  c.save();
  c.translate(x, y);
  taskBox(c, done);
  if (!done) {
    taskHandle(c, taskAngle(t, busy));
    taskTrack(c);
    c.strokeStyle = TASK_RING.color;
    c.beginPath();
    c.arc(0, 0, TASK_RING.r, -Math.PI / 2, -Math.PI / 2 + (progress / 100) * Math.PI * 2);
    c.stroke();
  }
  c.restore();
}

/** How strongly an open way out glows this moment. */
export const exitGlowA = (t: number): number => 0.5 + 0.2 * Math.sin(t / 200);

/** The glow of an open way out, about its middle, `a` strong. */
export function exitGlow(c: Ctx, a: number): void {
  const g = c.createRadialGradient(0, 0, 4, 0, 0, 46);
  g.addColorStop(0, `rgba(61,220,151,${a})`);
  g.addColorStop(1, 'rgba(61,220,151,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, 46, 0, Math.PI * 2);
  c.fill();
}

/** The door of a way out, about its middle: barred, or open and saying so. */
export function exitDoor(c: Ctx, open: boolean): void {
  c.lineWidth = 2.5;
  c.strokeStyle = INK;
  c.fillStyle = open ? '#3ddc97' : '#6b5a4a';
  c.beginPath();
  c.moveTo(-14, 16);
  c.lineTo(-14, -6);
  c.quadraticCurveTo(0, -24, 14, -6);
  c.lineTo(14, 16);
  c.closePath();
  c.fill();
  c.stroke();
  if (!open) {
    c.beginPath();
    for (const bx of [-7, 0, 7]) {
      c.moveTo(bx, -12);
      c.lineTo(bx, 16);
    }
    c.stroke();
  } else {
    c.fillStyle = INK;
    c.font = 'bold 11px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('EXIT', 0, 4);
  }
}

/** A way out: barred until the chores are done, then glowing. */
export function drawExit(c: Ctx, x: number, y: number, open: boolean, t: number): void {
  c.save();
  c.translate(x, y);
  if (open) exitGlow(c, exitGlowA(t));
  exitDoor(c, open);
  c.restore();
}
