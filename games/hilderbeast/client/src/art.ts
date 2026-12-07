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

/** Goo: a sticky green pool that slows a Cousin down. */
function drawGoo(c: Ctx, x: number, y: number, col: number, r: number, now: number): void {
  c.fillStyle = '#4f8f2f';
  c.beginPath();
  c.roundRect(x + 1, y + 1, TILE - 2, TILE - 2, 9);
  c.fill();
  c.fillStyle = '#8fd94a';
  for (let i = 0; i < 3; i++) {
    const a = now / 700 + col * 2.1 + r * 1.3 + i * 2.2;
    c.beginPath();
    c.arc(x + TILE / 2 + Math.cos(a) * 9, y + TILE / 2 + Math.sin(a * 1.3) * 9, 3 + ((i + col + r) % 3), 0, Math.PI * 2);
    c.fill();
  }
}

/** Spikes: holes in a plate when down, an amber plate when about to rise, steel points when up. */
function drawSpikes(c: Ctx, x: number, y: number, state: number): void {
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
function drawCreak(c: Ctx, x: number, y: number): void {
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

function shadow(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath();
  c.ellipse(x, y + r * 0.85, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
  c.fill();
}

function eyes(c: Ctx, r: number, lx: number, ly: number, white: string, pupil: string, slit: boolean): void {
  for (const side of [-1, 1]) {
    const ex = side * r * 0.38 + lx * r * 0.14;
    const ey = -r * 0.12 + ly * r * 0.14;
    c.fillStyle = white;
    c.strokeStyle = INK;
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(ex, ey, r * 0.27, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = pupil;
    c.beginPath();
    if (slit) c.ellipse(ex + lx * r * 0.1, ey + ly * r * 0.1, r * 0.07, r * 0.19, 0, 0, Math.PI * 2);
    else c.arc(ex + lx * r * 0.12, ey + ly * r * 0.12, r * 0.12, 0, Math.PI * 2);
    c.fill();
  }
}

/**
 * A Cousin: a round little person in a knitted jumper and a bobble hat. `facing` in radians, `t` in ms.
 * `walk` is how far it has walked, in world units, while it is on the move (it hops along, and
 * squashes as it lands), and -1 when it stands still or should not bounce.
 */
export function drawCousin(c: Ctx, x: number, y: number, color: string, facing: number, flags: number, t: number, walk = -1): void {
  const r = BODY_R * 1.15;
  const lx = Math.cos(facing);
  const ly = Math.sin(facing);
  // cranking a chore, or hopping about after the spikes
  const bob = flags & F_WORK ? Math.sin(t / 60) * 1.5 : flags & F_HURT ? -Math.abs(Math.sin(t / 90)) * 4 : 0;
  // a Beast is near: a shiver, quicker and wider the nearer it is. Only the drawing shakes; they are where they are
  const scare = (flags >> F_SCARE_SHIFT) & SCARE_MAX;
  const shiver = scare ? Math.sin(t / (26 - scare * 4) + x) * (0.5 + scare * 0.55) : 0;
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
  const hopping = walk >= 0 && !(flags & (F_WORK | F_HURT));
  c.translate(x + shiver, y + bob + (scare ? Math.cos(t / 19 + y) * scare * 0.25 : 0) - (hopping ? Math.abs(Math.sin(walk * 0.2)) * 3.5 : 0));
  if (hopping) {
    // squashed about its feet, not its middle
    const squash = 1 + Math.cos(walk * 0.4) * 0.07;
    c.translate(0, r);
    c.scale(squash, 1 / squash);
    c.rotate(lx * 0.09);
    c.translate(0, -r);
  }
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
  eyes(c, r, lx, ly, '#fff', INK, false);
  if (scare) {
    // a wobbly little mouth, and from the second fright on, beads of sweat
    c.strokeStyle = INK;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-r * 0.28, r * 0.42);
    for (let i = 1; i <= 4; i++) c.lineTo(-r * 0.28 + i * r * 0.14, r * 0.42 + (i % 2 ? -1 : 1) * r * 0.07);
    c.stroke();
    if (scare >= 2) {
      c.fillStyle = '#9fdcff';
      for (let i = 0; i < scare - 1; i++) {
        const fall = ((t / 500 + i * 0.5) % 1) * r * 0.7;
        c.beginPath();
        c.ellipse((i ? -1 : 1) * r * 0.95, -r * 0.5 + fall, r * 0.09, r * 0.15, 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
    }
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

/** A Hilder Beast: Hilder herself (`hilder.ts`), in her bikini shirt, the bikini in her player's colour. */
export function drawBeast(c: Ctx, x: number, y: number, color: string, facing: number, flags: number, t: number): void {
  const r = BODY_R * 1.45;
  const lx = Math.cos(facing);
  const ly = Math.sin(facing);
  shadow(c, x, y + 8, r);
  if (flags & (F_BOOST | F_DASH)) {
    c.strokeStyle = flags & F_DASH ? 'rgba(255,93,115,0.75)' : 'rgba(179,136,255,0.6)';
    c.lineWidth = 3;
    c.beginPath();
    for (const o of [-0.7, -0.25, 0.25, 0.7]) {
      c.moveTo(x - lx * r * 1.1 - ly * r * o, y - ly * r * 1.1 + lx * r * o);
      c.lineTo(x - lx * r * 2.4 - ly * r * o, y - ly * r * 2.4 + lx * r * o);
    }
    c.stroke();
  }
  c.save();
  // standing on her feet: leaning the way she is going, a waddle, and bigger in a dash
  c.translate(x, y + FEET_AT);
  c.rotate(lx * 0.1 + Math.sin(t / 160) * 0.05);
  if (flags & F_DASH) c.scale(1.12, 1.12);
  if (flags & (F_HELD | F_CONVERT)) c.globalAlpha = 0.75;
  const img = hilderSprite(color, (flags & (F_BOOST | F_DASH)) !== 0);
  if (img) c.drawImage(img, -HILDER_W * MID_X, -HILDER_H * FEET_Y, HILDER_W, HILDER_H);
  else {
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

/** A caught Cousin's ghost: a pale sheet with a wavy hem, still wearing its bobble in the player's colour. */
export function drawGhost(c: Ctx, x: number, y: number, color: string, facing: number, t: number): void {
  const r = BODY_R * 1.15;
  const lx = Math.cos(facing);
  const ly = Math.sin(facing);
  c.save();
  c.translate(x, y + Math.sin(t / 420 + x) * 2.5);
  c.globalAlpha = 0.72;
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
  c.fillStyle = color;
  c.beginPath();
  c.arc(0, -r * 1.2, r * 0.24, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.fillStyle = INK;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(side * r * 0.36 + lx * r * 0.15, -r * 0.15 + ly * r * 0.15, r * 0.14, r * 0.22, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.beginPath();
  c.ellipse(lx * r * 0.15, r * 0.3 + ly * r * 0.1, r * 0.13, r * 0.17, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** Whichever the flags say this body is. A Cousin turning into a Beast flickers between the two. */
export function drawBody(c: Ctx, x: number, y: number, color: string, facing: number, flags: number, t: number, walk = -1): void {
  if (flags & F_GHOST) return drawGhost(c, x, y, color, facing, t);
  const turning = flags & F_CONVERT && Math.floor(t / 110) % 2 === 0;
  if (flags & F_BEAST && !turning) drawBeast(c, x, y, color, facing, flags, t);
  else drawCousin(c, x, y, color, facing, flags & ~F_BOOST, t, walk);
}

export function drawPill(c: Ctx, x: number, y: number, t: number, there: boolean): void {
  c.save();
  c.translate(x, y + (there ? Math.sin(t / 300 + x) * 2 : 0));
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

/** A pill that is there to be had catches the eye: a soft light under it and two stars that turn about it and twinkle. */
export function drawPillGlow(c: Ctx, x: number, y: number, t: number, i: number): void {
  c.globalCompositeOperation = 'lighter';
  glow(c, x, y, 30, '255,210,63', 0.22 + 0.08 * Math.sin(t / 260 + i));
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#fff6c9';
  for (let k = 0; k < 2; k++) {
    const a = t / 600 + i * 1.7 + k * Math.PI;
    const sx = x + Math.cos(a) * 15;
    const sy = y - 3 + Math.sin(a) * 9;
    const r = 2 + (0.5 + 0.5 * Math.sin(t / 170 + i + k * 2)) * 3.5;
    c.beginPath();
    c.moveTo(sx, sy - r);
    c.quadraticCurveTo(sx, sy, sx + r, sy);
    c.quadraticCurveTo(sx, sy, sx, sy + r);
    c.quadraticCurveTo(sx, sy, sx - r, sy);
    c.quadraticCurveTo(sx, sy, sx, sy - r);
    c.fill();
  }
}

/** The lamp a Cousin carries, held out the way it is facing. Only our own is drawn: it is what we see by. */
export function drawLantern(c: Ctx, x: number, y: number, facing: number, t: number): void {
  const lx = x + Math.cos(facing) * 15;
  const ly = y + 7 + Math.sin(facing) * 8;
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
  c.globalCompositeOperation = 'lighter';
  glow(c, lx, ly, 20 + Math.sin(t / 80) * 1.5, '255,200,110', 0.55);
  c.globalCompositeOperation = 'source-over';
}

/** The shadow a body at `(x, y)` throws on the floor, away from a light at `(fromX, fromY)`: longer the further off it stands. */
export function drawCastShadow(c: Ctx, fromX: number, fromY: number, x: number, y: number, beast: boolean): void {
  const dx = x - fromX;
  const dy = y - fromY;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const len = (beast ? 62 : 36) * Math.min(1, 0.5 + d / 400);
  const wd = beast ? 15 : 11;
  const by = y + (beast ? 22 : 11);
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath();
  c.moveTo(x - uy * wd, by + ux * wd * 0.6);
  c.lineTo(x + ux * len - uy * wd * 1.3, by + uy * len + ux * wd * 0.8);
  c.lineTo(x + ux * len + uy * wd * 1.3, by + uy * len - ux * wd * 0.8);
  c.lineTo(x + uy * wd, by - ux * wd * 0.6);
  c.fill();
}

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

/** A chore: a crank on a box, with a ring that fills as it is worked. `progress` 0 to 100. */
export function drawTask(c: Ctx, x: number, y: number, progress: number, t: number, busy: boolean): void {
  const done = progress >= 100;
  c.save();
  c.translate(x, y);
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
  } else {
    const a = busy ? t / 110 : 0.6;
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
    c.strokeStyle = 'rgba(0,0,0,0.45)';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(0, 0, 22, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#ffd23f';
    c.beginPath();
    c.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + (progress / 100) * Math.PI * 2);
    c.stroke();
  }
  c.restore();
}

/** A way out: barred until the chores are done, then glowing. */
export function drawExit(c: Ctx, x: number, y: number, open: boolean, t: number): void {
  c.save();
  c.translate(x, y);
  if (open) {
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 46);
    g.addColorStop(0, `rgba(61,220,151,${0.5 + 0.2 * Math.sin(t / 200)})`);
    g.addColorStop(1, 'rgba(61,220,151,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 46, 0, Math.PI * 2);
    c.fill();
  }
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
  c.restore();
}
