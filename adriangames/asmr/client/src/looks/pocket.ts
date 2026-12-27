/**
 * Pocket: a toy with a tiny screen, and somebody living in it. Everything is drawn at a few hundred
 * dots across and then brought down to a paintbox of 22 colours (`toPalette`), which is what makes it
 * pixel art and not a small blurred picture. The slime is a pet here, and turns up in every game.
 */
import { continuousHue, BOW_PATCH_COUNT, CHARMS, SHELL_PATCH_COUNT, type SceneId } from '../../../shared/src/scenes';
import { buildPixelFont } from '../../../shared/src/looks/pixelFont';
import { nearestTable, PALETTE, SandBox, toPalette } from '../../../shared/src/looks/pixels';
import { stepSpring, type Spring } from '../../../shared/src/looks/spring';
import { makeCanvas, Surface } from '../render';
import type { ArtName } from './art';

type Ctx = CanvasRenderingContext2D;
const rnd = Math.random;
const TAU = Math.PI * 2;
const INK = '#1a1633';
const table = nearestTable(PALETTE);

/** The paintbox's nearest to a colour, so a flat body stays flat instead of being dithered. */
function snap(hue: number, s: number, l: number): string {
  const f = (n: number): number => {
    const k = (n + hue / 30) % 12;
    return Math.round((l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255) >> 3;
  };
  return PALETTE[table[(f(0) << 10) | (f(8) << 5) | f(4)]];
}

/** Copy the solid dots of one picture onto another. */
function blit(from: ImageData, to: ImageData, x: number, y: number): void {
  for (let j = Math.max(0, -y); j < from.height && y + j < to.height; j++) {
    for (let i = Math.max(0, -x); i < from.width && x + i < to.width; i++) {
      const a = (j * from.width + i) * 4;
      if (from.data[a + 3] < 110) continue;
      const b = ((y + j) * to.width + x + i) * 4;
      to.data[b] = from.data[a];
      to.data[b + 1] = from.data[a + 1];
      to.data[b + 2] = from.data[a + 2];
      to.data[b + 3] = 255;
    }
  }
}

type BitKind = 'heart' | 'star' | 'note' | 'z' | 'drop' | 'crumb';
type Bit = { x: number; y: number; vx: number; vy: number; born: number; life: number; kind: BitKind; colour: string };

const BITS: Record<Exclude<BitKind, 'crumb'>, string[]> = {
  heart: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  star: ['..#..', '.###.', '#####', '.###.', '..#..'],
  note: ['..##', '..#.', '..#.', '###.', '##..'],
  z: ['####', '..#.', '.#..', '####'],
  drop: ['.#.', '###', '###'],
};
const BRIGHT = ['#d94f74', '#ee8a3a', '#ffc94d', '#8fe08a', '#7fd0f0', '#c99af2', '#ff8fb0'];

/**
 * A canvas kept in ordinary memory. The toy's screen is read back every frame, so it lives there; and
 * a picture drawn onto it has to live there too, or the browser fetches it from the GPU every time.
 */
function plain(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = makeCanvas(w, h);
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function stamp(g: Ctx, rows: readonly string[], x: number, y: number, colour: string): void {
  g.fillStyle = colour;
  rows.forEach((row, j) => {
    for (const run of row.matchAll(/#+/g)) g.fillRect(Math.round(x) + run.index, Math.round(y) + j, run[0].length, 1);
  });
}

type Mood = 'calm' | 'happy' | 'asleep' | 'wow';

export class PocketSurface extends Surface {
  private lo = makeCanvas(1, 1);
  private g: Ctx = this.lo.getContext('2d', { willReadFrequently: true })!;
  private W = 1;
  private H = 1;
  /** Page pixels to one of the toy's. */
  private s = 4;
  private back: HTMLCanvasElement | null = null;
  private bits: Bit[] = [];
  private hop = 0;
  private hopV = 0;
  private squash: Spring = { pos: 0, v: 0 };
  private petX = 0.5;
  private petTo = 0.5;
  private joyAt = -1e9;
  private wokeAt = performance.now();
  private box = new SandBox(4, 4);
  private pouring = 0;
  private silver = new Uint8Array(0);
  private silverIn = 1; // 0..1: a new sheet sliding in
  private wonAt = 0;
  private prize: HTMLCanvasElement | null = null;
  private drips: { x: number; y: number; v: number }[] = [];
  private pools: { x: number; y: number; born: number }[] = [];
  private keyAt = new Float32Array(12).fill(-1e9);

  override resize(): void {
    super.resize();
    this.fit();
  }

  override setScene(scene: SceneId): void {
    super.setScene(scene);
    this.fit();
  }

  private fit(): void {
    if (this.w <= 0) return;
    this.s = Math.max(2, Math.min(7, Math.round(Math.sqrt((this.w * this.h) / 26000))));
    this.W = Math.ceil(this.w / this.s);
    this.H = Math.ceil(this.h / this.s);
    [this.lo, this.g] = plain(this.W, this.H);
    this.tiny.clear();
    this.back = null;
    this.bits = [];
    this.pools = [];
    this.hop = this.hopV = 0;
    this.petX = this.petTo = 0.5;
    if (this.scene === 'sand') this.box = new SandBox(this.W, this.H);
    if (this.scene === 'paper') this.newCard();
    if (this.scene === 'rain') this.drips = Array.from({ length: Math.round(this.W * 0.36) }, () => ({ x: rnd() * this.W, y: rnd() * this.H, v: 70 + rnd() * 60 }));
  }

  protected override makeBubbles(): void {
    super.makeBubbles();
    for (const b of this.bubbles) b.y *= 0.84; // the bottom of the screen is the pet's
  }

  // ---- the finger

  /** The pet hops, and its face goes with it. */
  protected override blob(): { cx: number; cy: number; r: number } {
    const b = super.blob();
    return { cx: b.cx, cy: b.cy + b.r * 0.12 - (this.free() ? this.hop * this.s : 0), r: b.r };
  }

  private free(): boolean {
    return this.shellPatches.every((p) => p.gone) && this.bowRemaining() === 0;
  }

  private cheer(high = 1): void {
    this.joyAt = performance.now();
    if (this.hop <= 0.5) this.hopV = Math.sqrt(this.H) * 9 * high;
    this.squash.v -= 3;
  }

  private spray(x: number, y: number, kind: BitKind, n: number, colours = BRIGHT): void {
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      const a = kind === 'drop' ? -Math.PI * (0.15 + 0.7 * rnd()) : rnd() * TAU;
      const v = 14 + rnd() * 34;
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === 'drop' ? 26 : 12), born: now, life: 700 + rnd() * 700, kind, colour: colours[Math.floor(rnd() * colours.length)] });
    }
    if (this.bits.length > 160) this.bits.splice(0, this.bits.length - 160);
  }

  protected override touched(x: number, y: number, dx: number, dy: number, poke: boolean): void {
    this.wokeAt = performance.now();
    const px = x / this.s;
    const py = y / this.s;
    if (this.scene === 'slime') {
      if (this.slimeAction === 'slime') {
        if (poke) {
          this.cheer();
          this.spray(px, py, 'heart', 3, ['#d94f74', '#ff8fb0', '#ffcbd8']);
        } else {
          this.joyAt = performance.now();
          this.squash.v += Math.min(0.6, Math.hypot(dx, dy) * 0.02);
          if (rnd() < 0.06) this.spray(px, py, rnd() < 0.5 ? 'heart' : 'star', 1);
        }
      } else if (this.slimeAction === 'shell' && poke) this.spray(px, py, 'crumb', 9, ['#fff0b0', '#ffffff', '#7fd0f0']);
      else if (this.slimeAction === 'bow' && rnd() < 0.25) this.spray(px, py, 'crumb', 2, ['#d94f74', '#ffcbd8', '#ffc94d']);
    } else if (this.scene === 'rain') {
      const floor = this.H * 0.8;
      this.pools.push({ x: px, y: Math.max(floor, py), born: performance.now() });
      if (this.pools.length > 26) this.pools.shift();
      this.spray(px, py, 'drop', poke ? 7 : 2, ['#7fd0f0', '#d8f3ff', '#4f86d9']);
      this.petTo = Math.max(0.12, Math.min(0.88, px / this.W));
      if (poke && Math.abs(px / this.W - this.petX) < 0.2) this.cheer(0.8);
    } else if (this.scene === 'paper') this.scratch(px, py, dx / this.s, dy / this.s);
  }

  override touch(x: number, y: number, poke = false): boolean {
    const popped = super.touch(x, y, poke);
    if (popped) {
      this.cheer(0.9);
      this.petTo = Math.max(0.1, Math.min(0.9, x / this.w));
      this.spray(x / this.s, y / this.s, 'star', 5);
    }
    return popped;
  }

  override pressKey(index: number): void {
    super.pressKey(index);
    this.keyAt[index] = performance.now();
    this.petTo = (index + 0.5) / 12;
    this.cheer(0.75);
    this.bits.push({ x: ((index + 0.5) * this.W) / 12, y: this.H * 0.46, vx: (rnd() - 0.5) * 12, vy: -26, born: performance.now(), life: 1500, kind: 'note', colour: BRIGHT[index % 7] });
  }

  // ---- the frame: small, then few colours, then big

  private show(): void {
    const { ctx, lo, W, H } = this;
    const px = this.g.getImageData(0, 0, W, H);
    toPalette(px.data, W, table, PALETTE);
    this.g.putImageData(px, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lo, 0, 0, W * this.s, H * this.s);
  }

  /** A backdrop painted once at the toy's size. */
  private scenery(paint: (g: Ctx, W: number, H: number) => void): void {
    if (!this.back) {
      const [c, b] = plain(this.W, this.H);
      paint(b, this.W, this.H);
      this.back = c;
    }
    this.g.drawImage(this.back, 0, 0);
  }

  private live(now: number, dt: number): void {
    this.hopV -= 330 * dt;
    this.hop += this.hopV * dt;
    if (this.hop < 0) {
      if (this.hopV < -40) this.squash.v += 4; // it lands softly, and spreads
      this.hop = 0;
      this.hopV = 0;
    }
    stepSpring(this.squash, this.held && this.scene === 'slime' && this.slimeAction === 'slime' ? 0.16 : 0, 200, 9, dt);
    this.squash.pos = Math.max(-0.22, Math.min(0.2, this.squash.pos));
    this.petX += (this.petTo - this.petX) * Math.min(1, dt * 3.2);
    this.bits = this.bits.filter((b) => now - b.born < b.life);
    for (const b of this.bits) {
      const heavy = b.kind === 'drop' || b.kind === 'crumb';
      b.vy += (heavy ? 150 : -4) * dt;
      b.vx *= 1 - 1.4 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
  }

  private drawBits(now: number): void {
    const { g } = this;
    for (const b of this.bits) {
      if (now - b.born > b.life * 0.75 && Math.floor(now / 70) % 2) continue; // blinks out, as sprites do
      if (b.kind === 'crumb') {
        g.fillStyle = b.colour;
        g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2);
      } else {
        const rows = BITS[b.kind];
        if (b.kind !== 'drop') for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stamp(g, rows, b.x - 2 + ox, b.y - 2 + oy, INK);
        stamp(g, rows, b.x - 2, b.y - 2, b.colour);
      }
    }
  }

  private mood(now: number): Mood {
    if (this.held && this.scene === 'slime' && this.slimeAction === 'slime') return 'wow';
    if (now - this.joyAt < 900) return 'happy';
    return now - this.wokeAt > 12000 ? 'asleep' : 'calm';
  }

  /** The pet, sitting with its foot at (x, y). `r` is half its width. */
  private pet(now: number, x: number, y: number, r: number, inside?: () => void): void {
    const { g } = this;
    const mood = this.mood(now);
    const hue = continuousHue(this.slimeStep);
    const breath = Math.sin(now / (mood === 'asleep' ? 900 : 420)) * 0.025 * this.ambient();
    const sq = this.squash.pos + breath;
    const w = r * (1 + sq);
    const tall = r * 1.62 * (1 - sq * 0.9);
    const body = new Path2D();
    body.moveTo(x - w * 0.72, y);
    body.bezierCurveTo(x - w * 1.12, y, x - w * 1.12, y - tall * 0.5, x - w * 0.72, y - tall * 0.8);
    body.bezierCurveTo(x - w * 0.4, y - tall * 1.06, x + w * 0.4, y - tall * 1.06, x + w * 0.72, y - tall * 0.8);
    body.bezierCurveTo(x + w * 1.12, y - tall * 0.5, x + w * 1.12, y, x + w * 0.72, y);
    body.closePath();
    g.fillStyle = INK;
    g.lineWidth = r > 20 ? 3.4 : 2.4;
    g.strokeStyle = INK;
    g.stroke(body);
    g.fillStyle = snap(hue, 0.95, 0.77);
    g.fill(body);
    g.save();
    g.clip(body);
    g.fillStyle = snap(hue, 0.7, 0.6);
    g.beginPath();
    g.rect(x - w * 1.3, y - tall * 1.1, w * 2.6, tall * 1.3);
    g.ellipse(x - w * 0.12, y - tall * 0.56, w * 0.98, tall * 0.5, 0, 0, TAU, true);
    g.fill();
    inside?.();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(x - w * 0.52, y - tall * 0.78, Math.max(1.5, w * 0.17), Math.max(1, tall * 0.075), -0.5, 0, TAU);
    g.fill();
    g.fillRect(Math.round(x - w * 0.76), Math.round(y - tall * 0.6), Math.max(1, Math.round(r * 0.06)), Math.max(1, Math.round(r * 0.09)));
    g.restore();

    // The face looks at the finger, and shuts its eyes now and then.
    const u = Math.max(1, Math.round(r / 11));
    const lookX = this.held || now - this.wokeAt < 1500 ? Math.max(-1, Math.min(1, (this.lastX / this.s - x) / r)) : Math.sin(now / 2600) * 0.5;
    const lookY = this.held ? Math.max(-1, Math.min(1, (this.lastY / this.s - (y - tall * 0.5)) / r)) : 0;
    const fx = Math.round(x + lookX * r * 0.13);
    const fy = Math.round(y - tall * 0.47 + lookY * r * 0.09);
    const gap = Math.round(r * 0.36);
    const blink = now % 3700 < 130;
    for (const side of [-1, 1]) {
      const ex = fx + side * gap;
      g.fillStyle = '#ff8fb0';
      g.fillRect(ex + side * u * 2 - (side < 0 ? u * 2 : 0), fy + u * 2, u * 2, u);
      g.fillStyle = INK;
      if (mood === 'asleep' || blink) g.fillRect(ex - Math.round(u * 1.5), fy + u, u * 3, u);
      else if (mood === 'happy') {
        g.fillRect(ex - Math.floor(u * 1.5), fy, u, u);
        g.fillRect(ex - Math.floor(u * 0.5), fy - u, u, u);
        g.fillRect(ex + Math.ceil(u * 0.5), fy, u, u);
      } else {
        g.fillRect(ex - u, fy - u, u * 2, u * 3);
        g.fillStyle = '#ffffff';
        g.fillRect(ex - u, fy - u, u, u);
      }
    }
    g.fillStyle = INK;
    if (mood === 'wow' || mood === 'happy') {
      g.fillRect(fx - Math.round(u * 1.5), fy + u * 2, u * 3, u * 2);
      g.fillStyle = '#d94f74';
      g.fillRect(fx - Math.round(u * 0.5), fy + u * 3, u * 2, u);
    } else {
      g.fillRect(fx - u, fy + u * 2, u * 2, u);
      g.fillRect(fx - u * 2, fy + u, u, u);
      g.fillRect(fx + u, fy + u, u, u);
    }
    if (mood === 'asleep' && rnd() < 0.012) this.bits.push({ x: x + r * 0.7, y: y - tall, vx: 5, vy: -9, born: now, life: 2200, kind: 'z', colour: '#ffffff' });
  }

  private shadow(x: number, y: number, r: number): void {
    const { g } = this;
    const k = 1 - Math.min(0.5, this.hop / (r * 4));
    g.fillStyle = 'rgba(26, 22, 51, 0.38)';
    g.beginPath();
    g.ellipse(x, y + 1, r * k, Math.max(1.5, r * 0.16 * k), 0, 0, TAU);
    g.fill();
  }

  // ---- at home: the present, the egg, the pet

  protected override drawSlime(now: number, dt: number): void {
    const { g, W, H, s } = this;
    this.live(now, dt);
    const still = super.blob();
    const r = still.r / s;
    const cx = still.cx / s;
    const ground = (still.cy + still.r * 0.12 + still.r * 0.92) / s;
    this.scenery((b) => {
      const sky = b.createLinearGradient(0, 0, 0, ground);
      sky.addColorStop(0, '#6cb8ec');
      sky.addColorStop(1, '#d8f3ff');
      b.fillStyle = sky;
      b.fillRect(0, 0, W, H);
      for (const [base, amp, col, edge] of [[0.62, 9, '#4bb08a', '#8fe08a'], [0.73, 6, '#33a37a', '#8fe08a']] as const) {
        b.beginPath();
        b.moveTo(0, H);
        for (let x = 0; x <= W; x++) b.lineTo(x, H * base + Math.sin(x / (W * 0.13) + base * 30) * amp + Math.sin(x / 7) * 0.8);
        b.lineTo(W, H);
        b.fillStyle = col;
        b.fill();
        b.strokeStyle = edge;
        b.lineWidth = 2;
        b.stroke();
      }
      b.fillStyle = '#8fe08a';
      b.fillRect(0, ground - r * 0.16, W, H);
      b.fillStyle = '#33a37a';
      for (let i = 0; i < W * 0.7; i++) b.fillRect(rnd() * W, ground - r * 0.1 + rnd() * (H - ground + r * 0.1), 1, 2);
      for (let i = 0; i < W / 9; i++) {
        const x = Math.round(rnd() * W);
        const y = Math.round(ground + rnd() * (H - ground - 3));
        const col = ['#ffffff', '#ffc94d', '#ff8fb0', '#c99af2'][i % 4];
        stamp(b, ['.#.', '#.#', '.#.'], x, y, col);
        b.fillStyle = col === '#ffc94d' ? '#ee8a3a' : '#ffc94d';
        b.fillRect(x + 1, y + 1, 1, 1);
      }
    });
    // clouds, passing
    const t = (now / 1000) * this.ambient();
    for (let i = 0; i < 4; i++) {
      const x = Math.round(((i * 0.31 * W + t * (1.6 + i * 0.5)) % (W + 50)) - 25);
      const y = Math.round(H * (0.08 + ((i * 7) % 4) * 0.07));
      g.fillStyle = '#ffffff';
      g.fillRect(x, y, 24, 5);
      g.fillRect(x + 4, y - 3, 14, 4);
      g.fillRect(x + 8, y - 5, 7, 3);
      g.fillStyle = '#d8f3ff';
      g.fillRect(x + 2, y + 4, 21, 2);
    }
    this.shadow(cx, ground, r * 0.95);
    const wrapped = this.bowRemaining() === BOW_PATCH_COUNT;
    const foot = ground - (this.free() ? this.hop : 0);
    const draw = (): void => {
      // All the charms go into one buffer by hand and are laid down together: a hundred little
      // pictures drawn one by one through the pet's outline took fifty milliseconds a frame.
      const size = this.charms.length ? this.charmDensity() * r * 2.3 : 0;
      const layer = this.charmBuffer();
      layer.data.fill(0);
      for (const c of this.charms) {
        const at = this.stepCharm(c, dt, cx, foot - r * 0.8, r * 0.9, r * 0.68);
        const px = wrapped ? null : this.tinyCharm(c.charmId, Math.max(9, Math.round(c.sizeFrac * size)));
        if (px) blit(px, layer, Math.round(at.x - px.width / 2), Math.round(at.y - px.height / 2));
      }
      if (wrapped || !this.charms.length) return;
      this.overlay.putImageData(layer, 0, 0);
      g.drawImage(this.overlay.canvas, 0, 0);
    };
    if (wrapped) draw();
    else this.pet(now, cx, foot, r, draw);
    this.drawEgg(cx, still.cy / s + r * 0.12, r);
    this.drawPresent(cx, still.cy / s + r * 0.12, r, t);
    this.stepShards(now, dt);
    this.shards = [];
    this.drawBits(now);
    this.show();
  }

  private overlay: Ctx = plain(1, 1)[1];
  private buffer: ImageData | null = null;
  private charmBuffer(): ImageData {
    if (!this.buffer || this.buffer.width !== this.W || this.buffer.height !== this.H) {
      this.overlay = plain(this.W, this.H)[1];
      this.buffer = this.overlay.createImageData(this.W, this.H);
    }
    return this.buffer;
  }

  private tiny = new Map<string, ImageData>();
  /** A charm's own dots, at the very size it is shown. */
  private tinyCharm(id: string, size: number): ImageData | null {
    const key = `${id} ${size}`;
    const had = this.tiny.get(key);
    if (had) return had;
    const sprite = this.charmSprite(id);
    if (!sprite) return null;
    if (this.tiny.size > 400) this.tiny.clear(); // dragging the count passes through many sizes
    const g = plain(size, size)[1];
    g.imageSmoothingQuality = 'high';
    g.drawImage(sprite, 0, 0, size, size);
    const dots = g.getImageData(0, 0, size, size);
    this.tiny.set(key, dots);
    return dots;
  }

  /** The outline of an egg between two angles, a wedge of it down to the middle. */
  private wedge(cx: number, cy: number, r: number, a0: number, a1: number, jag: number): Path2D {
    const p = new Path2D();
    p.moveTo(cx, cy);
    for (let i = 0; i <= 8; i++) {
      const a = a0 + ((a1 - a0) * i) / 8;
      const up = Math.sin(a) < 0 ? 1.08 : 0.92;
      p.lineTo(cx + Math.cos(a) * r * 1.06, cy + Math.sin(a) * r * up);
    }
    if (jag) p.lineTo(cx + Math.cos(a1 + 0.12) * r * 0.55, cy + Math.sin(a1 + 0.12) * r * 0.55);
    p.closePath();
    return p;
  }

  private drawEgg(cx: number, cy: number, r: number): void {
    const { g } = this;
    this.shellPatches.forEach((p, i) => {
      if (p.gone) return;
      const a0 = -Math.PI + (i / SHELL_PATCH_COUNT) * TAU;
      const a1 = a0 + TAU / SHELL_PATCH_COUNT;
      const piece = this.wedge(cx, cy, r, a0, a1, 1);
      g.fillStyle = Math.cos(a0 + 2.4) > -0.2 ? '#fff6d0' : '#ffdf96';
      g.fill(piece);
      g.save();
      g.clip(piece);
      p.dots.forEach((d, k) => {
        const a = a0 + (0.2 + 0.3 * k) * (a1 - a0);
        g.fillStyle = ['#7fd0f0', '#ff8fb0', '#8fe08a'][(i + k) % 3];
        g.beginPath();
        g.arc(cx + Math.cos(a) * r * (0.35 + d.rad * 0.6), cy + Math.sin(a) * r * (0.35 + d.rad * 0.55), r * 0.085, 0, TAU);
        g.fill();
      });
      g.restore();
      g.strokeStyle = '#a8592f';
      g.lineWidth = 1.3;
      g.stroke(piece);
    });
  }

  private drawPresent(cx: number, cy: number, r: number, t: number): void {
    const { g } = this;
    this.bowPatches.forEach((p, i) => {
      if (p.gone) return;
      const a0 = -Math.PI + (i / BOW_PATCH_COUNT) * TAU;
      const a1 = a0 + TAU / BOW_PATCH_COUNT;
      const mid = (a0 + a1) / 2;
      const off = p.progress * r * 0.34;
      const ox = Math.round(Math.cos(mid) * off);
      const oy = Math.round(Math.sin(mid) * off);
      g.save();
      g.translate(ox, oy);
      const piece = this.wedge(cx, cy, r * 1.03, a0, a1, 0);
      g.fillStyle = '#d94f74';
      g.fill(piece);
      g.save();
      g.clip(piece);
      g.fillStyle = '#ffcbd8';
      const pitch = Math.max(8, Math.round(r / 4));
      for (let y = Math.floor(cy - r * 1.2); y < cy + r * 1.1; y += pitch) {
        for (let x = Math.floor(cx - r * 1.2) + (Math.round((y - cy) / pitch) % 2 ? pitch / 2 : 0); x < cx + r * 1.2; x += pitch) stamp(g, ['.#.', '###', '.#.'], x, y, '#ffcbd8');
      }
      g.fillStyle = 'rgba(122, 47, 79, 0.5)';
      if (Math.sin(mid) > 0.3) g.fillRect(cx - r * 1.2, cy + r * 0.62, r * 2.4, r);
      // the ribbon runs over whichever pieces are still on
      const b = Math.round(r * 0.1);
      for (const [c, k] of [['#ee8a3a', b + 1], ['#ffc94d', b - 1]] as const) {
        g.fillStyle = c;
        g.fillRect(cx - k, cy - r * 1.2, k * 2, r * 2.4);
        g.fillRect(cx - r * 1.2, cy - k, r * 2.4, k * 2);
      }
      g.restore();
      g.strokeStyle = '#7a2f4f';
      g.lineWidth = 1.2;
      g.stroke(piece);
      g.restore();
    });
    if (this.bowRemaining() === 0) return;
    const ky = cy - r * 0.98 + Math.sin(t * 2) * 0.6;
    for (const side of [-1, 1]) {
      const loop = new Path2D();
      loop.moveTo(cx, ky);
      loop.bezierCurveTo(cx + side * r * 0.2, ky - r * 0.55, cx + side * r * 0.95, ky - r * 0.45, cx + side * r * 0.72, ky);
      loop.bezierCurveTo(cx + side * r * 0.6, ky + r * 0.2, cx + side * r * 0.2, ky + r * 0.14, cx, ky);
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.stroke(loop);
      g.fillStyle = '#ffc94d';
      g.fill(loop);
      g.fillStyle = '#ee8a3a';
      g.beginPath();
      g.ellipse(cx + side * r * 0.42, ky - r * 0.08, r * 0.17, r * 0.11, side * -0.5, 0, TAU);
      g.fill();
    }
    g.fillStyle = INK;
    g.fillRect(Math.round(cx - r * 0.15) - 1, Math.round(ky - r * 0.15) - 1, Math.round(r * 0.3) + 2, Math.round(r * 0.3) + 2);
    g.fillStyle = '#fff0b0';
    g.fillRect(Math.round(cx - r * 0.15), Math.round(ky - r * 0.15), Math.round(r * 0.3), Math.round(r * 0.3));
  }

  // ---- out in the rain

  protected override drawRain(now: number, dt: number): void {
    const { g, W, H } = this;
    this.live(now, dt);
    const floor = Math.round(H * 0.8);
    this.scenery((b) => {
      const sky = b.createLinearGradient(0, 0, 0, floor);
      sky.addColorStop(0, '#1a1633');
      sky.addColorStop(0.7, '#4c4a9c');
      sky.addColorStop(1, '#8e55c7');
      b.fillStyle = sky;
      b.fillRect(0, 0, W, H);
      for (let x = 0, i = 0; x < W; i++) {
        const bw = 14 + Math.floor(rnd() * 20);
        const bh = Math.floor(H * (0.2 + rnd() * 0.32));
        b.fillStyle = i % 2 ? '#33285c' : '#1a1633';
        b.fillRect(x, floor - bh, bw, bh);
        for (let wy = floor - bh + 4; wy < floor - 4; wy += 6) {
          for (let wx = x + 3; wx < x + bw - 3; wx += 5) {
            if (rnd() < 0.42) {
              b.fillStyle = rnd() < 0.75 ? '#ffc94d' : '#7fd0f0';
              b.fillRect(wx, wy, 2, 3);
            }
          }
        }
        x += bw;
      }
      const wet = b.createLinearGradient(0, floor, 0, H);
      wet.addColorStop(0, '#5e5a78');
      wet.addColorStop(1, '#33285c');
      b.fillStyle = wet;
      b.fillRect(0, floor, W, H - floor);
      b.fillStyle = '#a9a7c4';
      b.fillRect(0, floor, W, 1);
      for (let i = 0; i < W / 5; i++) {
        b.fillStyle = ['#8e55c7', '#ffc94d', '#4f86d9'][i % 3];
        b.globalAlpha = 0.5;
        b.fillRect(rnd() * W, floor + 3 + rnd() * (H - floor), 3 + rnd() * 9, 1);
      }
      b.globalAlpha = 1;
    });
    const r = Math.max(9, H * 0.12);
    const x = this.petX * W;
    const y = floor + (H - floor) * 0.45 - this.hop;
    const cover = y - r * 2.9;
    const amb = this.ambient();
    for (const d of this.drips) {
      d.y += d.v * dt * amb;
      d.x -= d.v * 0.16 * dt * amb;
      const under = Math.abs(d.x - x) < r * 1.7 && d.y > cover + 2 && d.y < cover + r * 1.6;
      if (under || d.y > floor + ((d.v * 7) % (H - floor))) {
        if (rnd() < 0.5) this.bits.push({ x: d.x, y: d.y - 1, vx: (rnd() - 0.5) * 24, vy: -18 - rnd() * 14, born: now, life: 240, kind: 'crumb', colour: '#7fd0f0' });
        d.y = -rnd() * 20;
        d.x = rnd() * W * 1.15;
      }
      g.fillStyle = d.v > 100 ? '#d8f3ff' : '#4f86d9';
      g.fillRect(Math.round(d.x), Math.round(d.y), 1, d.v > 100 ? 5 : 3);
    }
    this.pools = this.pools.filter((p) => now - p.born < 1100);
    for (const p of this.pools) {
      const age = (now - p.born) / 1100;
      g.strokeStyle = age < 0.5 ? '#d8f3ff' : '#4f86d9';
      g.lineWidth = 1;
      for (const k of [1, 0.55]) {
        g.beginPath();
        g.ellipse(p.x, p.y, 2 + age * 22 * k, 1 + age * 7 * k, 0, 0, TAU);
        g.stroke();
      }
    }
    this.shadow(x, floor + (H - floor) * 0.45, r);
    this.pet(now, x, y, r);
    // the umbrella, held up by nobody can see what
    g.fillStyle = '#a9a7c4';
    g.fillRect(Math.round(x + r * 0.95), Math.round(cover), 2, Math.round(r * 2.1));
    const top = new Path2D();
    top.moveTo(x - r * 1.75, cover + r * 0.5);
    top.bezierCurveTo(x - r * 1.5, cover - r * 0.95, x + r * 1.5, cover - r * 0.95, x + r * 1.75, cover + r * 0.5);
    for (let i = 0; i < 4; i++) {
      const x1 = x + r * 1.75 - ((i + 1) * r * 3.5) / 4;
      top.quadraticCurveTo(x1 + (r * 3.5) / 8, cover + r * 0.1, x1, cover + r * 0.5);
    }
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke(top);
    g.fillStyle = '#d94f74';
    g.fill(top);
    g.save();
    g.clip(top);
    g.fillStyle = '#ffcbd8';
    for (const side of [-1, 1]) {
      g.beginPath();
      g.ellipse(x + side * r * 0.75, cover + r * 0.3, r * 0.42, r * 1.1, side * 0.35, 0, TAU);
      g.fill();
    }
    g.restore();
    this.drawBits(now);
    this.show();
  }

  // ---- bubbles

  protected override drawBubbles(now: number, dt: number): void {
    const { g, W, H, s } = this;
    this.live(now, dt);
    this.scenery((b) => {
      const sky = b.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#c99af2');
      sky.addColorStop(0.6, '#ffcbd8');
      sky.addColorStop(1, '#fff0b0');
      b.fillStyle = sky;
      b.fillRect(0, 0, W, H);
      for (let i = 0; i < 26; i++) stamp(b, i % 3 ? ['#'] : BITS.star, rnd() * W, rnd() * H * 0.8, '#ffffff');
      const floor = H * 0.86;
      for (let x = -10, i = 0; x < W + 10; x += 13, i++) {
        b.fillStyle = i % 2 ? '#ffffff' : '#d8f3ff';
        b.beginPath();
        b.arc(x, floor + 8 + (i % 3) * 2, 12, 0, TAU);
        b.fill();
      }
      b.fillStyle = '#ffffff';
      b.fillRect(0, floor + 9, W, H);
    });
    const r = Math.max(8, H * 0.1);
    const foot = H * 0.95;
    this.shadow(this.petX * W, foot, r);
    this.pet(now, this.petX * W, foot - this.hop, r);
    const amb = this.ambient();
    for (const b of this.bubbles) {
      if (b.poppedAt) {
        if (now - b.poppedAt > 1500) b.poppedAt = 0;
        else continue;
      }
      const x = Math.round(b.x / s);
      const y = Math.round(b.y / s + Math.sin(now / 900 + b.phase) * 1.4 * amb);
      const q = Math.round(b.r / s) + 0.5;
      const rim = ['#7fd0f0', '#ff8fb0', '#c99af2', '#8fe08a'][Math.floor(b.phase * 3) % 4];
      g.fillStyle = 'rgba(255, 255, 255, 0.34)';
      g.beginPath();
      g.arc(x, y, q, 0, TAU);
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = rim;
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, q + 1.2, 0, TAU);
      g.stroke();
      g.fillStyle = '#ffffff';
      g.fillRect(x - Math.round(q * 0.5), y - Math.round(q * 0.6), 2, 1);
      g.fillRect(x - Math.round(q * 0.6), y - Math.round(q * 0.4), 1, 2);
      g.fillRect(x + Math.round(q * 0.4), y + Math.round(q * 0.4), 1, 1);
    }
    this.popBursts = this.popBursts.filter((p) => now - p.born < 260);
    for (const p of this.popBursts) {
      const age = (now - p.born) / 260;
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const d = (p.r / s) * (0.7 + age * 0.9);
        g.fillRect(Math.round(p.x / s + Math.cos(a) * d), Math.round(p.y / s + Math.sin(a) * d), 2, 2);
      }
    }
    this.drawBits(now);
    this.show();
  }

  // ---- the scratch card

  private newCard(): void {
    const { W, H } = this;
    this.silver = new Uint8Array(W * H).fill(1);
    this.silverIn = 0;
    this.wonAt = 0;
    const [c, g] = plain(W, H);
    const pair = [['#ffc94d', '#ee8a3a'], ['#7fd0f0', '#4f86d9'], ['#8fe08a', '#33a37a'], ['#ffcbd8', '#ff8fb0'], ['#c99af2', '#8e55c7']][Math.floor(rnd() * 5)];
    // sunbeams, and something to find in the middle of them
    for (let i = 0; i < 20; i++) {
      g.fillStyle = pair[i % 2];
      g.beginPath();
      g.moveTo(W / 2, H * 0.52);
      g.arc(W / 2, H * 0.52, W + H, (i / 20) * TAU, ((i + 1) / 20) * TAU);
      g.fill();
    }
    const emoji = CHARMS[Math.floor(rnd() * CHARMS.length)].emoji;
    const size = Math.min(W, H) * 0.56;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(W / 2, H * 0.52, size * 0.68, 0, TAU);
    g.fill();
    g.fillText(emoji, W / 2, H * 0.55);
    this.prize = c;
  }

  private scratch(x: number, y: number, dx: number, dy: number): void {
    if (this.wonAt || this.silverIn < 1) return;
    const { W, H, silver } = this;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3));
    const r = Math.max(6, Math.min(W, H) * 0.075);
    let off = 0;
    for (let i = 1; i <= n; i++) {
      const cx = x - dx + (dx * i) / n;
      const cy = y - dy + (dy * i) / n;
      for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(H - 1, cy + r); j++) {
        for (let k = Math.max(0, Math.floor(cx - r)); k <= Math.min(W - 1, cx + r); k++) {
          const at = j * W + k;
          // A coin's edge is ragged: near the rim, some of the silver holds on.
          if (silver[at] && Math.hypot(k - cx, j - cy) < r * (0.72 + 0.28 * rnd())) {
            silver[at] = 0;
            off++;
          }
        }
      }
    }
    if (off > 6) this.spray(x, y, 'crumb', Math.min(4, 1 + Math.floor(off / 30)), ['#a9a7c4', '#5e5a78', '#ffffff']);
  }

  protected override drawPaper(now: number): void {
    const { g, W, H, silver } = this;
    this.live(now, this.dt);
    if (this.prize) g.drawImage(this.prize, 0, 0);
    this.silverIn = Math.min(1, this.silverIn + this.dt * 1.8);
    if (!this.wonAt && this.silverIn >= 1) {
      let left = 0;
      for (let i = 0; i < silver.length; i += 7) left += silver[i];
      if (left < (silver.length / 7) * 0.4) {
        // Enough is showing: the rest falls away, and somebody is pleased.
        this.wonAt = now;
        this.cheer(1);
        for (let i = 0; i < 12; i++) this.spray(rnd() * W, rnd() * H, i % 2 ? 'star' : 'heart', 2);
      }
    }
    const gone = this.wonAt ? Math.min(1, (now - this.wonAt) / 500) : 0;
    const edge = Math.round(W * this.silverIn * (2 - this.silverIn));
    if (gone < 1) {
      const px = g.getImageData(0, 0, W, H);
      const shine = (now / 26) * this.ambient();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < edge; x++) {
          const i = y * W + x;
          if (!silver[i] || (gone && ((x * 7 + y * 13) % 17) / 17 < gone)) continue;
          const band = (((x + y - shine) % 170) + 170) % 170;
          const dot = (x + (Math.floor(y / 12) % 2) * 8) % 16 < 2 && y % 12 < 2;
          const v = band < 9 ? 250 : band < 14 ? 214 : dot ? 118 : 172 + ((x ^ y) & 1) * 10;
          px.data[i * 4] = v - 4;
          px.data[i * 4 + 1] = v - 6;
          px.data[i * 4 + 2] = Math.min(255, v + 22);
        }
      }
      g.putImageData(px, 0, 0);
    }
    if (this.wonAt && now - this.wonAt > 3200 && !this.held) this.newCard();
    this.drawBits(now);
    this.show();
  }

  // ---- the synth

  protected override drawKeys(now: number): void {
    const { g, W, H } = this;
    this.live(now, this.dt);
    const top = Math.round(H * 0.56);
    g.fillStyle = '#33285c';
    g.fillRect(0, 0, W, H);
    // a dance floor that lights up under the notes
    const tile = Math.ceil(W / 12);
    for (let y = 0, j = 0; y < top; y += tile, j++) {
      for (let i = 0; i < 12; i++) {
        const lit = Math.max(0, 1 - (now - this.keyAt[i]) / 900 - Math.abs(top / tile - 1 - j) * 0.12);
        g.fillStyle = (i + j) % 2 ? '#33285c' : '#3d3578';
        g.fillRect(Math.round((i * W) / 12), y, tile, tile);
        if (lit > 0) {
          g.globalAlpha = lit * 0.8;
          g.fillStyle = BRIGHT[i % 7];
          g.fillRect(Math.round((i * W) / 12), y, tile, tile);
          g.globalAlpha = 1;
        }
      }
    }
    g.fillStyle = INK;
    g.fillRect(0, top - 3, W, H);
    for (let i = 0; i < 12; i++) {
      const x0 = Math.round((i * W) / 12) + 1;
      const x1 = Math.round(((i + 1) * W) / 12) - 1;
      const down = now - this.keyAt[i] < 170 ? 3 : 0;
      const y = top + down;
      g.fillStyle = '#a9a7c4';
      g.fillRect(x0, y, x1 - x0, H - top - 2);
      g.fillStyle = down ? BRIGHT[i % 7] : '#ffffff';
      g.fillRect(x0, y, x1 - x0, H - top - 6 - (down ? 1 : 0));
      g.fillStyle = BRIGHT[i % 7];
      g.fillRect(x0 + 1, y + Math.round((H - top) * 0.7), x1 - x0 - 2, Math.max(2, Math.round((H - top) * 0.1)));
    }
    const r = Math.max(8, H * 0.12);
    const sway = Math.sin(now / 260) * (now - this.joyAt < 2500 ? 2 : 0);
    this.shadow(this.petX * W, top - 5, r);
    this.pet(now, this.petX * W + sway, top - 5 - this.hop, r);
    this.drawBits(now);
    this.show();
  }

  // ---- falling sand

  protected override drawSand(now: number, dt: number): void {
    const { g, W, H, box } = this;
    this.live(now, dt);
    const SHADES = [10, 14, 15, 16, 8, 7, 4, 3, 18, 19, 11];
    if (this.held) {
      this.pouring += dt * 0.9;
      const c = SHADES[Math.floor(this.pouring) % SHADES.length];
      box.pour(this.lastX / this.s, this.lastY / this.s, Math.max(2, W * 0.03), Math.round(W * 0.26), c, rnd);
    }
    const full = box.fill();
    if (full > 0.42) box.drain(Math.min(0.6, (full - 0.42) * 6), rnd);
    for (let i = 0; i < 2; i++) box.step(rnd);
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1f5c57');
    sky.addColorStop(1, '#1a1633');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#33a37a';
    for (let i = 0; i < 30; i++) g.fillRect((i * 53) % W, (i * 37) % Math.round(H * 0.8), 1, 1);
    // The pet stands on whatever has piled up under it, and climbs as it is buried.
    const r = Math.max(7, H * 0.085);
    const col = Math.max(0, Math.min(W - 1, Math.round(this.petX * W)));
    let ground = H;
    let air = 0;
    for (let y = H - 1; y >= 0; y--) {
      if (box.cells[y * W + col]) {
        ground = y;
        air = 0;
      } else if (++air > 4) break; // grains still falling are not ground
    }
    this.sit = this.sit === null ? ground : this.sit + (ground - this.sit) * Math.min(1, dt * 9);
    this.pet(now, col, this.sit - this.hop, r);
    const px = g.getImageData(0, 0, W, H);
    for (let i = 0; i < box.cells.length; i++) {
      const c = box.cells[i];
      if (!c) continue;
      const hex = Number.parseInt(PALETTE[c].slice(1), 16);
      const shade = (i * 7919) % 11 < 2 ? -26 : 0;
      px.data[i * 4] = (hex >> 16) + shade;
      px.data[i * 4 + 1] = ((hex >> 8) & 255) + shade;
      px.data[i * 4 + 2] = (hex & 255) + shade;
    }
    g.putImageData(px, 0, 0);
    this.drawBits(now);
    this.show();
  }
  private sit: number | null = null;
}

