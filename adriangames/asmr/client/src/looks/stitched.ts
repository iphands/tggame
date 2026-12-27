/**
 * Stitched: everything is felt, thread, buttons and sequins. The finger holds a needle over the
 * plushie, swings beads on their strings, flips sequins and shoves sprinkles about.
 */
import { continuousHue, wobbleRadius, BOW_PATCH_COUNT, SHELL_PATCH_COUNT, type SceneId } from '../../../shared/src/scenes';
import { stepSpring, type Spring } from '../../../shared/src/looks/spring';
import { makeCanvas, roundRectPath, Surface } from '../render';
import { artPath, lineArt, type ArtName } from './art';

const WOOL = { tomato: '#e2563a', mustard: '#f0b23c', leaf: '#5a9c6c', sky: '#7dbde4', milk: '#fdf6ea', berry: '#a8325e', pink: '#f393ab', navy: '#223a5c' };
const MIX = [WOOL.tomato, WOOL.mustard, WOOL.leaf, WOOL.sky, WOOL.pink, WOOL.milk, WOOL.berry];
const rnd = Math.random;

type Ctx = CanvasRenderingContext2D;

// ---- cloth ----------------------------------------------------------------------------------------

/** Matted wool: thousands of short curly hairs, light and dark, on nothing. Laid over any colour. */
const fuzz = once(() => {
  const S = 220;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d')!;
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const a = rnd() * Math.PI * 2;
    const len = 5 + rnd() * 11;
    g.strokeStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.05 + rnd() * 0.09})` : `rgba(30,10,30,${0.04 + rnd() * 0.08})`;
    g.lineWidth = 0.6 + rnd() * 0.9;
    // Drawn again one tile over wherever a hair crosses the edge, so the tiles meet without a seam.
    for (const ox of x > S - 18 ? [0, -S] : x < 18 ? [0, S] : [0]) {
      for (const oy of y > S - 18 ? [0, -S] : y < 18 ? [0, S] : [0]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len, x + ox + Math.cos(a + 1.2) * len, y + oy + Math.sin(a + 1.2) * len);
        g.stroke();
      }
    }
  }
  return c;
});

const gingham = once(() => {
  const c = makeCanvas(36, 36);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff4ee';
  g.fillRect(0, 0, 36, 36);
  g.fillStyle = 'rgba(214, 62, 62, 0.55)';
  g.fillRect(0, 0, 18, 36);
  g.fillRect(0, 0, 36, 18);
  return c;
});

const dotty = once(() => {
  const c = makeCanvas(34, 34);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f393ab';
  g.fillRect(0, 0, 34, 34);
  g.fillStyle = '#fff6f2';
  for (const [x, y] of [[8.5, 8.5], [25.5, 25.5]]) {
    g.beginPath();
    g.arc(x, y, 4.6, 0, Math.PI * 2);
    g.fill();
  }
  return c;
});

function once<T>(make: () => T): () => T {
  let had: T | undefined;
  return () => (had ??= make());
}

type Cloth = { fill: string | HTMLCanvasElement; thread?: string; lift?: number; puff?: boolean };

/** Lay a piece of felt: its shadow, its colour, its hairs, and a little light on the upper edge. */
function lay(g: Ctx, shape: Path2D, cloth: Cloth): void {
  const lift = cloth.lift ?? 5;
  if (lift) {
    g.save();
    g.translate(lift * 0.5, lift);
    g.fillStyle = 'rgba(28, 14, 34, 0.26)';
    g.fill(shape);
    g.restore();
  }
  g.fillStyle = typeof cloth.fill === 'string' ? cloth.fill : g.createPattern(cloth.fill, 'repeat')!;
  g.fill(shape);
  g.fillStyle = g.createPattern(fuzz(), 'repeat')!;
  g.fill(shape);
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  g.stroke(shape);
}

/** Running stitches along a line: each thread sits in its own little dent. */
function sew(g: Ctx, line: Path2D, colour: string, width = 2.8, dash: [number, number] = [9, 7]): void {
  g.save();
  g.lineCap = 'round';
  g.setLineDash(dash);
  g.translate(0.8, 1.6);
  g.lineWidth = width + 0.8;
  g.strokeStyle = 'rgba(28, 14, 34, 0.32)';
  g.stroke(line);
  g.translate(-0.8, -1.6);
  g.lineWidth = width;
  g.strokeStyle = colour;
  g.stroke(line);
  g.restore();
}

const rounded = (x: number, y: number, w: number, h: number, r: number): Path2D => {
  const p = new Path2D();
  roundRectPath(p as unknown as Ctx, x, y, w, h, Math.min(r, w / 2, h / 2));
  return p;
};
const disc = (x: number, y: number, r: number): Path2D => {
  const p = new Path2D();
  p.arc(x, y, r, 0, Math.PI * 2);
  return p;
};
/** A flower, a cloud or a sun: `n` lobes round a middle. */
const lobes = (x: number, y: number, r: number, n: number, deep: number, turn = 0): Path2D => {
  const p = new Path2D();
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const q = r * (1 - deep + deep * Math.abs(Math.cos((a * n) / 2)));
    p.lineTo(x + Math.cos(a + turn) * q, y + Math.sin(a + turn) * q);
  }
  p.closePath();
  return p;
};

function sheet(g: Ctx, w: number, h: number, colour: string): void {
  const all = new Path2D();
  all.rect(0, 0, w, h);
  lay(g, all, { fill: colour, lift: 0 });
}

/** A round thing worked out once and stamped many times. */
function stamp(size: number, draw: (g: Ctx, s: number) => void): HTMLCanvasElement {
  const c = makeCanvas(size, size);
  draw(c.getContext('2d')!, size);
  return c;
}

const beadStamps = once(() =>
  [WOOL.tomato, WOOL.mustard, '#2f9e8f', WOOL.sky, WOOL.pink, '#fff7ea', '#c98a52'].map((colour) =>
    stamp(64, (g, s) => {
      const c = s / 2;
      g.fillStyle = colour;
      g.fill(disc(c, c, c - 3));
      const dark = g.createRadialGradient(c * 0.75, c * 0.65, 2, c, c, c - 3);
      dark.addColorStop(0, 'rgba(255,255,255,0.75)');
      dark.addColorStop(0.28, 'rgba(255,255,255,0.12)');
      dark.addColorStop(0.7, 'rgba(30,10,40,0.06)');
      dark.addColorStop(1, 'rgba(30,10,40,0.42)');
      g.fillStyle = dark;
      g.fill(disc(c, c, c - 3));
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.ellipse(c * 1.25, c * 1.42, 8, 4, -0.7, 0, Math.PI * 2);
      g.fill();
    }),
  ),
);

const buttonStamps = once(() =>
  [WOOL.tomato, WOOL.mustard, '#2f9e8f', '#fff3dd', WOOL.berry, '#3f74b8', '#c98a52'].map((colour) =>
    stamp(144, (g, s) => {
      const c = s / 2;
      const r = c - 8;
      g.fillStyle = 'rgba(20, 12, 34, 0.30)';
      g.fill(disc(c + 3, c + 6, r));
      g.fillStyle = colour;
      g.fill(disc(c, c, r));
      const rim = g.createLinearGradient(c - r, c - r, c + r, c + r);
      rim.addColorStop(0, 'rgba(255,255,255,0.65)');
      rim.addColorStop(0.5, 'rgba(255,255,255,0)');
      rim.addColorStop(1, 'rgba(20,8,30,0.42)');
      g.strokeStyle = rim;
      g.lineWidth = 9;
      g.stroke(disc(c, c, r - 5));
      // the dished middle: lit the other way round
      const dish = g.createLinearGradient(c - r, c - r, c + r, c + r);
      dish.addColorStop(0.15, 'rgba(20,8,30,0.34)');
      dish.addColorStop(0.55, 'rgba(255,255,255,0.05)');
      dish.addColorStop(0.9, 'rgba(255,255,255,0.45)');
      g.fillStyle = dish;
      g.fill(disc(c, c, r * 0.66));
      const holes = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [c + x * r * 0.2, c + y * r * 0.2]);
      g.fillStyle = 'rgba(20, 8, 26, 0.72)';
      for (const [x, y] of holes) g.fill(disc(x, y, r * 0.095));
      g.lineCap = 'round';
      for (const [a, b] of [[0, 2], [1, 3]]) {
        for (const [col, w, o] of [['rgba(20,8,26,0.4)', 7, 2], [colour === '#fff3dd' ? WOOL.tomato : '#fffaf0', 5.5, 0]] as const) {
          g.strokeStyle = col;
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(holes[a][0], holes[a][1] + o);
          g.lineTo(holes[b][0], holes[b][1] + o);
          g.stroke();
        }
      }
    }),
  ),
);

/** One side of a sequin in a few lights, dull to dazzling. */
const sequinSides = once(() =>
  (
    [
      ['#0c4f8c', '#2d93d8', '#bfe8ff'],
      ['#b5651a', '#ffbe3d', '#fff6cf'],
    ] as const
  ).map(([dark, mid, light]) =>
    [0, 1, 2, 3].map((k) =>
      stamp(64, (g, s) => {
        const c = s / 2;
        const f = g.createLinearGradient(6, 4, s - 8, s - 4);
        f.addColorStop(0, k > 1 ? light : mid);
        f.addColorStop(0.2 + k * 0.12, k > 2 ? light : mid);
        f.addColorStop(0.72, k ? mid : dark);
        f.addColorStop(1, dark);
        g.fillStyle = f;
        g.fill(disc(c, c, c - 1));
        g.strokeStyle = 'rgba(255,255,255,0.45)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(c, c, c - 3, Math.PI * 0.9, Math.PI * 1.75);
        g.stroke();
        g.strokeStyle = 'rgba(10,10,40,0.35)';
        g.beginPath();
        g.arc(c, c, c - 2, 0, Math.PI * 0.75);
        g.stroke();
        g.fillStyle = 'rgba(10, 14, 40, 0.55)';
        g.fill(disc(c, 9, 3));
      }),
    ),
  ),
);

const sprinkleStamps = once(() =>
  ['#e2563a', '#f7c948', '#4fae7b', '#4a8fd6', '#ffffff', '#c2397a', '#f58a3c'].map((colour) =>
    stamp(64, (g, s) => {
      const y = s / 2;
      g.lineCap = 'round';
      for (const [col, w, o] of [['rgba(70, 20, 50, 0.28)', 15, 4], [colour, 14, 0], ['rgba(255,255,255,0.6)', 3.4, -3.4]] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(14 + (w < 5 ? 3 : 0), y + o);
        g.lineTo(s - 14 - (w < 5 ? 8 : 0), y + o);
        g.stroke();
      }
    }),
  ),
);

// ---- the surface ----------------------------------------------------------------------------------

type Strand = { x: number; n: number; off: Float32Array; vel: Float32Array; kinds: number[]; end: number };
type Thread = { pts: { x: number; y: number }[]; colour: string; born: number };
type Loose = { x: number; y: number; vx: number; vy: number; a: number; va: number; r: number; kind: number };
type Sequin = { x: number; y: number; side: number; flip: number; glint: number };
type Sprinkle = { x: number; y: number; hx: number; hy: number; a: number; kind: number; k: number };

const BEAD = 25; // px from one bead to the next down a string
const ROD = 30;
const GONE = 2300; // ms a button stays off
const SEWN = 420;

export class StitchedSurface extends Surface {
  private squash: Spring = { pos: 0, v: 0 };
  private leanX: Spring = { pos: 0, v: 0 };
  private leanY: Spring = { pos: 0, v: 0 };
  private threads: Thread[] = [];
  private threadNo = 0;
  private needle = 0;
  private strings: Strand[] = [];
  private loose: Loose[] = [];
  private sequins: Sequin[] = [];
  private sequinSize = 26;
  private sprinkles: Sprinkle[] = [];
  private bounce: Spring[] = Array.from({ length: 12 }, () => ({ pos: 0, v: 0 }));
  private stickers = new Map<string, HTMLCanvasElement>();

  override resize(): void {
    super.resize();
    this.layOut();
  }

  override setScene(scene: SceneId): void {
    super.setScene(scene);
    this.threads = [];
    this.loose = [];
    this.layOut();
  }

  private layOut(): void {
    const { w, h } = this;
    if (w <= 0) return;
    if (this.scene === 'rain') {
      const n = Math.max(7, Math.round(w / 44));
      this.strings = Array.from({ length: n }, (_, i) => {
        const len = Math.max(3, Math.floor((h - ROD - 40) / BEAD - rnd() * (h * 0.3) / BEAD));
        const run = Math.floor(rnd() * 7);
        return {
          x: ((i + 0.5) * w) / n,
          n: len,
          off: new Float32Array(len),
          vel: new Float32Array(len),
          kinds: Array.from({ length: len }, (_, k) => (k % 5 === 4 ? 5 : (run + Math.floor(k / 5)) % 7)),
          end: Math.floor(rnd() * 5),
        };
      });
    } else if (this.scene === 'paper') {
      const s = (this.sequinSize = Math.max(24, Math.sqrt((w * h) / 1150) * 1.16));
      this.sequins = [];
      const step = s * 0.9;
      const row = s * 0.7;
      for (let j = 0; j * row < h + s; j++) {
        for (let i = 0; i * step < w + s; i++) {
          const x = (i + (j % 2) * 0.5) * step;
          const y = j * row;
          // A heart is stroked in to begin with, to show there are two sides.
          const u = (x - w / 2) / (Math.min(w, h) * 0.3);
          const v = -(y - h * 0.47) / (Math.min(w, h) * 0.3);
          const heart = (u * u + v * v - 1) ** 3 - u * u * v * v * v < 0;
          this.sequins.push({ x, y, side: heart ? 1 : -1, flip: heart ? 1 : -1, glint: rnd() });
        }
      }
    } else if (this.scene === 'sand') {
      const n = Math.min(1500, Math.round((w * h) / 340));
      this.sprinkles = Array.from({ length: n }, () => {
        const x = rnd() * w;
        const y = rnd() * h;
        return { x, y, hx: x, hy: y, a: rnd() * Math.PI, kind: Math.floor(rnd() * 7), k: 0.8 + rnd() * 0.35 };
      });
    }
  }

  protected override makeBubbles(): void {
    super.makeBubbles();
    // Buttons sit straighter than bubbles, and closer to one size.
    for (const b of this.bubbles) b.r = 31 + rnd() * 5;
  }

  // ---- the finger

  protected override touched(x: number, y: number, dx: number, dy: number, poke: boolean): void {
    const dist = Math.hypot(dx, dy);
    if (dist > 1) this.needle = Math.atan2(dy, dx);
    if (this.scene === 'slime' && this.slimeAction === 'slime') {
      if (poke) {
        this.squash.v += 5;
        this.threads.push({ pts: [{ x, y }], colour: ['#fffaf0', WOOL.navy, WOOL.tomato, WOOL.mustard][this.threadNo++ % 4], born: performance.now() });
        if (this.threads.length > 9) this.threads.shift();
      } else {
        this.leanX.v += dx * 5;
        this.leanY.v += dy * 5;
        const pts = this.threads[this.threads.length - 1]?.pts;
        const last = pts?.[pts.length - 1];
        if (pts && last && Math.hypot(x - last.x, y - last.y) > 7) pts.push({ x, y });
      }
    } else if (this.scene === 'paper' && !poke && dist > 0.5) {
      // Up or right shows gold, down or left shows blue: whichever way the stroke mostly goes.
      const side = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : -Math.sign(dy);
      const r = Math.max(34, this.sequinSize * 1.7);
      for (const s of this.sequins) if (segDist(s.x, s.y, x - dx, y - dy, x, y) < r) s.side = side;
    } else if (this.scene === 'sand') {
      const n = Math.max(1, Math.ceil(dist / 14));
      for (let i = 1; i <= n; i++) this.shove(x - dx + (dx * i) / n, y - dy + (dy * i) / n);
    } else if (this.scene === 'rain') {
      const kick = poke ? 160 : 0;
      for (const s of this.strings) {
        for (let i = 0; i < s.n; i++) {
          const bx = s.x + s.off[i];
          const by = ROD + (i + 1) * BEAD;
          const d = segDist(bx, by, x - dx, y - dy, x, y);
          if (d < 46) s.vel[i] += (1 - d / 46) * (dx * 26 + Math.sign(bx - x || 1) * kick);
        }
      }
    }
  }

  private shove(x: number, y: number): void {
    const R = 44;
    for (const s of this.sprinkles) {
      const dx = s.x - x;
      const dy = s.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d >= R) continue;
      const push = (R - d) * 0.6;
      s.x += (dx / d) * push;
      s.y += (dy / d) * push;
      s.a += (s.k - 0.97) * push * 0.6;
    }
  }

  override touch(x: number, y: number, poke = false): boolean {
    const popped = super.touch(x, y, poke);
    if (popped) {
      const b = this.bubbles.reduce((a, c) => (c.poppedAt > a.poppedAt ? c : a));
      this.loose.push({ x: b.x, y: b.y, vx: (rnd() - 0.5) * 260, vy: -260 - rnd() * 160, a: 0, va: (rnd() - 0.5) * 14, r: b.r, kind: this.kindOf(b.phase) });
      b.phase = rnd() * Math.PI * 2; // the next one is another colour
    }
    return popped;
  }

  override pressKey(index: number): void {
    super.pressKey(index);
    this.bounce[index].v -= 4.2;
  }

  private kindOf(phase: number): number {
    return Math.floor((phase / (Math.PI * 2)) * 7) % 7;
  }

  // ---- behind it all

  protected override paintBackground(g: Ctx): void {
    const { w, h } = this;
    const m = Math.min(w, h);
    if (this.scene === 'slime') {
      sheet(g, w, h, '#a5d3c4');
      // a scatter of felt flowers and leaves, kept clear of the middle
      const spots = [[0.1, 0.16], [0.9, 0.18], [0.07, 0.62], [0.93, 0.66], [0.2, 0.9], [0.8, 0.92], [0.28, 0.1], [0.74, 0.07]];
      spots.forEach(([fx, fy], i) => {
        const x = fx * w;
        const y = fy * h;
        const r = m * (0.055 + (i % 3) * 0.014);
        for (const side of [-1, 1]) {
          const leaf = new Path2D();
          const a = i * 1.3 + side * 0.9;
          const tx = x + Math.cos(a) * r * 2;
          const ty = y + Math.sin(a) * r * 2;
          leaf.moveTo(x, y);
          leaf.quadraticCurveTo(x + Math.cos(a - 0.6) * r * 1.4, y + Math.sin(a - 0.6) * r * 1.4, tx, ty);
          leaf.quadraticCurveTo(x + Math.cos(a + 0.6) * r * 1.4, y + Math.sin(a + 0.6) * r * 1.4, x, y);
          lay(g, leaf, { fill: WOOL.leaf, lift: 3 });
          const vein = new Path2D();
          vein.moveTo(x, y);
          vein.lineTo(tx, ty);
          sew(g, vein, '#d7ecc9', 2, [6, 6]);
        }
        lay(g, lobes(x, y, r * 1.15, 5 + (i % 2), 0.36, i), { fill: [WOOL.milk, WOOL.mustard, WOOL.pink, WOOL.sky][i % 4], lift: 4 });
        lay(g, disc(x, y, r * 0.4), { fill: [WOOL.tomato, WOOL.berry, WOOL.mustard, WOOL.milk][i % 4], lift: 2 });
        sew(g, disc(x, y, r * 0.27), '#fff8ec', 2, [4, 5]);
      });
    } else if (this.scene === 'rain') {
      sheet(g, w, h, '#33598a');
      for (const [fx, fy, s] of [[0.16, 0.3, 1], [0.58, 0.2, 0.75], [0.87, 0.42, 1.1], [0.36, 0.62, 0.8], [0.74, 0.8, 0.95]]) {
        const x = fx * w;
        const y = fy * h;
        const r = m * 0.11 * s;
        const cloud = new Path2D();
        cloud.arc(x - r, y, r * 0.7, Math.PI * 0.5, Math.PI * 1.45);
        cloud.arc(x - r * 0.1, y - r * 0.5, r * 0.85, Math.PI * 1.1, Math.PI * 1.9);
        cloud.arc(x + r, y, r * 0.7, Math.PI * 1.5, Math.PI * 0.5);
        cloud.closePath();
        lay(g, cloud, { fill: '#6f95c2', lift: 4 });
      }
    } else if (this.scene === 'bubbles') {
      sheet(g, w, h, '#f7d9c9');
      g.fillStyle = 'rgba(226, 86, 58, 0.20)';
      for (let x = 0; x < w; x += 44) g.fillRect(x, 0, 16, h);
      g.fillStyle = 'rgba(63, 116, 184, 0.16)';
      for (let y = 0; y < h; y += 44) g.fillRect(0, y, w, 16);
    } else if (this.scene === 'paper') {
      sheet(g, w, h, WOOL.navy);
    } else if (this.scene === 'keys') {
      sheet(g, w, h, '#f4e3c8');
      for (const y of [0.24, 0.76]) {
        const cord = new Path2D();
        cord.moveTo(0, h * y);
        cord.lineTo(w, h * y);
        g.strokeStyle = 'rgba(40, 20, 30, 0.25)';
        g.lineWidth = 15;
        g.stroke(cord);
        g.strokeStyle = WOOL.tomato;
        g.lineWidth = 11;
        g.stroke(cord);
        sew(g, cord, '#ffd9c4', 3, [5, 8]);
      }
    } else {
      // icing, with a swirl left by the knife
      sheet(g, w, h, '#fbc3d0');
      g.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const y = (i / 25) * h * 1.1;
        for (const [c, o] of [['rgba(255,255,255,0.32)', 0], ['rgba(196, 84, 122, 0.13)', 9]] as const) {
          g.strokeStyle = c;
          g.lineWidth = 9;
          g.beginPath();
          g.moveTo(-10, y + o);
          for (let x = 0; x <= w + 20; x += 24) g.lineTo(x, y + o + Math.sin(x / 90 + i * 0.8) * 13);
          g.stroke();
        }
      }
    }
    // The whole picture is stitched down along its edge.
    if (this.scene !== 'paper') sew(g, rounded(11, 11, w - 22, h - 22, 20), '#fffaf0', 3.2, [12, 9]);
  }

  // ---- the plushie

  /** The plushie's edge, or a slice of it, as it is being squeezed and leaned on. */
  private edge(t: number, scale = 1, a0 = 0, a1 = Math.PI * 2): Path2D {
    const { cx, cy, r } = this.blob();
    const p = new Path2D();
    const slice = a1 - a0 < 6.2;
    if (slice) p.moveTo(...this.bend(cx, cy));
    const n = slice ? 9 : 48;
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const q = wobbleRadius(1, a, t * 0.5, 0.03) * scale;
      p.lineTo(...this.bend(cx + Math.cos(a) * r * 1.05 * q, cy + Math.sin(a) * r * 0.92 * q));
    }
    p.closePath();
    return p;
  }

  private bend(x: number, y: number): [number, number] {
    const { cx, cy, r } = this.blob();
    const s = this.squash.pos;
    const up = (cy + r * 0.92 - y) / (r * 1.84); // the bottom stays put; the top gives
    return [cx + (x - cx) * (1 + s * 0.8) + this.leanX.pos * up, cy + (y - cy) * (1 - s) + s * r * 0.5 + this.leanY.pos * 0.35 * up];
  }

  protected override drawSlime(now: number, dt: number): void {
    const { ctx } = this;
    this.drawBackground();
    const { cx, cy, r } = this.blob();
    const t = (now / 1000) * this.ambient();
    const pressed = this.held && this.slimeAction === 'slime';
    stepSpring(this.squash, pressed ? 0.07 : 0, 170, 9, dt);
    stepSpring(this.leanX, 0, 90, 7, dt);
    stepSpring(this.leanY, 0, 90, 7, dt);
    this.squash.pos = Math.max(-0.2, Math.min(0.25, this.squash.pos));
    const cap = r * 0.35;
    this.leanX.pos = Math.max(-cap, Math.min(cap, this.leanX.pos));
    this.leanY.pos = Math.max(-cap, Math.min(cap, this.leanY.pos));
    const hue = continuousHue(this.slimeStep);

    const body = this.edge(t);
    const wool = `hsl(${hue}, 80%, 73%)`;
    ctx.fillStyle = 'rgba(28, 40, 40, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy + r * 0.92, r * 0.98, r * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    if (this.bowRemaining() === 0) {
      // Two ears, sewn on behind, that nod when it is squeezed.
      for (const side of [-1, 1]) {
        const [ex, ey] = this.bend(cx + side * r * 0.62, cy - r * 0.76);
        const tip = r * 0.3 * (1 + this.squash.pos);
        lay(ctx, disc(ex, ey, tip), { fill: wool, lift: 6 });
        lay(ctx, disc(ex, ey, tip * 0.6), { fill: '#fff0ea', lift: 0 });
      }
    }
    lay(ctx, body, { fill: wool, lift: 7 });
    // stuffed: darker toward the seam, lighter where it swells toward the lamp
    const [bx, by] = this.bend(cx, cy);
    const puff = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.35, r * 0.1, bx, by, r * 1.06);
    puff.addColorStop(0, 'rgba(255,255,255,0.36)');
    puff.addColorStop(0.45, 'rgba(255,255,255,0.04)');
    puff.addColorStop(0.8, `hsla(${hue - 8}, 75%, 45%, 0.12)`);
    puff.addColorStop(1, `hsla(${hue - 14}, 75%, 36%, 0.42)`);
    ctx.fillStyle = puff;
    ctx.fill(body);
    sew(ctx, this.edge(t, 0.91), `hsl(${hue}, 70%, 92%)`, 3);

    ctx.save();
    ctx.clip(body);
    const density = this.charmDensity();
    for (const c of this.charms) {
      const at = this.stepCharm(c, dt, cx, cy, r * 0.92, r * 0.8);
      const s = this.sticker(c.charmId);
      if (!s) continue;
      const [x, y] = this.bend(at.x, at.y);
      const size = r * c.sizeFrac * 2.7 * density;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(c.spinAngle);
      ctx.drawImage(s, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
    ctx.restore();

    this.drawFace(cx, cy, r, pressed);
    this.drawThreads(now);
    this.shellPatches.forEach((p, i) => {
      if (p.gone) return;
      const a0 = -Math.PI + (i / SHELL_PATCH_COUNT) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / SHELL_PATCH_COUNT;
      const slice = this.edge(t, 1.0, a0 + 0.008, a1 - 0.008);
      lay(ctx, slice, { fill: i % 2 ? '#cf9150' : '#dba263', lift: 3 });
      for (const d of p.dots) {
        const a = a0 + ((d.ang / (Math.PI * 2)) * 0.7 + 0.15) * (a1 - a0);
        const [x, y] = this.bend(cx + Math.cos(a) * r * d.rad, cy + Math.sin(a) * r * 0.88 * d.rad);
        lay(ctx, disc(x, y, r * 0.034), { fill: '#6b3d22', lift: 1.5 });
      }
      sew(ctx, this.edge(t, 0.9, a0 + 0.07, a1 - 0.07), '#fff0d2', 2.4, [7, 6]);
    });
    this.bowPatches.forEach((p, i) => {
      if (p.gone) return;
      const a0 = -Math.PI + (i / BOW_PATCH_COUNT) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / BOW_PATCH_COUNT;
      const mid = (a0 + a1) / 2;
      ctx.save();
      // A peeled corner swings out and up, hanging on by its last stitches.
      ctx.translate(cx + Math.cos(mid) * r, cy + Math.sin(mid) * r * 0.9);
      ctx.rotate(p.progress * 0.5 * (i % 2 ? 1 : -1));
      ctx.scale(1 - p.progress * 0.22, 1 - p.progress * 0.22);
      ctx.translate(-cx - Math.cos(mid) * r * (1 - p.progress * 0.3), -cy - Math.sin(mid) * r * 0.9 * (1 - p.progress * 0.3));
      const slice = this.edge(t, 1.03, a0, a1);
      lay(ctx, slice, { fill: i % 2 ? gingham() : dotty(), lift: 4 + p.progress * 14 });
      sew(ctx, this.edge(t, 0.95, a0 + 0.06, a1 - 0.06), i % 2 ? WOOL.berry : '#fff6f2', 2.4, [8, 6]);
      ctx.restore();
    });
    if (this.bowRemaining() > 0) this.drawBow(cx, cy, r, t);
    this.drawStuffing(now, dt);
    if (pressed) this.drawNeedle();
  }

  /** Asleep, until somebody touches it. */
  private drawFace(cx: number, cy: number, r: number, awake: boolean): void {
    const { ctx } = this;
    const at = (x: number, y: number): [number, number] => this.bend(cx + x * r, cy + y * r);
    for (const side of [-1, 1]) {
      lay(ctx, disc(...at(side * 0.46, 0.2), r * 0.115), { fill: '#ff8fa3', lift: 1.5 });
      if (awake) {
        const [x, y] = at(side * 0.27, 0.02);
        ctx.fillStyle = '#2b1f33';
        ctx.fill(disc(x, y, r * 0.058));
        ctx.fillStyle = '#fff';
        ctx.fill(disc(x - r * 0.018, y - r * 0.02, r * 0.019));
      } else {
        const lid = new Path2D();
        lid.moveTo(...at(side * 0.36, 0.01));
        lid.quadraticCurveTo(...at(side * 0.27, 0.1), ...at(side * 0.18, 0.01));
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(3, r * 0.026);
        ctx.strokeStyle = '#2b1f33';
        ctx.stroke(lid);
      }
    }
    const smile = new Path2D();
    smile.moveTo(...at(-0.09, 0.14));
    smile.quadraticCurveTo(...at(-0.045, awake ? 0.25 : 0.2), ...at(0, 0.14));
    smile.quadraticCurveTo(...at(0.045, awake ? 0.25 : 0.2), ...at(0.09, 0.14));
    ctx.lineWidth = Math.max(2.6, r * 0.022);
    ctx.strokeStyle = '#2b1f33';
    ctx.stroke(smile);
  }

  private drawBow(cx: number, cy: number, r: number, t: number): void {
    const { ctx } = this;
    const ky = cy - r * 0.6;
    const sway = Math.sin(t * 1.1) * 0.03;
    for (const side of [-1, 1]) {
      const tail = new Path2D();
      tail.moveTo(cx + side * r * 0.04, ky);
      tail.bezierCurveTo(cx + side * r * 0.3, ky + r * 0.25, cx + side * r * 0.2, ky + r * 0.6, cx + side * r * (0.4 + sway), ky + r * 0.95);
      tail.lineTo(cx + side * r * (0.5 + sway), ky + r * 0.8);
      tail.lineTo(cx + side * r * (0.63 + sway), ky + r * 0.86);
      tail.bezierCurveTo(cx + side * r * 0.42, ky + r * 0.5, cx + side * r * 0.46, ky + r * 0.2, cx + side * r * 0.08, ky - r * 0.03);
      tail.closePath();
      lay(ctx, tail, { fill: WOOL.tomato, lift: 6 });
    }
    for (const side of [-1, 1]) {
      const loop = (k: number): Path2D => {
        const p = new Path2D();
        const mx = cx + side * r * 0.38;
        const q = (x: number, y: number): [number, number] => [mx + (cx + side * r * x - mx) * k, ky + r * y * k];
        p.moveTo(...q(0.02, 0));
        p.bezierCurveTo(...q(0.22, -0.42), ...q(0.76, -0.5 + sway), ...q(0.8, -0.1));
        p.bezierCurveTo(...q(0.8, 0.28), ...q(0.3, 0.28), ...q(0.02, 0));
        p.closePath();
        return p;
      };
      lay(ctx, loop(1), { fill: WOOL.tomato, lift: 8 });
      sew(ctx, loop(0.8), '#ffe6d6', 2.8);
      ctx.strokeStyle = 'rgba(90, 14, 20, 0.35)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const [ex, ey] of [[0.3, -0.12], [0.33, -0.01], [0.28, 0.08]]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * r * 0.1, ky + r * ey * 0.35);
        ctx.quadraticCurveTo(cx + side * r * 0.2, ky + r * ey * 0.7, cx + side * r * ex, ky + r * ey);
        ctx.stroke();
      }
    }
    const b = buttonStamps()[1];
    const s = r * 0.37;
    ctx.drawImage(b, cx - s / 2, ky - s / 2, s, s);
  }

  private drawThreads(now: number): void {
    const { ctx } = this;
    this.threads.forEach((th, i) => {
      // After a while the thread is drawn out again from the end it began at.
      const live = i === this.threads.length - 1 && this.held;
      if (!live && now - th.born > 14000 && th.pts.length) th.pts.splice(0, 1);
      if (th.pts.length < 2) return;
      const line = new Path2D();
      th.pts.forEach((p) => line.lineTo(...this.bend(p.x, p.y)));
      sew(ctx, line, th.colour, 4.2, [11, 9]);
    });
    this.threads = this.threads.filter((th, i) => th.pts.length > 0 || i === this.threads.length - 1);
  }

  private drawNeedle(): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(this.lastX, this.lastY);
    ctx.rotate(this.needle);
    ctx.fillStyle = 'rgba(20, 20, 40, 0.28)';
    ctx.beginPath();
    ctx.ellipse(14, 9, 40, 3, 0.08, 0, Math.PI * 2);
    ctx.fill();
    const steel = ctx.createLinearGradient(0, -4, 0, 4);
    steel.addColorStop(0, '#ffffff');
    steel.addColorStop(0.5, '#b9c3d2');
    steel.addColorStop(1, '#6d7889');
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.moveTo(56, 0);
    ctx.quadraticCurveTo(10, -5, -26, -4);
    ctx.quadraticCurveTo(-34, 0, -26, 4);
    ctx.quadraticCurveTo(10, 5, 56, 0);
    ctx.fill();
    ctx.fillStyle = '#3d4657';
    ctx.beginPath();
    ctx.ellipse(-20, 0, 6, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Scraps of cloth and crumbs of biscuit, with a puff of stuffing. */
  private drawStuffing(now: number, dt: number): void {
    const { ctx } = this;
    this.stepShards(now, dt);
    for (const s of this.shards) {
      const age = (now - s.born) / s.life;
      ctx.save();
      ctx.globalAlpha = 1 - age ** 3;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.a);
      if (s.kind === 'fabric') lay(ctx, rounded(-9, -7, 18, 14, 2), { fill: WOOL.pink, lift: 2 });
      else lay(ctx, lobes(0, 0, 9, 5, 0.25), { fill: '#d49a5b', lift: 2 });
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** A charm cut out of white felt with a margin, ready to sew on. */
  private sticker(id: string): HTMLCanvasElement | null {
    const had = this.stickers.get(id);
    if (had) return had;
    const sprite = this.charmSprite(id);
    if (!sprite) return null;
    const S = 128;
    const cut = stamp(S, (g) => {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        g.drawImage(sprite, 22 + Math.cos(a) * 9, 22 + Math.sin(a) * 9, 84, 84);
      }
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#fffaf0';
      g.fillRect(0, 0, S, S);
    });
    const made = stamp(S, (g) => {
      const shade = stamp(S, (q) => {
        q.drawImage(cut, 0, 0);
        q.globalCompositeOperation = 'source-in';
        q.fillStyle = 'rgba(40, 16, 40, 0.34)';
        q.fillRect(0, 0, S, S);
      });
      g.drawImage(shade, 2, 5);
      g.drawImage(cut, 0, 0);
      g.drawImage(sprite, 22, 22, 84, 84);
    });
    this.stickers.set(id, made);
    return made;
  }

  // ---- beads on strings

  protected override drawRain(_now: number, dt: number): void {
    const { ctx, w } = this;
    this.drawBackground();
    const beads = beadStamps();
    // Air: the strings are never quite still.
    const breeze = Math.sin(_now / 2300) * 5 * this.ambient();
    let left = Math.min(0.05, dt);
    while (left > 0) {
      const step = Math.min(left, 1 / 120);
      left -= step;
      for (const s of this.strings) {
        for (let i = 0; i < s.n; i++) {
          const above = i ? s.off[i - 1] : 0;
          const below = i < s.n - 1 ? s.off[i + 1] : s.off[i];
          // The higher up a string, the more hangs from it and the tighter it is.
          const tight = 300 + 1500 * (1 - i / s.n);
          s.vel[i] += ((above - s.off[i]) * tight + (below - s.off[i]) * (tight - 200) + breeze) * step;
          s.vel[i] *= 1 - 0.9 * step;
        }
        for (let i = 0; i < s.n; i++) s.off[i] += s.vel[i] * step;
      }
    }
    for (const s of this.strings) {
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(s.x, ROD);
      for (let i = 0; i < s.n; i++) ctx.lineTo(s.x + s.off[i], ROD + (i + 1) * BEAD);
      ctx.stroke();
      for (let i = 0; i < s.n; i++) {
        const x = s.x + s.off[i];
        const y = ROD + (i + 1) * BEAD;
        const size = s.kinds[i] === 5 ? 15 : 24;
        ctx.drawImage(beads[s.kinds[i]], x - size / 2, y - size / 2, size, size);
      }
      const last = s.n - 1;
      const prev = last > 0 ? s.off[last - 1] : 0;
      ctx.save();
      ctx.translate(s.x + s.off[last], ROD + s.n * BEAD);
      ctx.rotate(Math.max(-0.8, Math.min(0.8, -(s.off[last] - prev) / BEAD)));
      const drop = new Path2D();
      drop.moveTo(0, 6);
      drop.bezierCurveTo(4, 18, 14, 24, 14, 36);
      drop.arc(0, 36, 14, 0, Math.PI);
      drop.bezierCurveTo(-14, 24, -4, 18, 0, 6);
      lay(ctx, drop, { fill: MIX[s.end], lift: 3 });
      ctx.restore();
    }
    const rod = rounded(-20, ROD - 11, w + 40, 18, 9);
    const wood = ctx.createLinearGradient(0, ROD - 11, 0, ROD + 7);
    wood.addColorStop(0, '#e8b57c');
    wood.addColorStop(0.5, '#c58a50');
    wood.addColorStop(1, '#8a562b');
    ctx.fillStyle = 'rgba(16, 20, 50, 0.3)';
    ctx.fillRect(0, ROD + 3, w, 9);
    ctx.fillStyle = wood;
    ctx.fill(rod);
  }

  // ---- buttons

  protected override drawBubbles(now: number, dt: number): void {
    const { ctx, h } = this;
    this.drawBackground();
    const stamps = buttonStamps();
    for (const b of this.bubbles) {
      let k = 1;
      if (b.poppedAt) {
        const age = now - b.poppedAt;
        if (age < GONE) {
          // Only the cut threads are left.
          ctx.strokeStyle = '#fffaf0';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (const [x0, y0, x1, y1] of [[-7, -7, -1, -2], [7, -6, 2, -1], [-6, 7, -1, 2], [7, 7, 2, 2]]) {
            ctx.moveTo(b.x + x0, b.y + y0);
            ctx.lineTo(b.x + x1, b.y + y1);
          }
          ctx.stroke();
          continue;
        }
        const u = (age - GONE) / SEWN;
        if (u >= 1) b.poppedAt = 0;
        else k = 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2; // lands a touch too big, then settles
      }
      const size = b.r * 2.2 * k;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.phase + Math.sin(now / 1400 + b.phase * 3) * 0.05 * this.ambient());
      ctx.drawImage(stamps[this.kindOf(b.phase)], -size / 2, -size / 2, size, size);
      ctx.restore();
    }
    this.loose = this.loose.filter((l) => l.y < h + 60);
    for (const l of this.loose) {
      l.vy += 1300 * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.a += l.va * dt;
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.a);
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(l.a * 1.7)));
      ctx.drawImage(stamps[l.kind], -l.r * 1.2, -l.r * 1.2, l.r * 2.4, l.r * 2.4);
      ctx.restore();
    }
  }

  // ---- sequins

  protected override drawPaper(now: number): void {
    const { ctx } = this;
    this.drawBackground();
    const [blue, gold] = sequinSides();
    const s = this.sequinSize * 1.06;
    const t = (now / 1000) * this.ambient();
    const ease = 1 - Math.pow(0.5, this.dt / 0.05);
    for (const q of this.sequins) {
      const gap = q.side - q.flip;
      if (gap) q.flip = Math.abs(gap) < 0.04 ? q.side : q.flip + gap * ease;
      const tall = Math.max(0.12, Math.abs(q.flip)) * s;
      const shine = 0.5 + 0.5 * Math.sin(q.x * 0.012 + q.y * 0.02 + t * 0.7 + q.glint * 2.2);
      const k = Math.min(3, Math.floor((shine * 0.75 + q.glint * 0.3) * 3.6));
      ctx.drawImage((q.flip > 0 ? gold : blue)[k], q.x - s / 2, q.y - s / 2, s, tall);
    }
  }

  // ---- felt keys

  protected override drawKeys(_now: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    const kw = w / 12;
    const gap = Math.min(6, kw * 0.09);
    this.bounce.forEach((b, i) => {
      stepSpring(b, 0, 260, 8, this.dt);
      const top = h * (0.08 + i * 0.013);
      const tall = h * (0.84 - i * 0.026);
      const cx = (i + 0.5) * kw;
      ctx.save();
      ctx.translate(cx, top + tall / 2);
      ctx.scale(1 - b.pos * 0.45, 1 + b.pos * 0.3);
      ctx.rotate(b.pos * 0.12 * (i % 2 ? 1 : -1));
      const bw = kw - gap * 2;
      lay(ctx, rounded(-bw / 2, -tall / 2, bw, tall, bw * 0.38), { fill: MIX[i % 7], lift: 6 + b.pos * 12 });
      const pale = i % 7 === 5;
      sew(ctx, rounded(-bw / 2 + bw * 0.13, -tall / 2 + bw * 0.13, bw * 0.74, tall - bw * 0.26, bw * 0.28), pale ? WOOL.tomato : '#fffaf0', Math.min(3, kw * 0.05), [8, 7]);
      const size = Math.min(40, bw * 0.62);
      for (const y of [h * 0.24, h * 0.76]) ctx.drawImage(buttonStamps()[(i + 3) % 7], -size / 2, y - top - tall / 2 - size / 2, size, size);
      ctx.restore();
    });
  }

  // ---- sprinkles

  protected override drawSand(_now: number, dt: number): void {
    const { ctx, dpr } = this;
    this.drawBackground();
    const stamps = sprinkleStamps();
    // Left alone, they roll slowly back to where they lay.
    const back = this.held ? 0 : 1 - Math.pow(0.5, dt / 14);
    for (const s of this.sprinkles) {
      s.x += (s.hx - s.x) * back;
      s.y += (s.hy - s.y) * back;
      const size = 27 * s.k;
      const c = Math.cos(s.a) * dpr;
      const n = Math.sin(s.a) * dpr;
      ctx.setTransform(c, n, -n, c, s.x * dpr, s.y * dpr);
      ctx.drawImage(stamps[s.kind], -size / 2, -size / 2, size, size);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

/** How far a point is from the line a finger just drew. */
function segDist(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len)) : 0;
  return Math.hypot(px - x0 - dx * t, py - y0 - dy * t);
}

// ---- the page and its buttons -----------------------------------------------------------------------

/** Denim: a twill of slanting threads, with one double seam across the top. */
function denim(g: Ctx, w: number, h: number): void {
  g.fillStyle = '#2c4a73';
  g.fillRect(0, 0, w, h);
  const tile = stamp(96, (q, s) => {
    for (let i = 0; i < 900; i++) {
      const x = rnd() * s;
      const y = Math.floor(rnd() * s);
      q.strokeStyle = rnd() < 0.62 ? `rgba(190, 214, 245, ${0.06 + rnd() * 0.12})` : `rgba(8, 18, 44, ${0.1 + rnd() * 0.16})`;
      q.lineWidth = 1;
      for (const ox of [0, -s]) {
        q.beginPath();
        q.moveTo(x + ox, y);
        q.lineTo(x + ox + 5, y - 5);
        q.stroke();
      }
    }
  });
  g.fillStyle = g.createPattern(tile, 'repeat')!;
  g.fillRect(0, 0, w, h);
}

const TAB: Record<SceneId, string> = { slime: WOOL.pink, rain: WOOL.sky, bubbles: WOOL.tomato, paper: WOOL.mustard, keys: WOOL.leaf, sand: '#f7a8c0' };

/** A round felt badge with the picture on it in thick white thread. */
function badge(name: SceneId): HTMLCanvasElement {
  return stamp(120, (g, s) => {
    lay(g, lobes(s / 2, s / 2 - 2, s / 2 - 5, 16, 0.07), { fill: TAB[name], lift: 5 });
    sew(g, disc(s / 2, s / 2 - 2, s / 2 - 15), '#fffaf0', 3, [7, 6]);
    g.translate(s / 2 - 34, s / 2 - 36);
    g.scale(68 / 24, 68 / 24);
    g.lineCap = g.lineJoin = 'round';
    g.lineWidth = 2.6;
    g.strokeStyle = 'rgba(40, 14, 40, 0.35)';
    g.translate(0.4, 0.8);
    g.stroke(artPath(name));
    g.translate(-0.4, -0.8);
    g.strokeStyle = '#fffaf0';
    g.stroke(artPath(name));
  });
}

export const stitchedKit = {
  make: (canvas: HTMLCanvasElement): Surface => new StitchedSurface(canvas),
  art: (name: ArtName): Element => (name in TAB ? badge(name as SceneId) : lineArt(name)),
  backdrop: denim,
};
