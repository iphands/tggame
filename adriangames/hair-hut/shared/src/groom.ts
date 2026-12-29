/**
 * How hair lies on a head. Every strand starts on a 3D skull, is combed over it, falls off the
 * edge under its own weight, and only then is flattened to the picture. That is why a short cut
 * looks like short hair and not like long hair with the bottom rubbed out.
 *
 * Pure: the same skull, style and seed always give the same hair.
 */
import { clamp } from '@tggame/base/shared/num';
import { makeRng } from '@tggame/base/shared/rng';

/** The picture every customer is painted in; hair lives in the same pixels. */
export const SCENE_W = 1024;
export const SCENE_H = 1248;

/** Points along a strand, and how far apart they are in scene pixels. */
export const POINTS = 22;
export const SEG = 46;
/** The longest a strand can be, in segments. */
export const MAX_LEN = POINTS - 1;
/** Scissors leave at least a tuft; nobody is ever cut bald. */
export const MIN_LEN = 0.5;

export interface Skull {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export const STYLES = [
  { id: 'long', name: 'Long layers' },
  { id: 'bob', name: 'Soft bob' },
  { id: 'pixie', name: 'Pixie' },
  { id: 'curls', name: 'Curls' },
  { id: 'cloud', name: 'Curl cloud' },
  { id: 'mermaid', name: 'Mermaid' },
  { id: 'fringe', name: 'Full fringe' },
  { id: 'quiff', name: 'Quiff' },
  { id: 'braid', name: 'Twin braids' },
  { id: 'bun', name: 'Top bun' },
  { id: 'spacebuns', name: 'Space buns' },
] as const;

export type StyleId = (typeof STYLES)[number]['id'];

export const isStyleId = (value: unknown): value is StyleId =>
  typeof value === 'string' && STYLES.some((style) => style.id === value);

/** Where a strand grows, in units of the skull (x right, y down, z towards us). */
export interface Root {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Drawn over the face and shoulders, not behind them. */
  readonly front: boolean;
  /** 0..1, the strand's own fixed luck. */
  readonly luck: number;
  /** The strand whose lock this one belongs to: hair hangs in locks, not one by one. */
  readonly lock: number;
  /** Where in its wave the strand starts, in radians; a lock waves together. */
  readonly phase: number;
}

/** Strands to a lock, more or less. */
const LOCK = 9;

/** Which strands gather with which: the nearest of a scattering of leaders on the same side. */
function gather(roots: readonly Omit<Root, 'lock' | 'phase'>[], rng: () => number): Root[] {
  const leaders = roots.map((_, i) => i).filter((i) => (i * 7) % LOCK === 0);
  const phases = roots.map(() => rng() * Math.PI * 2);
  return roots.map((root) => {
    let lock = leaders[0], best = Infinity;
    for (const l of leaders) {
      const o = roots[l];
      const d = (o.x - root.x) ** 2 + (o.y - root.y) ** 2 + (o.z - root.z) ** 2 + (o.front === root.front ? 0 : 9);
      if (d < best) { best = d; lock = l; }
    }
    return { ...root, lock, phase: phases[lock] + (root.luck - 0.5) * 1.5 };
  });
}

interface Spec {
  /** Where the parting is, in skull units. */
  part: number;
  /** How far hair stands off the skull. */
  volume: number;
  /** How hard hair is pulled down, per scene pixel. */
  gravity: number;
  /** How much of the first direction points straight out of the head. */
  lift: number;
  /** Hair ends at this height (skull units below the centre), or at `reach` pixels if that is given. */
  cutY?: number;
  /** Ragged ends, in skull units (or as a share of `reach`). */
  ragged: number;
  reach?: (root: Root) => number;
  /** Curl width in pixels, and turns per pixel. */
  curl: number;
  freq: number;
  /** Half the fringe's width in skull units, and where it ends. */
  fringe?: { half: number; y: number; slant: number };
  /** How tightly locks draw together towards their ends, 0..1. */
  gather: number;
  /** Ends turn towards the neck. */
  tuck?: number;
  /** Below the jaw, hair spreads out between these two distances from the middle. */
  spread?: readonly [number, number];
  /** Overrides the comb direction near the skull. */
  comb?: (root: Root, x: number, y: number, z: number) => [number, number, number];
  /** Below this height (skull units) front strands may cross under the chin. */
  clearBelow?: number;
  /** Keep steering with `comb` after the hair has left the skull. */
  combAlways?: boolean;
}

const TAU = Math.PI * 2;

/** Comb every strand towards a bun, swirling round it once it gets there. */
const bunComb = (bx: number, by: number, bz: number, swirl: number) =>
  (_root: Root, x: number, y: number, z: number): [number, number, number] => {
    const dx = bx - x, dy = by - y, dz = bz - z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const near = clamp((0.9 - d) / 0.9, 0, 1);
    return [dx / d - (y - by) * swirl * near, dy / d + (x - bx) * swirl * near, dz / d];
  };

const SPECS: Record<StyleId, Spec> = {
  long: {
    part: 0.14, volume: 0.2, gravity: 0.0095, lift: 0.45, cutY: 3.25, ragged: 0.85, curl: 17, freq: 1 / 270, spread: [0.5, 1.62], gather: 0.6,
    fringe: { half: 0.26, y: -0.04, slant: 1.3 },
  },
  bob: {
    part: 0.14, volume: 0.19, gravity: 0.012, lift: 0.35, cutY: 1.34, ragged: 0.12, curl: 2, freq: 1 / 260, tuck: 0.5, gather: 0.3,
    fringe: { half: 0.4, y: -0.2, slant: 0.7 },
  },
  pixie: {
    part: 0.35, volume: 0.12, gravity: 0.005, lift: 0.5, ragged: 0.4, curl: 2, freq: 1 / 160, gather: 0.6,
    reach: (r) => (r.y < -0.45 ? 190 : 62),
    comb: (r, x, _y, z) => [x < 0.35 ? -0.75 : 0.75, 0.35 - (r.y < -0.8 ? 0.35 : 0), z > 0 ? 0.55 : -0.4],
    fringe: { half: 0.75, y: -0.25, slant: 0.35 },
  },
  curls: {
    part: 0.1, volume: 0.32, gravity: 0.008, lift: 0.7, cutY: 1.85, ragged: 0.4, curl: 17, freq: 1 / 105, spread: [0.7, 1.75], gather: 0.5,
    fringe: { half: 0.3, y: -0.12, slant: 0.9 },
  },
  cloud: {
    part: 0.05, volume: 0.36, gravity: 0.0034, lift: 1.25, ragged: 0.25, curl: 12, freq: 1 / 62, gather: 0.25,
    reach: (r) => 175 + 190 * clamp(r.y + 0.8, 0, 1),
    comb: (r, x, _y, z) => [x * 1.5, r.y * 0.75 + 0.42 + 0.5 * Math.abs(r.x), z * 0.35],
  },
  mermaid: {
    part: 0, volume: 0.22, gravity: 0.0095, lift: 0.4, cutY: 3.6, ragged: 0.6, curl: 19, freq: 1 / 185, spread: [0.45, 1.75], gather: 0.55,
  },
  fringe: {
    part: 0, volume: 0.12, gravity: 0.014, lift: 0.2, cutY: 2.5, ragged: 0.08, curl: 0, freq: 1 / 200, spread: [0.62, 1.3], gather: 0.12,
    fringe: { half: 0.7, y: -0.19, slant: 0 },
  },
  quiff: {
    part: -0.55, volume: 0.12, gravity: 0.0035, lift: 0.7, ragged: 0.3, curl: 2, freq: 1 / 150, gather: 0.7,
    reach: (r) => (r.y < -0.5 ? 165 + 60 * Math.max(0, r.z) : 52),
    comb: (r, x, _y, z) => (r.y < -0.5 ? [0.75, -0.42, z > 0 ? 0.25 : -0.4] : [x * 0.5, 0.9, -0.3]),
  },
  braid: {
    part: 0, volume: 0.09, gravity: 0.0105, lift: 0.22, ragged: 0.02, curl: 10, freq: 1 / 58, gather: 0.95,
    combAlways: true, spread: [0.95, 1.12],
    reach: (r) => 680 + 120 * r.luck,
    comb: (r, x, _y, z) => {
      const side = r.x < 0 ? -1 : 1;
      return [side * 0.9 - x * 0.3, 1, -0.1 - z * 0.2];
    },
  },
  bun: {
    part: 0, volume: 0.15, gravity: 0.0012, lift: 0.24, ragged: 0.12, curl: 8, freq: 1 / 58, gather: 0.45,
    combAlways: true,
    reach: (r) => 310 + 200 * clamp(r.y + 0.8, 0, 1),
    comb: bunComb(0, -1.16, -0.2, 2.2),
  },
  spacebuns: {
    part: 0, volume: 0.16, gravity: 0.0014, lift: 0.28, ragged: 0.14, curl: 9, freq: 1 / 54, gather: 0.4,
    reach: (r) => 240 + 170 * clamp(r.y + 0.8, 0, 1),
    comb: (r, x, y, z) => {
      const side = r.x < 0 ? -1 : 1;
      return bunComb(side * 0.72, -1.12, -0.1, 2.2)(r, x, y, z);
    },
  },
};

/** The lowest the forehead's hairline comes at `x`: above it is hair, below it is face. */
export function hairlineAt(x: number): number {
  const a = Math.abs(x);
  if (a < 0.55) return -0.57 + 0.12 * (a / 0.55) ** 2;
  if (a < 0.86) return -0.45 + 0.33 * ((a - 0.55) / 0.31) ** 1.5;
  return -0.12 + 0.24 * clamp((a - 0.86) / 0.12, 0, 1);
}

/** Roots spread evenly over the scalp, sorted so that whatever lies on top is drawn last. */
export function growRoots(count: number, seed: number): Root[] {
  // A Fibonacci sphere is even everywhere, but how much of it is scalp depends on the hairline:
  // take the smallest sphere with enough scalp on it, then thin out the few too many.
  const scalp = (total: number): [number, number, number][] => {
    const out: [number, number, number][] = [];
    for (let k = 0; k < total; k++) {
      const y = 1 - (2 * (k + 0.5)) / total;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const x = Math.cos(k * 2.399963) * ring;
      const z = Math.sin(k * 2.399963) * ring;
      if (z > 0 ? y < hairlineAt(x) : y < 0.42 + 0.12 * z) out.push([x, y, z]);
    }
    return out;
  };
  let total = count;
  let spots = scalp(total);
  while (spots.length < count) spots = scalp((total += 20));
  const rng = makeRng(seed);
  const roots: (Omit<Root, 'lock' | 'phase'> & { order: number })[] = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = spots[Math.floor((i * spots.length) / count)];
    const front = z > -0.1;
    const luck = rng();
    roots.push({ x, y, z, front, luck, order: (front ? 10 : 0) - y + luck * 0.3 + (front ? 0 : z) });
  }
  roots.sort((a, b) => a.order - b.order);
  return gather(roots.map(({ x, y, z, front, luck }) => ({ x, y, z, front, luck })), rng);
}