// ---- the toy's buttons -------------------------------------------------------------------------------

/** Letters are colours: # ink, w white, and the rest from the paintbox. */
const INKS: Record<string, string> = { '#': INK, w: '#ffffff', p: '#ff8fb0', r: '#d94f74', b: '#7fd0f0', B: '#4f86d9', g: '#8fe08a', G: '#33a37a', y: '#ffc94d', o: '#ee8a3a', s: '#a9a7c4', v: '#c99af2', c: '#fff0b0' };
const DOTS: Record<ArtName, string> = {
  slime: '............|....####....|..##pppp##..|.#pwpppppp#.|.#wppppppp#.|#ppp#pp#ppp#|#ppp#pp#ppp#|#prpp##pprp#|#pppppppppp#|#pppppppppp#|.##########.|............',
  rain: '.....##.....|...##rr##...|..#rrpprr#..|.#rrppppprr#|.#rppppppprr|############|.b...##...b.|.....##.....|.b...##..b..|.....##.....|...#.##.....|...###......',
  bubbles: '....####....|..##bbbb##..|.#bbwwbbbb#.|.#bwbbbbbb#.|#bbwbbbbbbb#|#bbbbbbbbbb#|#bbbbbbbbbb#|#bbbbbbbbbb#|.#bbbbbbwb#.|.#bbbbbwbb#.|..##bbbb##..|....####....',
  paper: '############|#ssssss##yy#|#sssss#yyyy#|#ssss##yyoy#|#sss#yyyyyy#|#sss##yoyyy#|#ssss#yyyyy#|#sss#yyyoyy#|#ss#yyyyyyy#|#sss##yyoyy#|#ssss#yyyyy#|############',
  keys: '............|############|#ww##ww##ww#|#ww##ww##ww#|#ww##ww##ww#|#ww##ww##ww#|#ww##ww##ww#|#www#www#www#|#rrr#yyy#bbb#|#www#www#www#|############|............',
  sand: '.....yy.....|.....y......|......y.....|.....yy.....|......y.....|.....rr.....|....rrrr....|...oorroo...|..yyooooyy..|.ggyyyyyygg.|bbggggggggbb|############',
  unwrap: '..oo....oo..|.oyyo..oyyo.|..oo.oo.oo..|.....oo.....|............|rrrrryyrrrr.|.rrrryyrrrrr|............|.rrrryyrrrr.|.rprryyrrpr.|.rrrryyrrrr.|.rrrryyrrrr.',
  wrap: '..oo....oo..|.oyyo..oyyo.|..ooooooooo.|.....yy.....|rrrrryyrrrrr|rrrrryyrrrrr|.rrrryyrrrr.|.rprryyrrpr.|yyyyyyyyyyyy|.rrrryyrrrr.|.rprryyrrpr.|.rrrryyrrrr.',
  lock: '....####....|...#ssss#...|..#s#..#s#..|..#s#..#s#..|..#s#..#s#..|.##########.|.#yyyyyyyy#.|.#yyy##yyy#.|.#yyy##yyy#.|.#yyyy#yyy#.|.#yyyyyyyy#.|.##########.',
  unlock: '....####....|...#ssss#...|..#s#..#s#..|..#s#..###..|..#s#.......|.##########.|.#gggggggg#.|.#ggg##ggg#.|.#ggg##ggg#.|.#gggg#ggg#.|.#gggggggg#.|.##########.',
  charms: '.....##.....|....#yy#....|....#yy#....|#####yy#####|#yyywyyyyyy#|.#yywyyyyy#.|..#yyyyyy#..|..#yyyyyy#..|.#yyy##yyy#.|.#yy#..#yy#.|.###....###.|............',
  sound: '............|.....##...#.|....###....#|.######..#.#|.######...##|.######...##|.######...##|.######...##|.######..#.#|....###....#|.....##...#.|............',
  mute: '............|.....##.....|....###.....|.######.r..r|.######..rr.|.######..rr.|.######..rr.|.######..rr.|.######.r..r|....###.....|.....##.....|............',
  look: '..########..|.#cccccccc#.|#ccrrccbbcc#|#ccrrccbbcc#|#cccccccccc#|#cggcccc###.|#cggccc#....|#cccccc#....|#cyyccc##...|.#yycccccc#.|..########..|............',
  close: '............|.##......##.|.###....###.|..###..###..|...######...|....####....|....####....|...######...|..###..###..|.###....###.|.##......##.|............',
};

function dots(name: ArtName): HTMLCanvasElement {
  const rows = DOTS[name].split('|');
  const c = makeCanvas(12, 12);
  const g = c.getContext('2d')!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!INKS[ch]) return;
      g.fillStyle = INKS[ch];
      g.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}

let fontReady = false;
/** The toy's lettering, made here: the game ships no font files. */
function loadFont(): void {
  if (fontReady || typeof FontFace === 'undefined') return;
  fontReady = true;
  try {
    const face = new FontFace('Soft Pixel', buildPixelFont('Soft Pixel').buffer);
    document.fonts.add(face);
    void face.load().catch(() => {
      /* the stylesheet names a plain one after it */
    });
  } catch {
    /* the same */
  }
}

export const pocketKit = {
  make: (canvas: HTMLCanvasElement): Surface => {
    loadFont();
    return new PocketSurface(canvas);
  },
  art: (name: ArtName): Element => dots(name),
};
