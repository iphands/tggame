/**
 * Finding a way round the furniture: for Jean Ralphio and Obie, and for bot mice. A house is cut
 * into small squares; for each place worth going to there is one map of how far every square is
 * from it, worked out once and kept, so any number of walkers can follow it for nothing.
 */
import { CAGE_R, HOUSE_H, HOUSE_W, MAX_PLAYERS, VAC_R } from './constants.js';
import type { House } from './houses.js';

const CELL = 20;
const COLS = HOUSE_W / CELL;
const ROWS = HOUSE_H / CELL;
const FAR = 65535;

export type Spot = { x: number; y: number };

/** Is a round thing of radius `r` clear of the furniture and the walls here? */
export function clear(house: House, x: number, y: number, r: number): boolean {
  if (x < r || y < r || x > HOUSE_W - r || y > HOUSE_H - r) return false;
  for (const s of house.solids) {
    const dx = x - Math.max(s.x, Math.min(s.x + s.w, x));
    const dy = y - Math.max(s.y, Math.min(s.y + s.h, y));
    if (dx * dx + dy * dy < r * r) return false;
  }
  return true;
}

function lineClear(house: House, x0: number, y0: number, x1: number, y1: number, r: number): boolean {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10);
  for (let i = 1; i < n; i++) if (!clear(house, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r)) return false;
  return true;
}

type Maps = { free: Map<number, Uint8Array>; flows: Map<string, Uint16Array> };
const kept = new WeakMap<House, Maps>();
const mapsOf = (house: House): Maps => {
  let m = kept.get(house);
  if (!m) kept.set(house, (m = { free: new Map(), flows: new Map() }));
  return m;
};
const mid = (c: number): number => (c + 0.5) * CELL;
const cellOf = (x: number, y: number): number => Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL))) * COLS + Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL)));

function freeOf(house: House, r: number): Uint8Array {
  const { free } = mapsOf(house);
  let f = free.get(r);
  if (!f) {
    f = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < f.length; i++) f[i] = clear(house, mid(i % COLS), mid(Math.floor(i / COLS)), r) ? 1 : 0;
    free.set(r, f);
  }
  return f;
}

/** The free square nearest to a point (which may itself be hard up against something). */
function nearestFree(free: Uint8Array, x: number, y: number): number {
  const at = cellOf(x, y);
  if (free[at]) return at;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < free.length; i++) {
    if (!free[i]) continue;
    const d = Math.hypot(mid(i % COLS) - x, mid(Math.floor(i / COLS)) - y);
    if (d < bestD) [best, bestD] = [i, d];
  }
  return best;
}

const STEPS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]] as const;

/** How far every square is from `(x, y)`, for something of radius `r`. */
function flow(house: House, x: number, y: number, r: number): Uint16Array {
  const free = freeOf(house, r);
  const goal = nearestFree(free, x, y);
  const { flows } = mapsOf(house);
  const key = `${r}|${goal}`;
  const had = flows.get(key);
  if (had) return had;
  const far = new Uint16Array(COLS * ROWS).fill(FAR);
  far[goal] = 0;
  let edge = [goal];
  while (edge.length) {
    const next: number[] = [];
    for (const i of edge) {
      const cx = i % COLS;
      const cy = Math.floor(i / COLS);
      for (const [dx, dy, cost] of STEPS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        const j = ny * COLS + nx;
        if (!free[j] || (dx && dy && (!free[cy * COLS + nx] || !free[ny * COLS + cx]))) continue;
        if (far[i] + cost < far[j]) {
          far[j] = far[i] + cost;
          next.push(j);
        }
      }
    }
    edge = next;
  }
  if (flows.size > 400) flows.clear();
  flows.set(key, far);
  return far;
}

/** Can something of radius `r` get from one to the other at all? */
export const reachable = (house: House, from: Spot, to: Spot, r: number): boolean => flow(house, to.x, to.y, r)[nearestFree(freeOf(house, r), from.x, from.y)] < FAR;

/** Where to head from `(x, y)` to get to `to`: straight there when nothing is in the way, else the furthest point of the way there in sight. */
export function heading(house: House, x: number, y: number, to: Spot, r: number): Spot {
  if (lineClear(house, x, y, to.x, to.y, r - 2)) return to;
  const far = flow(house, to.x, to.y, r);
  let at = nearestFree(freeOf(house, r), x, y);
  let best: Spot = { x: mid(at % COLS), y: mid(Math.floor(at / COLS)) };
  for (let n = 0; n < 26 && far[at] > 0; n++) {
    const cx = at % COLS;
    const cy = Math.floor(at / COLS);
    let to2 = at;
    for (const [dx, dy] of STEPS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const j = ny * COLS + nx;
      if (far[j] < far[to2] && (!dx || !dy || (far[cy * COLS + nx] < FAR && far[ny * COLS + cx] < FAR))) to2 = j;
    }
    if (to2 === at) break;
    at = to2;
    const p = { x: mid(at % COLS), y: mid(Math.floor(at / COLS)) };
    if (!lineClear(house, x, y, p.x, p.y, r - 2)) break;
    best = p;
  }
  return best;
}

const cages = new WeakMap<House, Spot[]>();
/** Where the cages stand: round the mouse hole, out of the vacuum's way, one for every mouse there may be. */
export function cagesOf(house: House): Spot[] {
  const had = cages.get(house);
  if (had) return had;
  const out: Spot[] = [];
  const step = CAGE_R * 2 + 6;
  const { hole, vac } = house;
  const inWay = (x: number, y: number): boolean =>
    !!vac?.some(([ax, ay], i) => {
      const [bx, by] = vac[(i + 1) % vac.length];
      const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      return Math.hypot(ax + (bx - ax) * k - x, ay + (by - ay) * k - y) < VAC_R + CAGE_R + 4;
    });
  for (let ring = 1; ring < 12 && out.length < MAX_PLAYERS; ring++) {
    const n = Math.floor((Math.PI * 2 * ring * step) / step);
    for (let i = 0; i < n && out.length < MAX_PLAYERS; i++) {
      // from straight up, first one side and then the other
      const a = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((Math.PI * 2) / n);
      const p = { x: Math.round(hole.x + Math.cos(a) * ring * step), y: Math.round(hole.y + Math.sin(a) * ring * step) };
      if (clear(house, p.x, p.y, CAGE_R + 2) && !inWay(p.x, p.y) && out.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= CAGE_R * 2)) out.push(p);
    }
  }
  cages.set(house, out);
  return out;
}