export interface Groomed {
  /** Where each point wants to be: count × POINTS × 2. */
  readonly rest: Float32Array;
  readonly len: Float32Array;
  /** Curl width in pixels: count × POINTS. */
  readonly curl: Float32Array;
  /** Curl turns, in radians per pixel. */
  readonly freq: Float32Array;
}

/** How close to the middle of the face hair may hang, by height. */
function faceEdge(y: number): number {
  if (y < -0.4) return 0;
  if (y < 0.05) return 0.9 * ((y + 0.4) / 0.45) ** 0.6;
  if (y < 1) return 0.9 - 0.12 * ((y - 0.05) / 0.95);
  return Math.max(0.42, 0.78 - (y - 1) * 0.32);
}

const STEPS = 6;

/** Comb a whole head into a style. */
export function groom(roots: readonly Root[], skull: Skull, style: StyleId, seed: number): Groomed {
  const spec = SPECS[style];
  const rng = makeRng(seed ^ 0x51f7);
  const n = roots.length;
  const rest = new Float32Array(n * POINTS * 2);
  const len = new Float32Array(n);
  const curl = new Float32Array(n * POINTS);
  const freq = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const root = roots[i];
    const r1 = rng(), r2 = rng(), r3 = rng(), r4 = rng();
    const side = root.x + (r1 - 0.5) * 0.06 < spec.part ? -1 : 1;
    const f = spec.fringe;
    const fringe = !!f && root.z > 0.25 && Math.abs(root.x - spec.part * 0.5) < f.half && root.y < hairlineAt(root.x) + 0.02 && root.y > -0.86;
    // Hair from the top of the head lies over hair from lower down.
    const puff = spec.volume * (0.25 + 0.5 * clamp(-root.y, 0, 1) + 0.45 * r2);
    let { x, y, z } = root;
    let dx = 0, dy = 0, dz = 0;
    let gone = 0;
    let end = MAX_LEN;
    let ended = false;
    const cutAt = spec.cutY === undefined ? 0 : spec.cutY - spec.ragged * r3 * (0.6 + 0.6 * (root.y + 1));
    const reach = spec.reach ? spec.reach(root) * (1 - spec.ragged * r3) : 0;
    const fringeY = f ? f.y + (r3 - 0.5) * 0.12 : 0;
    const wander = (r4 - 0.5) * 0.5;

    const combAt = (): [number, number, number] => {
      if (fringe && f) return [(root.x - spec.part * 0.5) * 0.5 + (side < 0 ? -1 : 1) * f.slant * 0.8, 1, 0.5];
      if (spec.comb) return spec.comb(root, x, y, z);
      // Away from the parting on top, straight down once round the side.
      const top = clamp(-y * 1.5, 0, 1);
      // At the back it hangs straight, so that there is hair behind the neck.
      if (!root.front) return [side * 1.35 * top * top, 0.45 + (1 - top) * 1.1, -0.3];
      return [side * (0.25 + 1.1 * top), 0.45 + (1 - top) * 1.1, z > 0 ? 0.1 * top : -0.25];
    };

    // Start in the comb's direction, lifted off the scalp.
    {
      const c = combAt();
      const dot = c[0] * x + c[1] * y + c[2] * z;
      const lift = spec.lift * (0.5 + r2);
      dx = c[0] - dot * x + x * lift;
      dy = c[1] - dot * y + y * lift;
      dz = c[2] - dot * z + z * lift;
    }

    const at = i * POINTS;
    // Begin a little behind the root: hair from either side then meets over the parting.
    const back = (root.front ? 0.14 : 0.075) / (Math.hypot(dx, dy, dz) || 1);
    // In y-down scene coordinates, the back offset must not move a root below its scalp anchor.
    const rootY = y - dy * back;
    rest[at * 2] = skull.cx + (x - dx * back) * skull.rx;
    rest[at * 2 + 1] = skull.cy + Math.min(y, rootY) * skull.ry;
    const step = SEG / STEPS;
    for (let j = 1; j < POINTS; j++) {
      for (let s = 0; s < STEPS; s++) {
        const rad = Math.hypot(x, y, z) || 1;
        const shell = 1 + puff * clamp(gone / 90, 0, 1);
        const hug = clamp(1.25 + spec.volume - rad, 0, 1) * (y < 0.35 ? 1 : 0);
        if (hug > 0) {
          const c = combAt();
          const w = 0.16 * hug;
          dx += (c[0] + wander * 0.4 - dx) * w;
          dy += (c[1] - dy) * w;
          dz += (c[2] - dz) * w;
        }
        if (spec.combAlways && spec.comb) {
          const c = spec.comb(root, x, y, z);
          const len = Math.hypot(...c) || 1;
          const w = 0.22;
          dx += (c[0] / len - dx) * w;
          dy += (c[1] / len - dy) * w;
          dz += (c[2] / len - dz) * w;
        }
        dy += spec.gravity * step * (1 + gone / 260);
        if (y > 0.4) {
          dx *= 0.93;
          dz *= 0.9;
          if (spec.spread && y > 0.7) {
            const lane = spec.spread[0] + (spec.spread[1] - spec.spread[0]) * clamp((Math.abs(root.x) * (root.front ? 1 : 1.5) + r2 * (root.front ? 0.9 : 0.5) - (root.front ? 0 : 0.3)) / 1.7, 0, 1);
            dx += (Math.sign(x || side) * lane - x) * 0.16;
          }
          if (spec.tuck && y > 0.75) dx -= Math.sign(x) * spec.tuck * 0.1;
        }
        const d = Math.hypot(dx, dy, dz) || 1;
        dx /= d; dy /= d; dz /= d;
        const beforeX = x, beforeY = y;
        x += (dx * step) / skull.rx;
        y += (dy * step) / skull.ry;
        z += (dz * step) / skull.rx;
        // Never inside the head.
        const now = Math.hypot(x, y, z);
        if (now < shell && y < 0.7) {
          const k = shell / now;
          x *= k; y *= k; z *= k;
          const inward = (dx * x + dy * y + dz * z) / (shell * shell);
          if (inward < 0) { dx -= inward * x; dy -= inward * y; dz -= inward * z; }
        }
        // Nor hanging over the face, unless it is a fringe that ends above it or a braid below the chin.
        if (root.front && z > -0.2 && !(fringe && y < fringeY + 0.15)
          && !(spec.clearBelow !== undefined && y > spec.clearBelow)) {
          const edge = faceEdge(y) + 0.06 * r2;
          const lane = x * side;
          if (lane < edge) x += side * (edge - lane) * 0.3;
        }
        gone += Math.hypot((x - beforeX) * skull.rx, (y - beforeY) * skull.ry);
        if (!ended) {
          const done = fringe ? y > fringeY && gone > 40
            : spec.cutY !== undefined ? y > cutAt && gone > 60
              : gone > reach;
          if (done) {
            ended = true;
            end = j - 1 + (s + 1) / STEPS;
          }
        }
      }
      rest[(at + j) * 2] = skull.cx + x * skull.rx;
      rest[(at + j) * 2 + 1] = skull.cy + y * skull.ry;
      curl[at + j] = spec.curl * (0.7 + 0.6 * r1) * clamp((j - 0.4) / 2.2, 0, 1) * (fringe ? 0.45 : 1);
    }
    len[i] = clamp(end, MIN_LEN, MAX_LEN);
    freq[i] = TAU * spec.freq * (0.85 + 0.3 * r4);
  }
  const loose = rest.slice();
  for (let i = 0; i < n; i++) {
    const l = roots[i].lock;
    const a = i * POINTS, b = l * POINTS;
    // The parting may run between a strand and its leader: then they do not hang together.
    const apart = Math.hypot(loose[(a + 4) * 2] - loose[(b + 4) * 2], loose[(a + 4) * 2 + 1] - loose[(b + 4) * 2 + 1]);
    if (l !== i && apart < 110) {
      for (let j = 1; j < POINTS; j++) {
        const t = clamp(j / Math.max(2, len[i]), 0, 1);
        // Past the end is hair that has yet to grow: that hangs looser, or it would grow in as ropes.
        const w = spec.gather * t * t * (3 - 2 * t) * (1 - 0.6 * clamp((j - len[i]) / 4, 0, 1));
        for (let c = 0; c < 2; c++) rest[(a + j) * 2 + c] += (loose[(b + j) * 2 + c] - loose[(a + j) * 2 + c]) * w;
      }
      freq[i] += (freq[l] - freq[i]) * 0.85;
    }
  }
  for (let i = 0; i < n; i++) evenOut(rest, i * POINTS);
  return { rest, len, curl, freq };
}

/** Put a strand's points exactly SEG apart again, keeping each one's direction. */
export function evenOut(rest: Float32Array, at: number): void {
  let px = rest[at * 2], py = rest[at * 2 + 1];
  let ox = px, oy = py;
  for (let j = 1; j < POINTS; j++) {
    const k = (at + j) * 2;
    const nx = rest[k], ny = rest[k + 1];
    let dx = nx - ox, dy = ny - oy;
    const d = Math.hypot(dx, dy);
    if (d < 1e-3) { dx = 0; dy = 1; } else { dx /= d; dy /= d; }
    // A strand coming towards us looks shorter than it is; do not stretch it back out.
    const s = Math.min(SEG, Math.max(SEG * 0.35, d));
    ox = nx; oy = ny;
    px += dx * s; py += dy * s;
    rest[k] = px; rest[k + 1] = py;
  }
}
