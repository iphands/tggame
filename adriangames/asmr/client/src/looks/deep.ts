/**
 * Deep: dark water that lights up where it is touched. A real little tank of fluid (`Flow`) carries
 * the light about, and everything living in it, the jellyfish's arms and the plankton too, drifts with it.
 */
import { continuousHue, easeOutCubic, BOW_PATCH_COUNT, SHELL_PATCH_COUNT, type SceneId } from '../../../shared/src/scenes';
import { Flow } from '../../../shared/src/looks/flow';
import { softLimit, stepSpring, type Spring } from '../../../shared/src/looks/spring';
import { makeCanvas, Surface } from '../render';
import { lineArt, type ArtName } from './art';

type Ctx = CanvasRenderingContext2D;
const rnd = Math.random;
const TAU = Math.PI * 2;

function rgbOf(hue: number, s: number, l: number): [number, number, number] {
  const f = (n: number): number => {
    const k = (n + hue / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** A soft ball of light, one to each of 24 hues, stamped wherever something glows. */
const glows = new Map<number, HTMLCanvasElement>();
function glow(hue: number): HTMLCanvasElement {
  const k = ((Math.round(hue / 15) % 24) + 24) % 24;
  const had = glows.get(k);
  if (had) return had;
  const c = makeCanvas(96, 96);
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  f.addColorStop(0, `hsla(${k * 15}, 100%, 92%, 1)`);
  f.addColorStop(0.12, `hsla(${k * 15}, 100%, 74%, 0.75)`);
  f.addColorStop(0.35, `hsla(${k * 15}, 100%, 55%, 0.22)`);
  f.addColorStop(1, `hsla(${k * 15}, 100%, 45%, 0)`);
  g.fillStyle = f;
  g.fillRect(0, 0, 96, 96);
  glows.set(k, c);
  return c;
}

type Ring = { x: number; y: number; born: number; hue: number; strong: number };
type Star = { x: number; y: number; ty: number; hue: number };
type Mote = { x: number; y: number; vx: number; vy: number; hue: number; k: number };
type Crack = { x0: number; y0: number; x1: number; y1: number; born: number; wide: number };
type Tentacle = { u: number; pts: { x: number; y: number; px: number; py: number }[] };

const HEAL = 13000; // ms a crack takes to close
const RING = 4200;

export class DeepSurface extends Surface {
  override readonly strums = true;
  private flow = new Flow(8, 8);
  private cell = 10;
  private small = makeCanvas(1, 1);
  private mid = makeCanvas(1, 1);
  private pixels: ImageData | null = null;
  private driftX: Spring = { pos: 0, v: 0 };
  private driftY: Spring = { pos: 0, v: 0 };
  private squeeze: Spring = { pos: 0, v: 0 };
  private arms: Tentacle[] = [];
  private rings: Ring[] = [];
  private stars: Star[] = [];
  private floats: { x: number; y: number; k: number }[] = [];
  private cracks: Crack[] = [];
  private motes: Mote[] = [];
  private pluck = new Float32Array(12);
  private homes: { x: number; y: number }[] = [];

  override resize(): void {
    super.resize();
    this.fill();
  }

  override setScene(scene: SceneId): void {
    super.setScene(scene);
    this.fill();
  }

  private fill(): void {
    const { w, h } = this;
    if (w <= 0) return;
    this.cell = Math.max(w, h) / 112;
    this.flow = new Flow(Math.max(12, Math.ceil(w / this.cell)), Math.max(12, Math.ceil(h / this.cell)));
    this.small = makeCanvas(this.flow.w, this.flow.h);
    this.mid = makeCanvas(this.flow.w * 4, this.flow.h * 4);
    this.pixels = null;
    this.rings = [];
    this.stars = [];
    this.cracks = [];
    this.pluck.fill(0);
    this.arms = [];
    if (this.scene === 'rain') {
      this.floats = Array.from({ length: Math.min(1700, Math.round((w * h) / 420)) }, () => ({ x: rnd() * w, y: h * (0.02 + 0.98 * Math.sqrt(rnd())), k: rnd() }));
    }
    const n = this.scene === 'sand' ? Math.min(3000, Math.round((w * h) / 260)) : 90;
    this.motes = Array.from({ length: n }, () => ({ x: rnd() * w, y: rnd() * h, vx: 0, vy: 0, hue: [172, 190, 172, 214, 312][Math.floor(rnd() * 5)], k: rnd() }));
  }

  protected override makeBubbles(): void {
    super.makeBubbles();
    for (const b of this.bubbles) {
      b.r = 19 + rnd() * 14;
      b.x += (rnd() - 0.5) * 34;
      b.y = this.h * 0.15 + (b.y / this.h) * this.h * 0.68 + (rnd() - 0.5) * 26; // clear of the controls
    }
    this.homes = this.bubbles.map((b) => ({ x: b.x, y: b.y }));
  }

  /** Where it floats at rest: a little high and small, as the controls lie over the water and its arms hang down. */
  private berth(): { cx: number; cy: number; r: number } {
    return { cx: this.w / 2, cy: this.h * 0.47, r: Math.max(40, Math.min(this.w * 0.36, this.h * 0.25)) };
  }

  /** The jellyfish swims, and what may be touched swims with it. */
  protected override blob(): { cx: number; cy: number; r: number } {
    const b = this.berth();
    return { cx: b.cx + this.driftX.pos, cy: b.cy + this.driftY.pos, r: b.r };
  }

  // ---- the finger

  private hueNow(): number {
    if (this.scene === 'slime' && this.slimeAction === 'slime') return continuousHue(this.slimeStep);
    return 180 + 24 * Math.sin(performance.now() / 5200);
  }

  private shine(x: number, y: number, r: number, hue: number, much: number): void {
    const [a, b, c] = rgbOf(((hue % 360) + 360) % 360, 0.95, 0.5);
    this.flow.ink(x / this.cell, y / this.cell, r / this.cell, a * much, b * much, c * much);
  }

  protected override touched(x: number, y: number, dx: number, dy: number, poke: boolean): void {
    const c = this.cell;
    const n = Math.max(1, Math.min(12, Math.ceil(Math.hypot(dx, dy) / 26)));
    const hue = this.hueNow();
    for (let i = 1; i <= n; i++) {
      const px = x - dx + (dx * i) / n;
      const py = y - dy + (dy * i) / n;
      this.flow.push(px / c, py / c, 34 / c, ((dx / c) * 9) / n, ((dy / c) * 9) / n);
      this.shine(px, py, 20, hue, (poke ? 0.5 : 0.2) * (this.scene === 'paper' ? 0.12 : this.scene === 'slime' || this.scene === 'rain' ? 0.4 : 1));
    }
    if (poke) this.flow.burst(x / c, y / c, 40 / c, 18);
    if (this.scene === 'slime' && this.slimeAction === 'slime' && poke) {
      this.squeeze.v += 5;
      this.rings.push({ x, y, born: performance.now(), hue, strong: 1 });
    }
    if (this.scene === 'rain') {
      const last = this.rings[this.rings.length - 1];
      if (poke || !last || Math.hypot(last.x - x, last.y - y) > 46) this.ripple(x, y, hue, poke ? 1 : 0.6);
    }
    if (this.scene === 'paper') this.crack(x, y, dx, dy, poke);
  }

  private ripple(x: number, y: number, hue: number, strong: number): void {
    this.rings.push({ x, y, born: performance.now(), hue, strong });
    if (this.rings.length > 16) this.rings.shift();
  }

  /** Split the stone along the stroke, with a few branches running off it. */
  private crack(x: number, y: number, dx: number, dy: number, poke: boolean): void {
    const now = performance.now();
    const run = (px: number, py: number, a: number, len: number, wide: number): void => {
      while (len > 0) {
        const step = Math.min(len, 9 + rnd() * 16);
        a += (rnd() - 0.5) * 1.1;
        const qx = px + Math.cos(a) * step;
        const qy = py + Math.sin(a) * step;
        this.cracks.push({ x0: px, y0: py, x1: qx, y1: qy, born: now + rnd() * 500, wide });
        if (rnd() < 0.2 && wide > 0.3) run(qx, qy, a + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.6), len * 0.5, wide * 0.55);
        px = qx;
        py = qy;
        len -= step;
        wide *= 0.88;
      }
    };
    if (poke) for (let i = 0; i < 6; i++) run(x, y, (i / 6) * TAU + rnd(), 50 + rnd() * 90, 0.9);
    else {
      const d = Math.hypot(dx, dy);
      if (d < 1) return;
      const jx = x + (rnd() - 0.5) * 7;
      const jy = y + (rnd() - 0.5) * 7;
      const last = this.cracks[this.cracks.length - 1];
      this.cracks.push({ x0: x - dx, y0: y - dy, x1: x, y1: y, born: now, wide: 1 });
      if (last && rnd() < d / 26) run(jx, jy, Math.atan2(dy, dx) + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.9), 40 + rnd() * 110, 0.7);
    }
    if (this.cracks.length > 1500) this.cracks.splice(0, this.cracks.length - 1500);
  }

  override touch(x: number, y: number, poke = false): boolean {
    const popped = super.touch(x, y, poke);
    if (popped) {
      const b = this.bubbles.reduce((a, q) => (q.poppedAt > a.poppedAt ? q : a));
      this.flow.burst(b.x / this.cell, b.y / this.cell, 60 / this.cell, 46);
      this.shine(b.x, b.y, b.r * 1.3, this.lanternHue(b.phase), 1.3);
    }
    return popped;
  }

  override pressKey(index: number): void {
    super.pressKey(index);
    this.pluck[index] = 1;
    const x = ((index + 0.5) * this.w) / 12;
    const y = this.held ? this.lastY : this.h * 0.5;
    this.shine(x, y, 30, 166 + index * 6, 1.2);
    this.flow.burst(x / this.cell, y / this.cell, 50 / this.cell, 22);
  }

  private lanternHue(phase: number): number {
    return [174, 196, 36, 318, 174, 220][Math.floor(phase * 7) % 6];
  }

  // ---- water

  protected override paintBackground(g: Ctx): void {
    const { w, h } = this;
    const stone = this.scene === 'paper';
    const deep = g.createLinearGradient(0, 0, 0, h);
    deep.addColorStop(0, stone ? '#0b1118' : '#052238');
    deep.addColorStop(0.5, stone ? '#080d13' : '#031222');
    deep.addColorStop(1, stone ? '#05080c' : '#01060e');
    g.fillStyle = deep;
    g.fillRect(0, 0, w, h);
    if (stone) {
      // Slabs that only just catch some light, so there is something there to crack.
      for (let i = 0; i < 70; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const r = 50 + rnd() * 170;
        g.beginPath();
        for (let k = 0; k < 6; k++) g.lineTo(x + Math.cos((k / 6) * TAU + rnd() * 0.7) * r, y + Math.sin((k / 6) * TAU + rnd() * 0.7) * r * 0.7);
        g.closePath();
        g.fillStyle = rnd() < 0.5 ? 'rgba(130, 170, 200, 0.022)' : 'rgba(0, 0, 0, 0.12)';
        g.fill();
        g.strokeStyle = 'rgba(150, 190, 220, 0.045)';
        g.stroke();
      }
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = `rgba(170, 200, 225, ${rnd() * 0.07})`;
        g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
      }
      return;
    }
    // A last few shafts of daylight, from very far up.
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const x = w * (0.08 + i * 0.17 + rnd() * 0.06);
      const wide = w * (0.03 + rnd() * 0.06);
      const f = g.createLinearGradient(0, 0, 0, h * 0.75);
      f.addColorStop(0, `rgba(60, 150, 190, ${0.05 + rnd() * 0.05})`);
      f.addColorStop(1, 'rgba(60, 150, 190, 0)');
      g.fillStyle = f;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + wide, 0);
      g.lineTo(x + wide * 2.6 - w * 0.08, h * 0.75);
      g.lineTo(x - wide - w * 0.08, h * 0.75);
      g.closePath();
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** The dark, the light being carried about in it, and the specks that drift along. */
  private water(now: number, dt: number, specks = true): void {
    const { ctx, w, h, flow } = this;
    this.drawBackground();
    if (this.held) this.shine(this.lastX, this.lastY, 20, this.hueNow(), dt * (this.scene === 'paper' ? 0.2 : this.scene === 'slime' ? 0.7 : 1.8));
    // The water itself is never quite still.
    const t = (now / 1000) * this.ambient();
    flow.push(flow.w * (0.5 + 0.4 * Math.sin(t * 0.13)), flow.h * (0.5 + 0.4 * Math.cos(t * 0.17)), 9, Math.cos(t * 0.31) * dt * 7, Math.sin(t * 0.23) * dt * 5);
    flow.step(Math.min(dt, 0.04), 2.6);
    const g = this.small.getContext('2d')!;
    this.pixels ??= g.createImageData(flow.w, flow.h);
    const px = this.pixels.data;
    const [red, green, blue] = flow.dye;
    for (let i = 0, k = 0; i < red.length; i++, k += 4) {
      // Bright light bleeds a little into the other colours, as it does in an eye.
      const top = Math.max(red[i], green[i], blue[i]);
      const white = top > 0.75 ? (top - 0.75) * 0.55 : 0;
      px[k] = (red[i] + white) * 235;
      px[k + 1] = (green[i] + white) * 235;
      px[k + 2] = (blue[i] + white) * 235;
      px[k + 3] = 255;
    }
    g.putImageData(this.pixels, 0, 0);
    // Up in two steps: one alone would show the cells as diamonds.
    const m = this.mid.getContext('2d')!;
    m.imageSmoothingQuality = 'high';
    m.drawImage(this.small, 0, 0, this.mid.width, this.mid.height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.mid, 0, 0, w, h);
    if (specks) this.drawMotes(dt, now);
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawMotes(dt: number, now: number): void {
    const { ctx, w, h, cell, flow } = this;
    const many = this.motes.length > 200;
    const amb = this.ambient();
    for (const m of this.motes) {
      const s = flow.speed(m.x / cell, m.y / cell);
      const ease = Math.min(1, dt * 7);
      m.vx += (s.u * cell * 1.5 - m.vx) * ease;
      m.vy += (s.v * cell * 1.5 - m.vy) * ease;
      m.x += (m.vx + Math.sin(now / 1900 + m.k * 40) * 4 * amb) * dt;
      m.y += (m.vy + (Math.cos(now / 2300 + m.k * 60) * 4 - 1.5) * amb) * dt;
      if (m.x < -8) m.x = w + 7;
      else if (m.x > w + 8) m.x = -7;
      if (m.y < -8) m.y = h + 7;
      else if (m.y > h + 8) m.y = -7;
      const fast = Math.min(1, Math.hypot(m.vx, m.vy) / 170);
      const lit = Math.min(1, 0.07 + m.k * 0.13 + fast * 1.1);
      const size = many ? 1.4 + m.k * 1.3 + fast * 1.6 : 1.6 + m.k * 1.8;
      ctx.globalAlpha = lit;
      if (fast > 0.22 || (many && m.k > 0.985)) {
        const r = size * 5;
        ctx.drawImage(glow(m.hue + fast * 20), m.x - r, m.y - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = m.hue > 300 ? '#ff8fe0' : m.hue > 200 ? '#8fb8ff' : '#7ff5e2';
        ctx.fillRect(m.x - size / 2, m.y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- the jellyfish

  protected override drawSlime(now: number, dt: number): void {
    const { ctx } = this;
    const free = this.shellPatches.every((p) => p.gone);
    const base = this.berth();
    const t = (now / 1000) * this.ambient();
    // It drifts by itself once it is out, and comes along with a finger that strokes it.
    const lead = this.held && this.slimeAction === 'slime' ? softLimit(this.lastX - base.cx, this.lastY - base.cy, base.r * 0.55) : { x: Math.sin(t * 0.37) * base.r * 0.14, y: Math.sin(t * 0.61) * base.r * 0.09 };
    stepSpring(this.driftX, free ? lead.x : 0, 5, 3.4, dt);
    stepSpring(this.driftY, free ? lead.y : 0, 5, 3.4, dt);
    stepSpring(this.squeeze, 0, 46, 5, dt);
    this.water(now, dt);
    const { cx, cy, r } = this.blob();
    const hue = continuousHue(this.slimeStep);
    if (this.bowRemaining() < BOW_PATCH_COUNT || free) this.drawJelly(dt, t, cx, cy, r, hue);
    else for (const c of this.charms) this.stepCharm(c, dt, cx, cy, r, r);
    this.drawIce(cx, cy, r, t);
    this.drawLotus(cx, cy, r, t);
    this.drawScraps(now, dt);
    this.rings = this.rings.filter((q) => now - q.born < 1500);
    ctx.globalCompositeOperation = 'lighter';
    for (const q of this.rings) {
      const age = (now - q.born) / 1500;
      ctx.strokeStyle = `hsla(${q.hue}, 100%, 75%, ${0.5 * (1 - age)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 10 + easeOutCubic(age) * r * 1.5, 0, TAU);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawJelly(dt: number, t: number, cx: number, cy: number, r: number, hue: number): void {
    const { ctx } = this;
    const beat = Math.sin(t * 1.5) * 0.5 + 0.5;
    const tight = beat * beat * 0.09 + this.squeeze.pos * 0.14;
    const rx = r * (1.06 - tight);
    const top = cy - r * (0.9 + tight * 0.8);
    const hem = cy + r * 0.36;
    if (beat > 0.96) this.flow.push(cx / this.cell, (hem + r * 0.3) / this.cell, (r * 0.4) / this.cell, 0, 14 * dt * 10);

    // The arms first: chains that hang from the hem and are carried by the water.
    if (!this.arms.length) {
      this.arms = Array.from({ length: 17 }, (_, i) => {
        const u = (i / 16) * 2 - 1;
        const n = 13 + ((i * 7) % 5);
        return { u, pts: Array.from({ length: n }, (_x, k) => ({ x: cx + u * rx * 0.8, y: hem + k * r * 0.085, px: cx + u * rx * 0.8, py: hem + k * r * 0.085 })) };
      });
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = ctx.lineJoin = 'round';
    const link = r * 0.09;
    this.arms.forEach((arm, i) => {
      const { pts } = arm;
      pts[0].x = cx + arm.u * rx * 0.84;
      pts[0].y = hem - r * 0.02 + Math.abs(arm.u) * -r * 0.04;
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k];
        const s = this.flow.speed(p.x / this.cell, p.y / this.cell);
        const vx = (p.x - p.px) * 0.9 + s.u * this.cell * dt * 0.24;
        const vy = (p.y - p.py) * 0.9 + s.v * this.cell * dt * 0.24 + r * 0.42 * dt * dt * 6;
        p.px = p.x;
        p.py = p.y;
        p.x += vx + Math.sin(t * 1.4 + k * 0.55 + i * 1.7) * r * 0.05 * dt;
        p.y += vy;
        const q = pts[k - 1];
        const d = Math.hypot(p.x - q.x, p.y - q.y) || 1;
        p.x = q.x + ((p.x - q.x) / d) * link;
        p.y = q.y + ((p.y - q.y) / d) * link;
      }
      const thick = i % 4 === 0;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length - 1; k++) ctx.quadraticCurveTo(pts[k].x, pts[k].y, (pts[k].x + pts[k + 1].x) / 2, (pts[k].y + pts[k + 1].y) / 2);
      if (thick) {
        ctx.strokeStyle = `hsla(${hue + 24}, 90%, 62%, 0.16)`;
        ctx.lineWidth = r * 0.085;
        ctx.stroke();
      }
      ctx.strokeStyle = `hsla(${hue + (thick ? 24 : 0)}, 95%, 74%, ${thick ? 0.5 : 0.36})`;
      ctx.lineWidth = thick ? 2.6 : 1.5;
      ctx.stroke();
      for (let k = 2; k < pts.length; k += 3) {
        const s = (thick ? 9 : 6) * (1 + 0.5 * Math.sin(t * 2.2 - k * 0.7 + i));
        ctx.drawImage(glow(hue + 20), pts[k].x - s, pts[k].y - s, s * 2, s * 2);
      }
    });

    // The bell.
    const bell = new Path2D();
    bell.moveTo(cx - rx, hem - r * 0.1);
    bell.bezierCurveTo(cx - rx * 1.05, top + r * 0.2, cx - rx * 0.62, top, cx, top);
    bell.bezierCurveTo(cx + rx * 0.62, top, cx + rx * 1.05, top + r * 0.2, cx + rx, hem - r * 0.1);
    const frills = 8;
    for (let i = 0; i < frills; i++) {
      const x0 = cx + rx - ((i + 0.5) / frills) * rx * 2;
      const x1 = cx + rx - ((i + 1) / frills) * rx * 2;
      const sag = r * (0.12 + 0.05 * Math.sin(t * 2 + i * 1.9));
      bell.quadraticCurveTo(x0, hem + sag, x1, hem - r * 0.1 * Math.abs((x1 - cx) / rx) ** 3);
    }
    bell.closePath();
    ctx.globalAlpha = 0.5;
    ctx.drawImage(glow(hue), cx - r * 2.1, cy - r * 2.2, r * 4.2, r * 4.2);
    ctx.globalAlpha = 1;
    const flesh = ctx.createRadialGradient(cx - r * 0.15, cy - r * 0.25, r * 0.05, cx, cy - r * 0.15, r * 1.12);
    flesh.addColorStop(0, `hsla(${hue}, 95%, 72%, 0.34)`);
    flesh.addColorStop(0.55, `hsla(${hue}, 90%, 55%, 0.20)`);
    flesh.addColorStop(0.88, `hsla(${hue - 12}, 95%, 60%, 0.40)`);
    flesh.addColorStop(1, `hsla(${hue + 14}, 100%, 78%, 0.72)`);
    ctx.fillStyle = flesh;
    ctx.fill(bell);
    // ribs, from the crown down to each fold of the hem
    ctx.save();
    ctx.clip(bell);
    ctx.lineWidth = 1.6;
    for (let i = 1; i < frills; i++) {
      const u = (i / frills) * 2 - 1;
      ctx.strokeStyle = `hsla(${hue + 10}, 100%, 82%, 0.24)`;
      ctx.beginPath();
      ctx.moveTo(cx + u * rx * 0.12, top + r * 0.05);
      ctx.bezierCurveTo(cx + u * rx * 0.85, top + r * 0.25, cx + u * rx * 1.08, cy, cx + u * rx, hem + r * 0.1);
      ctx.stroke();
    }
    // four pale rings in the middle, as a moon jelly has
    for (const [ox, oy] of [[-0.2, -0.42], [0.2, -0.42], [-0.23, -0.12], [0.23, -0.12]]) {
      ctx.beginPath();
      ctx.ellipse(cx + ox * rx, cy + oy * r, r * 0.15, r * 0.12, Math.atan2(-0.27 - oy, -ox), 0.55, TAU - 0.55);
      ctx.strokeStyle = `hsla(${hue + 34}, 100%, 84%, ${0.26 + 0.16 * beat})`;
      ctx.lineWidth = r * 0.045;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    const density = this.charmDensity();
    for (const c of this.charms) {
      const at = this.stepCharm(c, dt, cx, cy - r * 0.2, rx * 0.82, r * 0.54);
      const sprite = this.charmSprite(c.charmId);
      if (!sprite) continue;
      const size = r * c.sizeFrac * 2.1 * density;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.4;
      ctx.drawImage(glow(hue + 30), at.x - size, at.y - size, size * 2, size * 2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.93;
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.rotate(c.spinAngle);
      ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `hsla(${hue + 14}, 100%, 85%, 0.75)`;
    ctx.lineWidth = 2;
    ctx.stroke(bell);
    // a soft sheen on the crown, and lights chasing each other along the hem
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = r * 0.035;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.02, rx * 0.8, r * 0.78, 0, Math.PI * 1.17, Math.PI * 1.42);
    ctx.stroke();
    for (let i = 0; i <= 16; i++) {
      const u = (i / 16) * 2 - 1;
      const on = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.6 - i * 0.8)) ** 3;
      const s = r * 0.085 * (0.6 + on);
      ctx.globalAlpha = on;
      ctx.drawImage(glow(hue + 40), cx + u * rx * 0.96 - s, hem - r * 0.1 * Math.abs(u) ** 3 - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The hard layer: slabs of ice frozen round the jellyfish, its light coming through them. */
  private drawIce(cx: number, cy: number, r: number, t: number): void {
    const { ctx } = this;
    this.shellPatches.forEach((p, i) => {
      if (p.gone) return;
      const a0 = -Math.PI + (i / SHELL_PATCH_COUNT) * TAU;
      const a1 = a0 + TAU / SHELL_PATCH_COUNT;
      const mid = (a0 + a1) / 2 + (p.dots[0].rad - 0.6) * 0.3;
      const out = 1.0 + p.dots[1].rad * 0.12;
      const pt = (a: number, q: number): [number, number] => [cx + Math.cos(a) * r * 1.05 * q, cy + Math.sin(a) * r * 0.95 * q];
      const face = (pts: [number, number][], light: number): void => {
        ctx.beginPath();
        pts.forEach((q) => ctx.lineTo(...q));
        ctx.closePath();
        ctx.fillStyle = `hsla(${196 + light * 10}, ${62 - light * 14}%, ${24 + light * 52}%, 0.94)`;
        ctx.fill();
      };
      const c: [number, number] = [cx, cy];
      const knee = pt(mid, 0.52 + p.dots[2].rad * 0.2);
      const lamp = (a: number): number => 0.35 + 0.5 * Math.max(0, Math.cos(a + 2.2)) + 0.1 * Math.sin(t * 0.8 + i);
      face([c, pt(a0, 0.97), knee], lamp(a0));
      face([c, knee, pt(a1, 0.97)], lamp(a1) * 0.72);
      face([pt(a0, 0.97), pt(mid, out), knee], lamp(mid) * 1.1);
      face([knee, pt(mid, out), pt(a1, 0.97)], lamp(mid) * 0.5);
      ctx.strokeStyle = 'rgba(214, 246, 255, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (const q of [pt(a0, 0.97), pt(mid, out), pt(a1, 0.97)]) {
        ctx.moveTo(...knee);
        ctx.lineTo(...q);
      }
      ctx.moveTo(...c);
      ctx.lineTo(...pt(a0, 0.97));
      ctx.lineTo(...pt(mid, out));
      ctx.lineTo(...pt(a1, 0.97));
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      const s = r * 0.09;
      ctx.drawImage(glow(190), knee[0] - s, knee[1] - s, s * 2, s * 2);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  /** The soft layer: a closed lotus, whose petals fold back one by one. */
  private drawLotus(cx: number, cy: number, r: number, t: number): void {
    const { ctx } = this;
    if (this.bowRemaining() === 0) return;
    const breathe = 1 + 0.015 * Math.sin(t * 0.9);
    // Outer petals are laid first and stand further out; every petal covers its own wedge and a little more.
    for (const layer of [0, 1]) {
      this.bowPatches.forEach((p, i) => {
        if (p.gone) return;
        const step = TAU / BOW_PATCH_COUNT;
        const a = -Math.PI + (i + 0.5) * step;
        const open = easeOutCubic(p.progress);
        const long = r * (layer ? 1.0 : 1.24) * breathe;
        const wide = r * (layer ? 0.46 : 0.5);
        ctx.save();
        ctx.translate(cx + Math.cos(a) * open * r * 0.55, cy + Math.sin(a) * open * r * 0.5);
        ctx.rotate(a + (layer ? 0 : step * 0.18));
        ctx.scale(1 - open * 0.25, 1 + open * 0.18);
        ctx.globalAlpha = 1 - open * 0.35;
        const petal = new Path2D();
        petal.moveTo(-r * 0.05, 0);
        petal.bezierCurveTo(long * 0.28, -wide * 1.12, long * 0.74, -wide * 0.98, long, 0);
        petal.bezierCurveTo(long * 0.74, wide * 0.98, long * 0.28, wide * 1.12, -r * 0.05, 0);
        petal.closePath();
        const f = ctx.createLinearGradient(0, 0, long, 0);
        f.addColorStop(0, layer ? '#ffd9f0' : '#7a1f6b');
        f.addColorStop(0.3, layer ? '#d65aa8' : '#6d1a68');
        f.addColorStop(0.8, layer ? '#7c2382' : '#451058');
        f.addColorStop(1, layer ? '#ff9ed8' : '#c94fa6');
        ctx.fillStyle = f;
        ctx.fill(petal);
        ctx.save();
        ctx.clip(petal);
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = 1.2;
        for (let k = -4; k <= 4; k++) {
          ctx.strokeStyle = `rgba(255, 170, 230, ${0.32 - Math.abs(k) * 0.045})`;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(long * 0.5, k * wide * 0.32, long, k * wide * 0.05);
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(255, 196, 236, 0.75)';
        ctx.lineWidth = 1.7;
        ctx.stroke(petal);
        const s = r * 0.11 * (0.8 + 0.3 * Math.sin(t * 1.7 + i));
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(glow(318), long * 0.96 - s, -s, s * 2, s * 2);
        ctx.restore();
      });
    }
    ctx.globalCompositeOperation = 'lighter';
    const s = r * (0.52 + 0.05 * Math.sin(t * 1.3));
    ctx.drawImage(glow(45), cx - s, cy - s, s * 2, s * 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Loose petals and splinters sink slowly: this is water. */
  private drawScraps(now: number, dt: number): void {
    const { ctx } = this;
    this.shards = this.shards.filter((s) => now - s.born < s.life * 3.4);
    for (const s of this.shards) {
      const age = (now - s.born) / (s.life * 3.4);
      s.vx *= 1 - 2.2 * dt;
      s.vy += (34 - s.vy) * 2.2 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.a += s.va * dt * 0.3;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.a);
      ctx.globalAlpha = 1 - age;
      ctx.beginPath();
      if (s.kind === 'fabric') {
        ctx.ellipse(0, 0, 17, 7, 0, 0, TAU);
        ctx.fillStyle = '#c94fa6';
      } else {
        ctx.moveTo(-11, -3);
        ctx.lineTo(2, -9);
        ctx.lineTo(12, 3);
        ctx.lineTo(-2, 8);
        ctx.closePath();
        ctx.fillStyle = '#9fdcf0';
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ---- starfall

  protected override drawRain(now: number, dt: number): void {
    const { ctx, w, h } = this;
    this.water(now, dt, false);
    if (this.stars.length < 3 && rnd() < dt * 0.7 * this.ambient()) {
      this.stars.push({ x: rnd() * w, y: -30, ty: h * (0.15 + rnd() * 0.8), hue: [174, 200, 40, 312][Math.floor(rnd() * 4)] });
    }
    this.rings = this.rings.filter((q) => now - q.born < RING);
    ctx.globalCompositeOperation = 'lighter';
    // Points of starlight afloat: each is lifted by every ring that passes, so where rings meet it shows.
    for (const f of this.floats) {
      let lift = 0;
      let hue = 190;
      for (const q of this.rings) {
        const age = (now - q.born) / 1000;
        const d = Math.hypot(f.x - q.x, (f.y - q.y) * 2.1);
        const front = age * 165;
        const back = front - d;
        if (back < 0 || back > 230) continue;
        const env = Math.sin((back / 230) * Math.PI) * (1 - age / (RING / 1000)) * q.strong;
        lift += Math.sin(back * 0.085) * env;
        if (env > 0.2) hue = q.hue;
      }
      const near = 0.45 + 0.75 * (f.y / h);
      const twinkle = 0.16 + 0.22 * f.k * (0.6 + 0.4 * Math.sin(now / 900 + f.k * 50));
      const lit = Math.min(1, twinkle + Math.abs(lift) * 0.95);
      const y = f.y - lift * 13 * near;
      ctx.globalAlpha = lit;
      if (Math.abs(lift) > 0.16) {
        const s = (5 + 9 * Math.abs(lift)) * near;
        ctx.drawImage(glow(hue), f.x - s, y - s, s * 2, s * 2);
      } else {
        const s = 1.5 * near + f.k;
        ctx.fillStyle = '#a9e8ff';
        ctx.fillRect(f.x - s / 2, y - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
    for (const q of this.rings) {
      const age = (now - q.born) / 1000;
      const fade = (1 - age / (RING / 1000)) ** 1.5 * q.strong;
      for (const back of [0, 37, 74]) {
        const rad = age * 165 - back;
        if (rad <= 0) continue;
        ctx.strokeStyle = `hsla(${q.hue}, 100%, 72%, ${fade * (0.85 - back * 0.008)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(q.x, q.y, rad, rad / 2.1, 0, 0, TAU);
        ctx.stroke();
      }
    }
    this.stars = this.stars.filter((s) => {
      s.y += dt * 520;
      const tail = ctx.createLinearGradient(s.x, s.y - 130, s.x, s.y);
      tail.addColorStop(0, `hsla(${s.hue}, 100%, 70%, 0)`);
      tail.addColorStop(1, `hsla(${s.hue}, 100%, 86%, 0.85)`);
      ctx.strokeStyle = tail;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 130);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
      ctx.drawImage(glow(s.hue), s.x - 15, s.y - 15, 30, 30);
      if (s.y < s.ty) return true;
      this.ripple(s.x, s.ty, s.hue, 0.7);
      this.shine(s.x, s.ty, 18, s.hue, 0.6);
      return false;
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---- lanterns

  protected override drawBubbles(now: number, dt: number): void {
    const { ctx, cell } = this;
    this.water(now, dt);
    const t = (now / 1000) * this.ambient();
    ctx.globalCompositeOperation = 'lighter';
    this.bubbles.forEach((b, i) => {
      const home = this.homes[i] ?? b;
      const s = this.flow.speed(b.x / cell, b.y / cell);
      b.x += (s.u * cell * 1.3 + (home.x + Math.sin(t * 0.4 + b.phase * 5) * 9 - b.x) * 0.9) * dt;
      b.y += (s.v * cell * 1.3 + (home.y + Math.cos(t * 0.33 + b.phase * 7) * 11 - b.y) * 0.9) * dt;
      let k = 1;
      if (b.poppedAt) {
        const age = now - b.poppedAt;
        if (age < 2600) return;
        k = easeOutCubic((age - 2600) / 1500);
        if (k >= 1) b.poppedAt = 0;
      }
      const hue = this.lanternHue(b.phase);
      const pulse = 0.72 + 0.28 * Math.sin(t * 1.1 + b.phase * 3);
      const r = b.r * k * (1 + 0.04 * Math.sin(t * 1.6 + b.phase));
      ctx.globalAlpha = pulse * k;
      ctx.drawImage(glow(hue), b.x - r * 2.5, b.y - r * 2.5, r * 5, r * 5);
      ctx.globalAlpha = k;
      ctx.fillStyle = `hsla(${hue}, 100%, 60%, 0.16)`;
      ctx.strokeStyle = `hsla(${hue}, 100%, 82%, 0.75)`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // eight combs of light, like a sea gooseberry's
      ctx.strokeStyle = `hsla(${hue + 26}, 100%, 85%, 0.38)`;
      ctx.lineWidth = 1.2;
      const turn = Math.sin(t * 0.5 + b.phase * 4) * 0.6;
      for (const u of [-0.72, -0.28, 0.28, 0.72]) {
        ctx.beginPath();
        ctx.ellipse(b.x, b.y, Math.abs(u) * r, r, turn, u < 0 ? Math.PI / 2 : -Math.PI / 2, u < 0 ? Math.PI * 1.5 : Math.PI / 2);
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---- cracks

  protected override drawPaper(now: number): void {
    const { ctx } = this;
    this.water(now, this.dt, false);
    this.cracks = this.cracks.filter((c) => now - c.born < HEAL);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    // One path for each age, drawn wide and dim, then narrow and bright: far fewer strokes than cracks.
    const AGES = 10;
    const paths = Array.from({ length: AGES * 2 }, () => new Path2D());
    const used = new Array<boolean>(AGES * 2).fill(false);
    for (const c of this.cracks) {
      const age = (now - c.born) / HEAL;
      if (age < 0) continue;
      const k = Math.min(AGES - 1, Math.floor(age * AGES)) * 2 + (c.wide > 0.62 ? 0 : 1);
      paths[k].moveTo(c.x0, c.y0);
      paths[k].lineTo(c.x1, c.y1);
      used[k] = true;
    }
    paths.forEach((p, k) => {
      if (!used[k]) return;
      const life = 1 - Math.floor(k / 2) / AGES;
      const wide = k % 2 ? 0.55 : 1;
      const flicker = 0.88 + 0.12 * Math.sin(now / 210 + k);
      const hue = 28 + (1 - life) * -34; // white hot, then ember
      for (const [w, a, l] of [[26, 0.07, 50], [11, 0.17, 55], [4.4, 0.55, 62], [1.7, 1, 90]] as const) {
        ctx.lineWidth = w * wide * (0.35 + 0.65 * life);
        ctx.strokeStyle = `hsla(${hue + l * 0.1}, 100%, ${l * (0.5 + 0.5 * life)}%, ${a * life ** 0.7 * flicker})`;
        ctx.stroke(p);
      }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  protected override drawSand(now: number, dt: number): void {
    this.water(now, dt);
  }

  // ---- the harp

  protected override drawKeys(now: number): void {
    const { ctx, w, h } = this;
    this.water(now, this.dt);
    const keep = Math.pow(0.5, this.dt / 0.42);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const top = (u: number): number => h * (0.19 + 0.16 * u * u + 0.03 * Math.sin(u * 7));
    const foot = (u: number): number => h * (0.82 - 0.1 * u);
    for (let i = 0; i < 12; i++) {
      this.pluck[i] *= keep;
      const ring = this.pluck[i];
      const u = i / 11;
      const x = ((i + 0.5) * w) / 12;
      const y0 = top(u);
      const y1 = foot(u);
      const hue = 170 + i * 13;
      const path = new Path2D();
      path.moveTo(x, y0);
      for (let k = 1; k <= 26; k++) {
        const s = k / 26;
        const sway = Math.sin(Math.PI * s) * Math.sin(now / (26 - i * 0.7)) + 0.4 * Math.sin(Math.PI * 3 * s) * Math.cos(now / 15);
        path.lineTo(x + sway * ring * w * 0.013, y0 + (y1 - y0) * s);
      }
      for (const [lw, a] of [[18, 0.05 + ring * 0.12], [7, 0.13 + ring * 0.3], [2.2 + (11 - i) * 0.12, 0.6 + ring * 0.4]]) {
        ctx.lineWidth = lw;
        ctx.strokeStyle = `hsla(${hue}, 100%, ${66 + ring * 24}%, ${a})`;
        ctx.stroke(path);
      }
      for (const y of [y0, y1]) {
        const s = 15 + ring * 22;
        ctx.drawImage(glow(hue), x - s, y - s, s * 2, s * 2);
      }
    }
    // the frame: two long curves of light holding the strings
    for (const edge of [top, foot]) {
      const p = new Path2D();
      for (let k = -1; k <= 24; k++) p.lineTo((k / 23) * w, edge(((k / 23) * 12 - 0.5) / 11));
      ctx.lineWidth = 12;
      ctx.strokeStyle = 'rgba(80, 190, 220, 0.10)';
      ctx.stroke(p);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(170, 240, 255, 0.5)';
      ctx.stroke(p);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

export const deepKit = {
  make: (canvas: HTMLCanvasElement): Surface => new DeepSurface(canvas),
  art: (name: ArtName): Element => lineArt(name),
};
