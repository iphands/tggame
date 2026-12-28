/**
 * One head of hair: hundreds of strands that hang, sway and are cut, brushed, curled, dyed and
 * washed one point at a time. Pure numbers; `client/src/hairGl.ts` paints them.
 */
import { clamp } from '@tggame/base/shared/num';
import { makeRng } from '@tggame/base/shared/rng';
import { MAX_LEN, MIN_LEN, POINTS, SCENE_H, SEG, groom, growRoots, type Root, type Skull, type StyleId } from './groom.js';
import { HAIR_RADII } from './radii.js';

export const STRANDS = 640;
export const OFFCUTS = 420;

export type Rgb = readonly [number, number, number];

export function rgbOf(hex: string): Rgb {
  const v = Number.parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** What the player can change, and all that undo and saving need to keep. */
export interface Look {
  rest: Float32Array;
  len: Float32Array;
  curl: Float32Array;
  freq: Float32Array;
  col: Uint8Array;
  wet: Float32Array;
  foam: Float32Array;
  /** 0 smooth … 1 fly-away. */
  frizz: Float32Array;
  /** 0 dull … 1 freshly brushed. */
  shine: Float32Array;
  /** 1 where scissors made the end, 0 where it grew to a point. */
  blunt: Float32Array;
}

const LOOK_KEYS = ['rest', 'len', 'curl', 'freq', 'col', 'wet', 'foam', 'frizz', 'shine', 'blunt'] as const;

export type CurlMode = 'straight' | 'wave' | 'curl';
/** Width in pixels and radians per pixel for each setting of the hot tongs. */
const TONGS: Record<CurlMode, { amp: number; freq: number }> = {
  straight: { amp: 0, freq: 0.03 },
  wave: { amp: 15, freq: (Math.PI * 2) / 170 },
  curl: { amp: 14, freq: (Math.PI * 2) / 76 },
};

const smooth = (t: number): number => t * t * (3 - 2 * t);
/** 1 in the middle of a tool, easing to 0 at its rim. */
const falloff = (d: number, r: number): number => (d >= r ? 0 : smooth(1 - d / r));

/** Hair that has been cut off and is on its way to the floor. */
export class Offcuts {
  readonly pos = new Float32Array(OFFCUTS * POINTS * 2);
  readonly prev = new Float32Array(OFFCUTS * POINTS * 2);
  readonly len = new Float32Array(OFFCUTS);
  readonly col = new Uint8Array(OFFCUTS * POINTS * 3);
  readonly curl = new Float32Array(OFFCUTS * POINTS);
  readonly freq = new Float32Array(OFFCUTS);
  readonly wet = new Float32Array(OFFCUTS);
  /** Which strand it came from, so that it keeps its width and grain. */
  readonly from = new Uint16Array(OFFCUTS);
  /** Seconds in the air; below 0 the slot is free. */
  readonly age = new Float32Array(OFFCUTS).fill(-1);
  private next = 0;
  alive = 0;

  slot(): number {
    const i = this.next;
    this.next = (i + 1) % OFFCUTS;
    if (this.age[i] < 0) this.alive++;
    this.age[i] = 0;
    return i;
  }

  step(): void {
    if (!this.alive) return;
    for (let i = 0; i < OFFCUTS; i++) {
      if (this.age[i] < 0) continue;
      this.age[i] += 1 / 60;
      const n = Math.min(POINTS, Math.ceil(this.len[i]) + 2);
      const at = i * POINTS;
      const drift = Math.sin(this.age[i] * 5 + i) * 0.05;
      let top = Infinity;
      for (let j = 0; j < n; j++) {
        const k = (at + j) * 2;
        const x = this.pos[k], y = this.pos[k + 1];
        const vx = (x - this.prev[k]) * 0.985, vy = (y - this.prev[k + 1]) * 0.985;
        this.prev[k] = x; this.prev[k + 1] = y;
        this.pos[k] = x + vx + drift;
        this.pos[k + 1] = y + vy + 0.42;
        top = Math.min(top, y);
      }
      for (let j = 1; j < n; j++) {
        const a = (at + j - 1) * 2, b = (at + j) * 2;
        const dx = this.pos[b] - this.pos[a], dy = this.pos[b + 1] - this.pos[a + 1];
        const d = Math.hypot(dx, dy) || 1;
        const pull = ((d - SEG) / d) * 0.5;
        this.pos[a] += dx * pull; this.pos[a + 1] += dy * pull;
        this.pos[b] -= dx * pull; this.pos[b + 1] -= dy * pull;
      }
      if (top > SCENE_H + 250) { this.age[i] = -1; this.alive--; }
    }
  }

  clear(): void {
    this.age.fill(-1);
    this.alive = 0;
  }
}

export class Hair implements Look {
  readonly count = STRANDS;
  readonly roots: readonly Root[];
  /** Strands before this one hang behind the head and shoulders. */
  readonly firstFront: number;
  readonly pos: Float32Array;
  private readonly prev: Float32Array;
  readonly offcuts = new Offcuts();

  rest = new Float32Array(STRANDS * POINTS * 2);
  len = new Float32Array(STRANDS);
  curl = new Float32Array(STRANDS * POINTS);
  freq = new Float32Array(STRANDS);
  col = new Uint8Array(STRANDS * POINTS * 3);
  wet = new Float32Array(STRANDS * POINTS);
  foam = new Float32Array(STRANDS * POINTS);
  frizz = new Float32Array(STRANDS);
  shine = new Float32Array(STRANDS);
  blunt = new Float32Array(STRANDS);

  /** False once everything has stopped moving: then there is nothing new to draw. */
  moving = true;

  constructor(readonly skull: Skull, readonly seed: number, style: StyleId, colour: Rgb) {
    this.roots = growRoots(STRANDS, seed);
    const front = this.roots.findIndex((root) => root.front);
    this.firstFront = front < 0 ? STRANDS : front;
    this.pos = new Float32Array(this.rest.length);
    this.prev = new Float32Array(this.rest.length);
    for (let k = 0; k < STRANDS * POINTS; k++) this.col.set(colour, k * 3);
    this.restyle(style);
    this.settle();
  }

  // ---- the look: styles, undo

  /** A fresh, full hairstyle. Colour and wetness stay as they are. */
  restyle(style: StyleId): void {
    const g = groom(this.roots, this.skull, style, this.seed);
    this.rest.set(g.rest);
    this.len.set(g.len);
    this.curl.set(g.curl);
    this.freq.set(g.freq);
    this.blunt.fill(0);
    this.shine.fill(0.45);
    const rng = makeRng(this.seed + 7);
    for (let i = 0; i < STRANDS; i++) this.frizz[i] = 0.12 + 0.3 * rng() ** 2;
    this.moving = true;
  }

  copyLook(): Look {
    const out = {} as Record<string, Float32Array | Uint8Array>;
    for (const key of LOOK_KEYS) out[key] = this[key].slice();
    return out as unknown as Look;
  }

  setLook(look: Look): void {
    for (const key of LOOK_KEYS) (this[key] as Float32Array).set(look[key] as Float32Array);
    this.moving = true;
  }

  /** Put every strand where it wants to be, at once. */
  settle(): void {
    this.pos.set(this.rest);
    this.prev.set(this.rest);
    this.moving = true;
  }

  // ---- moving

  /** One sixtieth of a second. `wind` pushes points about; it is given each point and its strand's wetness. */
  step(wind?: (x: number, y: number, wet: number, out: [number, number]) => void): void {
    const { pos, prev, rest, len, wet } = this;
    const push: [number, number] = [0, 0];
    let most = 0;
    for (let i = 0; i < STRANDS; i++) {
      const at = i * POINTS;
      const n = Math.min(POINTS, Math.ceil(len[i]) + 2);
      for (let j = 1; j < n; j++) {
        const k = (at + j) * 2;
        const x = pos[k], y = pos[k + 1];
        const hold = 0.02 + 0.3 * (1 - j / POINTS) ** 3;
        let vx = (x - prev[k]) * 0.86 + (rest[k] - x) * hold;
        let vy = (y - prev[k + 1]) * 0.86 + (rest[k + 1] - y) * hold;
        if (wind) {
          push[0] = 0; push[1] = 0;
          wind(x, y, wet[at + j], push);
          const loose = Math.min(1, j / 5);
          vx += push[0] * loose;
          vy += push[1] * loose;
        }
        prev[k] = x; prev[k + 1] = y;
        pos[k] = x + vx; pos[k + 1] = y + vy;
      }
      // The root is where it grows, whatever happens to the rest.
      pos[at * 2] = rest[at * 2]; pos[at * 2 + 1] = rest[at * 2 + 1];
      // Hair does not stretch: every point follows the one nearer the root.
      for (let j = 1; j < n; j++) {
        const a = (at + j - 1) * 2, b = a + 2;
        const want = Math.hypot(rest[b] - rest[a], rest[b + 1] - rest[a + 1]) || 1;
        const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1];
        const pull = 0.7 * (1 - want / (Math.hypot(dx, dy) || 1));
        pos[b] -= dx * pull; pos[b + 1] -= dy * pull;
        // How far it really went, not how hard it was pushed.
        const went = Math.abs(pos[b] - prev[b]) + Math.abs(pos[b + 1] - prev[b + 1]);
        if (went > most) most = went;
      }
    }
    this.offcuts.step();
    this.moving = most > 0.04 || this.offcuts.alive > 0 || !!wind;
  }

  /** Where a strand is at `t` segments from its root. */
  at(i: number, t: number, out: [number, number]): void {
    const j = Math.min(POINTS - 2, Math.floor(t));
    const f = t - j;
    const k = (i * POINTS + j) * 2;
    out[0] = this.pos[k] + (this.pos[k + 2] - this.pos[k]) * f;
    out[1] = this.pos[k + 1] + (this.pos[k + 3] - this.pos[k + 1]) * f;
  }

  // ---- scissors and clippers

  /**
   * Cut every strand the blade meets on its way from A to B, exactly where it meets it. What is
   * beyond the blade falls. Returns how many strands were cut.
   */
  cut(ax: number, ay: number, bx: number, by: number, r: number = HAIR_RADII.scissors): number {
    const p: [number, number] = [0, 0];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const loX = Math.min(ax, bx) - r - SEG, hiX = Math.max(ax, bx) + r + SEG;
    const loY = Math.min(ay, by) - r - SEG, hiY = Math.max(ay, by) + r + SEG;
    const FINE = 6;
    let cuts = 0;
    for (let i = 0; i < STRANDS; i++) {
      const whole = this.len[i];
      let found = -1;
      for (let j = 0; j < whole && found < 0; j++) {
        const k = (i * POINTS + j) * 2;
        const x = this.pos[k], y = this.pos[k + 1];
        if (x < loX || x > hiX || y < loY || y > hiY) continue;
        for (let s = 0; s < FINE; s++) {
          const t = j + s / FINE;
          if (t > whole) break;
          this.at(i, t, p);
          const along = l2 ? clamp(((p[0] - ax) * dx + (p[1] - ay) * dy) / l2, 0, 1) : 0;
          if (Math.hypot(p[0] - ax - dx * along, p[1] - ay - dy * along) < r) { found = t; break; }
        }
      }
      if (found >= 0 && this.shorten(i, found, dx)) cuts++;
    }
    return cuts;
  }

  /** Clippers: whatever grows under the head of them goes down to fuzz. */
  shave(x: number, y: number, r: number): number {
    let cuts = this.cut(x, y, x, y, r * 0.45);
    for (let i = 0; i < STRANDS; i++) {
      const k = i * POINTS * 2;
      if (Math.hypot(this.pos[k] - x, this.pos[k + 1] - y) < r && this.shorten(i, MIN_LEN, 0)) cuts++;
    }
    return cuts;
  }

  private shorten(i: number, to: number, push: number): boolean {
    const was = this.len[i];
    const now = Math.max(MIN_LEN, to);
    const off = was - now;
    if (off < 0.1) return false;
    this.len[i] = now;
    this.blunt[i] = 1;
    const o = this.offcuts;
    const s = o.slot();
    const p: [number, number] = [0, 0];
    const at = s * POINTS, src = i * POINTS;
    const n = Math.min(POINTS, Math.ceil(off) + 2);
    for (let j = 0; j < POINTS; j++) {
      const t = now + j;
      if (j < n && t <= MAX_LEN) this.at(i, t, p);
      else p[1] += SEG * 0.5;
      const k = (at + j) * 2;
      o.pos[k] = p[0]; o.pos[k + 1] = p[1];
      o.prev[k] = p[0] - clamp(push * 0.02, -1.6, 1.6);
      o.prev[k + 1] = p[1] - 0.4 * (1 - j / POINTS);
      const q = src + Math.min(MAX_LEN, Math.round(t));
      o.col[(at + j) * 3] = this.col[q * 3];
      o.col[(at + j) * 3 + 1] = this.col[q * 3 + 1];
      o.col[(at + j) * 3 + 2] = this.col[q * 3 + 2];
      o.curl[at + j] = this.curl[q];
    }
    o.len[s] = off;
    o.freq[s] = this.freq[i];
    o.wet[s] = this.wet[src + Math.min(MAX_LEN, Math.round(now))];
    o.from[s] = i;
    this.moving = true;
    return true;
  }

  // ---- everything that strokes the hair

  /** Calls `touch` for every visible point within `r`, with how strongly it is touched (0..1). */
  private under(x: number, y: number, r: number, touch: (i: number, j: number, w: number) => void): number {
    let strands = 0;
    for (let i = 0; i < STRANDS; i++) {
      const n = Math.ceil(this.len[i]);
      let hit = false;
      for (let j = 0; j <= n; j++) {
        const k = (i * POINTS + j) * 2;
        const w = falloff(Math.hypot(this.pos[k] - x, this.pos[k + 1] - y), r);
        if (w > 0) { touch(i, j, w); hit = true; }
      }
      if (hit) strands++;
    }
    if (strands) this.moving = true;
    return strands;
  }

  /** Drag the brush: hair follows it, lies smooth, shines, and stays how it was left. */
  brush(x: number, y: number, dx: number, dy: number, r: number = HAIR_RADII.brush): number {
    const touched = new Set<number>();
    const pull = Math.min(1, 26 / (Math.hypot(dx, dy) || 1));
    const mx = dx * pull, my = dy * pull;
    const n = this.under(x, y, r, (i, j, w) => {
      touched.add(i);
      if (!j) return;
      const k = (i * POINTS + j) * 2;
      this.pos[k] += mx * w * 0.5;
      this.pos[k + 1] += my * w * 0.5;
      this.rest[k] += mx * w * 0.34;
      this.rest[k + 1] += my * w * 0.34;
    });
    for (const i of touched) {
      this.frizz[i] *= 0.9;
      this.shine[i] += (1 - this.shine[i]) * 0.1;
      this.comb(i);
    }
    return n;
  }

  /** After a point has been moved: no kinks, and no strand longer than it was. */
  private comb(i: number): void {
    const at = i * POINTS * 2;
    const { rest } = this;
    for (let j = 1; j < POINTS - 1; j++) {
      const k = at + j * 2;
      rest[k] += ((rest[k - 2] + rest[k + 2]) / 2 - rest[k]) * 0.12;
      rest[k + 1] += ((rest[k - 1] + rest[k + 3]) / 2 - rest[k + 1]) * 0.12;
    }
    let px = rest[at], py = rest[at + 1], ox = px, oy = py;
    for (let j = 1; j < POINTS; j++) {
      const k = at + j * 2;
      const dx = rest[k] - ox, dy = rest[k + 1] - oy;
      ox = rest[k]; oy = rest[k + 1];
      const d = Math.hypot(dx, dy) || 1;
      const s = clamp(d, SEG * 0.35, SEG);
      px += (dx / d) * s; py += (dy / d) * s;
      rest[k] = px; rest[k + 1] = py;
    }
  }

  /** Dye soaks in while the brush is on the hair, so a quick stroke blends and a slow one covers. */
  dye(x: number, y: number, colour: Rgb, r: number = HAIR_RADII.dye): number {
    return this.under(x, y, r, (i, j, w) => {
      const k = (i * POINTS + j) * 3;
      const soak = Math.min(1, w * 0.75);
      for (let c = 0; c < 3; c++) {
        const now = this.col[k + c];
        const to = now + (colour[c] - now) * soak;
        this.col[k + c] = Math.abs(colour[c] - to) < 2 ? colour[c] : Math.round(to);
      }
    });
  }

  tongs(x: number, y: number, mode: CurlMode, r: number = HAIR_RADII.tongs): number {
    const want = TONGS[mode];
    const seen = new Set<number>();
    return this.under(x, y, r, (i, j, w) => {
      const k = i * POINTS + j;
      if (!seen.has(i)) {
        seen.add(i);
        if (mode !== 'straight') this.freq[i] += (want.freq * (0.9 + 0.2 * this.roots[i].luck) - this.freq[i]) * 0.3;
        this.frizz[i] *= 0.94;
        this.shine[i] += (1 - this.shine[i]) * 0.05;
      }
      this.curl[k] += (want.amp * Math.min(1, j / 2) - this.curl[k]) * w * 0.3;
    });
  }

  /** The growing tonic. */
  grow(x: number, y: number, r: number = HAIR_RADII.tonic): number {
    const seen = new Set<number>();
    return this.under(x, y, r, (i, _j, w) => {
      if (seen.has(i)) return;
      seen.add(i);
      this.len[i] = Math.min(MAX_LEN, this.len[i] + 0.05 + 0.13 * w);
      this.blunt[i] *= 0.95;
    });
  }

  // ---- washing and drying

  shampoo(x: number, y: number, r: number = HAIR_RADII.shampoo): number {
    return this.under(x, y, r, (i, j, w) => {
      const k = i * POINTS + j;
      this.foam[k] = Math.min(1, this.foam[k] + w * 0.16);
      this.wet[k] = Math.max(this.wet[k], Math.min(1, this.wet[k] + w * 0.05));
    });
  }

  rinse(x: number, y: number, r: number = HAIR_RADII.shower): number {
    const seen = new Set<number>();
    return this.under(x, y, r, (i, j, w) => {
      const k = i * POINTS + j;
      this.foam[k] = Math.max(0, this.foam[k] - w * 0.2);
      this.wet[k] = Math.min(1, this.wet[k] + w * 0.18);
      if (!seen.has(i)) {
        seen.add(i);
        this.frizz[i] *= 0.95;
      }
      // Water runs down.
      if (j < POINTS - 1) {
        this.wet[k + 1] = Math.max(this.wet[k + 1], this.wet[k] * 0.9);
        this.foam[k + 1] = Math.max(0, this.foam[k + 1] - w * 0.08);
      }
    });
  }

  /** `heat` is how fast: a towel takes the worst off, the dryer does the rest. */
  dry(x: number, y: number, r: number, heat: number, floor = 0): number {
    const seen = new Set<number>();
    return this.under(x, y, r, (i, j, w) => {
      const k = i * POINTS + j;
      if (this.wet[k] > floor) this.wet[k] = Math.max(floor, this.wet[k] - w * heat);
      this.foam[k] = Math.max(0, this.foam[k] - w * heat);
      if (!seen.has(i)) {
        seen.add(i);
        this.frizz[i] = Math.min(0.75, this.frizz[i] + 0.004);
      }
    });
  }

  /** The share of the hair you can see that is wet (or foamy), 0..1. */
  share(what: 'wet' | 'foam'): number {
    let sum = 0, all = 0;
    for (let i = 0; i < STRANDS; i++) {
      for (let j = 0; j <= this.len[i]; j++) {
        sum += this[what][i * POINTS + j];
        all++;
      }
    }
    return all ? sum / all : 0;
  }
}
