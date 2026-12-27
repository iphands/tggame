/**
 * The pictures under the finger. Canvas 2D only — no image files, no `shadowBlur`,
 * no `ctx.filter` (both are frame-killers on WebKit). Richness comes from cached
 * static layers, pre-rendered sprites, gradients and layered light, never from
 * per-particle allocation.
 *
 * The main screen owns the requestAnimationFrame loop; the surface only knows
 * scenes, particles and where the touch last was. `main.ts` decides what a touch
 * sounds like, this decides what it looks like.
 */
import { fitDpr, PIXEL_BUDGET } from '@tggame/base/client/canvas';
import { reducedMotion } from '@tggame/base/client/dom';
import {
  continuousHue,
  easeOutCubic,
  splashCount,
  wobbleRadius,
  type SceneId,
} from '../../shared/src/scenes';

type Ripple = { x: number; y: number; born: number; level: number };
type Drop = { x: number; y: number; vx: number; vy: number; born: number; life: number };
type Bead = { x: number; y: number; r: number; seed: number };
type Streak = { x: number; y: number; v: number; seed: number };
type Bubble = { x: number; y: number; r: number; phase: number; poppedAt: number };
type Floater = { x: number; y: number; r: number; phase: number; seed: number };
type PopBurst = { x: number; y: number; born: number; r: number; seed: number };
type Fibre = { x: number; y: number; a: number; len: number; shade: number };
type Grain = { x: number; y: number; vx: number; vy: number; born: number; life: number; shade: number };
type Dimple = { x: number; y: number; born: number };
type SlimeBlob = { hx: number; hy: number; x: number; y: number; vx: number; vy: number; r: number; seed: number };
type SlimeBubble = { x: number; y: number; r: number; born: number; seed: number };
type Strand = { x1: number; y1: number; x2: number; y2: number; born: number };

/** Twice base's usual budget: an iPad keeps its full sharpness, and only a 4K screen is held back. */
const PIXELS = PIXEL_BUDGET * 2;
const POP_LIFETIME = 1200; // ms before a popped bubble drifts back in
const SPRITE = 160; // slime blob sprite size, CSS pixels
const BUBBLE_SPRITE = 128;

/** Rounded-rect path, with a fallback for iPadOS before 16.4, where `roundRect` does not exist. */
function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** A soft white glow sprite, drawn scaled with `globalAlpha` for every highlight. */
function makeGlowSprite(): HTMLCanvasElement {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** One iridescent soap-film bubble, baked once and drawn scaled per bubble. */
function makeBubbleSprite(hue: number): HTMLCanvasElement {
  const c = makeCanvas(BUBBLE_SPRITE, BUBBLE_SPRITE);
  const g = c.getContext('2d')!;
  const cx = BUBBLE_SPRITE / 2;
  const grad = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0, 'rgba(255,255,255,0.10)');
  grad.addColorStop(0.55, `hsla(${hue}, 80%, 80%, 0.12)`);
  grad.addColorStop(0.82, `hsla(${hue}, 90%, 70%, 0.26)`);
  grad.addColorStop(0.96, `hsla(${hue}, 95%, 85%, 0.55)`);
  grad.addColorStop(1, `hsla(${hue}, 95%, 90%, 0.9)`);
  g.beginPath();
  g.arc(cx, cx, cx - 2, 0, Math.PI * 2);
  g.fillStyle = grad;
  g.fill();
  // A second film colour, sweeping the rim — soap, not glass.
  g.beginPath();
  g.arc(cx, cx, cx - 3, Math.PI * 0.15, Math.PI * 0.85);
  g.strokeStyle = `hsla(${(hue + 70) % 360}, 90%, 80%, 0.4)`;
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.arc(cx, cx, cx - 2, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 2;
  g.stroke();
  // Key light, upper left, and a small secondary glint.
  g.beginPath();
  g.ellipse(cx * 0.72, cx * 0.62, 15, 10, -0.6, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.beginPath();
  g.arc(cx * 1.24, cx * 1.16, 5, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.fill();
  return c;
}

/** One glossy goo blob, baked per hue bucket and drawn scaled. Light from the top-left. */
function makeSlimeSprite(hue: number): HTMLCanvasElement {
  const c = makeCanvas(SPRITE, SPRITE);
  const g = c.getContext('2d')!;
  const cx = SPRITE / 2;
  const grad = g.createRadialGradient(SPRITE * 0.42, SPRITE * 0.36, 4, cx, cx, cx);
  grad.addColorStop(0, `hsla(${hue}, 95%, 82%, 0.95)`);
  grad.addColorStop(0.35, `hsla(${hue}, 88%, 62%, 0.9)`);
  grad.addColorStop(0.75, `hsla(${hue}, 82%, 48%, 0.88)`);
  grad.addColorStop(1, `hsla(${hue}, 78%, 38%, 0.92)`);
  g.beginPath();
  g.arc(cx, cx, cx - 2, 0, Math.PI * 2);
  g.fillStyle = grad;
  g.fill();
  // Rim light: bright where the light hits, dark where it doesn't.
  g.beginPath();
  g.arc(cx, cx, cx - 3, Math.PI * 0.85, Math.PI * 1.75);
  g.strokeStyle = `hsla(${hue}, 95%, 88%, 0.85)`;
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.arc(cx, cx, cx - 3, Math.PI * 0.1, Math.PI * 0.7);
  g.strokeStyle = `hsla(${hue}, 80%, 28%, 0.5)`;
  g.lineWidth = 4;
  g.stroke();
  // Specular highlight and a smaller glint.
  g.beginPath();
  g.ellipse(SPRITE * 0.36, SPRITE * 0.3, 15, 9, -0.6, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.beginPath();
  g.arc(SPRITE * 0.62, SPRITE * 0.5, 5, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.fill();
  // A faint inner swirl, so the goo reads as liquid, not a ball.
  g.beginPath();
  g.arc(SPRITE * 0.58, SPRITE * 0.6, 20, 0.4, 2.6);
  g.strokeStyle = `hsla(${hue}, 90%, 80%, 0.28)`;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.stroke();
  return c;
}

export class Surface {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  scene: SceneId = 'rain';
  private w = 0;
  private h = 0;
  private dpr = 1;
  private bg: HTMLCanvasElement | null = null;
  private bgDirty = true;
  private lastNow = 0;
  private lastTouchAt = 0;
  private ripples: Ripple[] = [];
  private drops: Drop[] = [];
  private streaks: Streak[] = [];
  private beads: Bead[] = [];
  private bubbles: Bubble[] = [];
  private floaters: Floater[] = [];
  private popBursts: PopBurst[] = [];
  private fibres: Fibre[] = [];
  private grains: Grain[] = [];
  private dimples: Dimple[] = [];
  private slimeBlobs: SlimeBlob[] = [];
  private slimeBubbles: SlimeBubble[] = [];
  private slimeStep = 0; // position along the rainbow; a poke steps it, a drag flows it
  private strand: Strand | null = null;
  private scrollX = 0;
  private scrollY = 0;
  private crease: { x: number; y: number; born: number } | null = null;
  private pressedKey = -1;
  private pressedAt = 0;
  private keyGrains: number[][] = [];
  private lastX = 0;
  private lastY = 0;
  private glow: HTMLCanvasElement | null = null;
  private bubbleSprites: HTMLCanvasElement[] | null = null;
  private slimeSprites = new Map<number, HTMLCanvasElement>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    this.setScene('rain');
  }

  /** Ambient motion slows to a crawl under reduced motion; touch feedback stays full speed. */
  private ambient(): number {
    return reducedMotion() ? 0.15 : 1;
  }

  resize(): void {
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.dpr = fitDpr(this.w, this.h, 2, PIXELS);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.bgDirty = true; // rebuild lazily on the next frame, never per resize event
    this.makeStreaks();
    this.makeBeads();
    this.makeBubbles();
    this.makeFloaters();
    this.makeFibres();
    this.makeKeyGrains();
    this.makeSlime();
  }

  setScene(scene: SceneId): void {
    this.scene = scene;
    this.bg = null; // evict the old scene's background; only one lives at a time
    this.bgDirty = true;
    this.ripples = [];
    this.drops = [];
    this.popBursts = [];
    this.grains = [];
    this.dimples = [];
    this.crinkleReset();
    this.pressedKey = -1;
    this.scrollX = 0;
    this.scrollY = 0;
    this.slimeBubbles = [];
    this.strand = null;
    this.makeBubbles();
    this.makeFloaters();
    this.makeFibres();
    this.makeSlime();
  }

  private crinkleReset(): void {
    this.crease = null;
  }

  /** A finger landed or moved to (x, y) in canvas-local CSS pixels. Returns true when a bubble popped. */
  touch(x: number, y: number, poke = false): boolean {
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.lastX = x;
    this.lastY = y;
    this.lastTouchAt = performance.now();
    switch (this.scene) {
      case 'rain': {
        this.ripples.push({ x, y, born: performance.now(), level: poke ? 0.8 : 0.5 });
        if (this.ripples.length > 60) this.ripples.shift();
        for (let i = 0; i < splashCount(poke ? 0.8 : 0.4); i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 40 + Math.random() * 130;
          this.drops.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 60,
            born: performance.now(),
            life: 420 + Math.random() * 160,
          });
        }
        if (this.drops.length > 140) this.drops.splice(0, this.drops.length - 140);
        break;
      }
      case 'bubbles': {
        const b = this.bubbles.find((b) => b.poppedAt === 0 && Math.hypot(b.x - x, b.y - y) < b.r + 6);
        if (b) {
          b.poppedAt = performance.now();
          this.popBursts.push({ x: b.x, y: b.y, born: performance.now(), r: b.r, seed: Math.random() * 10 });
          if (this.popBursts.length > 24) this.popBursts.shift();
          return true;
        }
        break;
      }
      case 'paper':
        this.scrollX = Math.max(-40, Math.min(40, this.scrollX + dx * 0.3));
        this.scrollY = Math.max(-40, Math.min(40, this.scrollY + dy * 0.3));
        this.crease = { x, y, born: performance.now() };
        break;
      case 'slime':
        this.slimeStep += poke ? 1 : 0.06; // poke: next rainbow colour; drag: flow onward
        for (const b of this.slimeBlobs) {
          const d = Math.hypot(b.x - x, b.y - y);
          if (d < 130 && d > 0.01) {
            const push = ((130 - d) / 130) * 0.9;
            b.vx += ((b.x - x) / d) * push;
            b.vy += ((b.y - y) / d) * push;
          }
        }
        if (Math.hypot(dx, dy) > 4) {
          this.strand = { x1: x - dx, y1: y - dy, x2: x, y2: y, born: performance.now() };
        }
        if (this.slimeBubbles.length < 60) {
          for (let i = 0; i < 2; i++) {
            this.slimeBubbles.push({
              x: x + (Math.random() - 0.5) * 40,
              y: y + (Math.random() - 0.5) * 20,
              r: 3 + Math.random() * 7,
              born: performance.now(),
              seed: Math.random() * 10,
            });
          }
        }
        break;
      case 'sand':
        this.dimples.push({ x, y, born: performance.now() });
        if (this.dimples.length > 12) this.dimples.shift();
        for (let i = 0; i < 6; i++) {
          this.grains.push({
            x: x + (Math.random() - 0.5) * 14,
            y: y + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 90,
            vy: (Math.random() - 0.5) * 90,
            born: performance.now(),
            life: 1400 + Math.random() * 1200,
            shade: Math.random(),
          });
        }
        if (this.grains.length > 500) this.grains.splice(0, this.grains.length - 500);
        break;
      case 'keys':
        break; // keys are handled by pressKey, so a drag does not re-strike them
    }
    return false;
  }

  /** A key was struck. */
  pressKey(index: number): void {
    this.pressedKey = index;
    this.pressedAt = performance.now();
  }

  // ---- generated scenery -------------------------------------------------------

  private makeStreaks(): void {
    this.streaks = Array.from({ length: 44 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      v: 180 + Math.random() * 260,
      seed: Math.random(),
    }));
  }

  private makeBeads(): void {
    this.beads = Array.from({ length: 26 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      r: 2 + Math.random() * 4.5,
      seed: Math.random(),
    }));
  }

  private makeBubbles(): void {
    const cols = Math.min(14, Math.max(4, Math.floor(this.w / 92)));
    const rows = Math.min(10, Math.max(4, Math.floor(this.h / 110)));
    this.bubbles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.bubbles.push({
          x: ((c + 0.5) * this.w) / cols + (Math.random() - 0.5) * 14,
          y: ((r + 0.5) * this.h) / rows + (Math.random() - 0.5) * 14,
          r: 26 + Math.random() * 10,
          phase: Math.random() * Math.PI * 2,
          poppedAt: 0,
        });
      }
    }
  }

  private makeFloaters(): void {
    this.floaters = Array.from({ length: 10 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      r: 5 + Math.random() * 9,
      phase: Math.random() * Math.PI * 2,
      seed: Math.random(),
    }));
  }

  private makeFibres(): void {
    this.fibres = Array.from({ length: 170 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      a: Math.random() * Math.PI,
      len: 8 + Math.random() * 24,
      shade: Math.random(),
    }));
  }

  private makeKeyGrains(): void {
    this.keyGrains = Array.from({ length: 12 }, () =>
      Array.from({ length: 4 }, () => 0.15 + Math.random() * 0.7),
    );
  }

  private makeSlime(): void {
    this.slimeBlobs = Array.from({ length: 12 }, (_, i) => {
      const hx = ((i % 4) + 0.5) * (this.w / 4);
      const hy = ((Math.floor(i / 4) + 0.5) * this.h) / 3;
      return { hx, hy, x: hx, y: hy, vx: 0, vy: 0, r: 40 + Math.random() * 22, seed: Math.random() * 10 };
    });
  }

  // ---- cached background -------------------------------------------------------

  private ensureBackground(): void {
    if (!this.bgDirty && this.bg && this.bg.width === this.canvas.width && this.bg.height === this.canvas.height) return;
    const bg = makeCanvas(this.canvas.width, this.canvas.height);
    const g = bg.getContext('2d')!;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const { w, h } = this;
    switch (this.scene) {
      case 'rain': {
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#0a1830');
        sky.addColorStop(0.55, '#22395c');
        sky.addColorStop(0.78, '#3d5a84');
        sky.addColorStop(1, '#2a425f');
        g.fillStyle = sky;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
          g.globalAlpha = 0.15 + Math.random() * 0.4;
          g.fillStyle = '#dfeaff';
          g.fillRect(Math.random() * w, Math.random() * h * 0.4, 1.4, 1.4);
        }
        g.globalAlpha = 1;
        // Moon and its halo, top right.
        const halo = g.createRadialGradient(w * 0.78, h * 0.17, 8, w * 0.78, h * 0.17, 130);
        halo.addColorStop(0, 'rgba(230, 238, 255, 0.5)');
        halo.addColorStop(1, 'rgba(230, 238, 255, 0)');
        g.fillStyle = halo;
        g.fillRect(w * 0.78 - 130, h * 0.17 - 130, 260, 260);
        g.beginPath();
        g.arc(w * 0.78, h * 0.17, 30, 0, Math.PI * 2);
        g.fillStyle = '#eef2ff';
        g.fill();
        g.beginPath();
        g.arc(w * 0.78 + 10, h * 0.17 - 8, 27, 0, Math.PI * 2);
        g.fillStyle = 'rgba(34, 57, 92, 0.85)';
        g.fill();
        // Distant hills, two sine layers.
        for (const [baseY, amp, col] of [
          [h * 0.68, 22, '#1b2f4e'],
          [h * 0.76, 16, '#14263f'],
        ] as const) {
          g.beginPath();
          g.moveTo(0, h);
          for (let x = 0; x <= w; x += 24) {
            g.lineTo(x, baseY + Math.sin(x * 0.008 + amp) * amp * 0.6 + Math.sin(x * 0.02) * 6);
          }
          g.lineTo(w, h);
          g.closePath();
          g.fillStyle = col;
          g.fill();
        }
        const mist = g.createLinearGradient(0, h * 0.7, 0, h);
        mist.addColorStop(0, 'rgba(190, 220, 255, 0)');
        mist.addColorStop(1, 'rgba(190, 220, 255, 0.22)');
        g.fillStyle = mist;
        g.fillRect(0, h * 0.7, w, h * 0.3);
        break;
      }
      case 'bubbles': {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#1e1636');
        grad.addColorStop(0.55, '#342554');
        grad.addColorStop(1, '#221a40');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        // Bokeh behind the bubbles.
        for (let i = 0; i < 26; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const r = 18 + Math.random() * 44;
          const bg2 = g.createRadialGradient(x, y, 0, x, y, r);
          bg2.addColorStop(0, `hsla(${Math.random() * 360}, 70%, 70%, 0.10)`);
          bg2.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = bg2;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        break;
      }
      case 'paper': {
        const grad = g.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#f6eedd');
        grad.addColorStop(0.5, '#f1e5cd');
        grad.addColorStop(1, '#e9dcc0');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        // Fibre texture, baked once — this is also the dithering.
        for (const f of this.fibres) {
          g.strokeStyle = f.shade > 0.5 ? 'rgba(170, 145, 105, 0.28)' : 'rgba(120, 98, 66, 0.22)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(f.x, f.y);
          g.lineTo(f.x + Math.cos(f.a) * f.len, f.y + Math.sin(f.a) * f.len);
          g.stroke();
        }
        for (let i = 0; i < 5; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const r = 40 + Math.random() * 70;
          const stain = g.createRadialGradient(x, y, 0, x, y, r);
          stain.addColorStop(0, 'rgba(190, 165, 120, 0.07)');
          stain.addColorStop(1, 'rgba(190, 165, 120, 0)');
          g.fillStyle = stain;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        g.strokeStyle = 'rgba(160, 135, 95, 0.35)';
        g.lineWidth = 2;
        g.strokeRect(1, 1, w - 2, h - 2);
        break;
      }
      case 'keys': {
        const felt = g.createLinearGradient(0, 0, 0, h);
        felt.addColorStop(0, '#191430');
        felt.addColorStop(1, '#100c22');
        g.fillStyle = felt;
        g.fillRect(0, 0, w, h);
        const top = h * 0.34;
        const rail = g.createLinearGradient(0, 0, 0, top);
        rail.addColorStop(0, '#7a552f');
        rail.addColorStop(0.6, '#5d3f22');
        rail.addColorStop(1, '#3e2a15');
        g.fillStyle = rail;
        g.fillRect(0, 0, w, top);
        g.strokeStyle = 'rgba(30, 18, 8, 0.5)';
        for (let y = 8; y < top; y += 14) {
          g.beginPath();
          g.moveTo(0, y + Math.sin(y * 0.3) * 2);
          g.lineTo(w, y);
          g.stroke();
        }
        const spot = g.createRadialGradient(w / 2, top + 20, 10, w / 2, top + 20, w * 0.65);
        spot.addColorStop(0, 'rgba(255, 225, 160, 0.22)');
        spot.addColorStop(1, 'rgba(255, 225, 160, 0)');
        g.fillStyle = spot;
        g.fillRect(0, 0, w, h);
        break;
      }
      case 'sand': {
        const layers: [number, string][] = [
          [h * 0.42, '#8a6b4a'],
          [h * 0.58, '#a9825c'],
          [h * 0.74, '#c9a06e'],
        ];
        for (const [baseY, col] of layers) {
          g.beginPath();
          g.moveTo(0, h);
          for (let x = 0; x <= w; x += 20) {
            g.lineTo(x, baseY + Math.sin(x * 0.006 + baseY) * 22 + Math.sin(x * 0.017 + 2) * 8);
          }
          g.lineTo(w, h);
          g.closePath();
          const grad = g.createLinearGradient(0, baseY - 30, 0, h);
          grad.addColorStop(0, col);
          grad.addColorStop(1, '#6e5236');
          g.fillStyle = grad;
          g.fill();
          g.strokeStyle = 'rgba(255, 230, 190, 0.35)';
          g.lineWidth = 1.5;
          g.stroke();
        }
        for (let i = 0; i < 1400; i++) {
          g.fillStyle = Math.random() > 0.5 ? 'rgba(255, 235, 200, 0.35)' : 'rgba(90, 64, 38, 0.3)';
          g.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
        }
        break;
      }
      case 'slime': {
        const grad = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.7);
        grad.addColorStop(0, '#22391d');
        grad.addColorStop(0.55, '#162a13');
        grad.addColorStop(1, '#0d1c0b');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) {
          g.fillStyle = 'rgba(200, 255, 210, 0.10)';
          g.beginPath();
          g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 0, Math.PI * 2);
          g.fill();
        }
        break;
      }
    }
    // Vignette, baked into the cache: corners only, zero per-frame cost.
    const vig = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.38)');
    g.fillStyle = vig;
    g.fillRect(0, 0, w, h);
    this.bg = bg;
    this.bgDirty = false;
  }

  private glowSprite(): HTMLCanvasElement {
    return (this.glow ??= makeGlowSprite());
  }

  private bubbleSpriteSet(): HTMLCanvasElement[] {
    return (this.bubbleSprites ??= [0, 110, 200, 300].map((hue) => makeBubbleSprite(hue)));
  }

  private slimeSprite(hue: number): HTMLCanvasElement {
    const bucket = Math.round(((hue % 360) + 360) % 360 / 15) % 24;
    let sprite = this.slimeSprites.get(bucket);
    if (!sprite) {
      sprite = makeSlimeSprite(bucket * 15);
      this.slimeSprites.set(bucket, sprite);
    }
    return sprite;
  }

  // ---- frame -------------------------------------------------------------------

  frame(now: number): void {
    this.ensureBackground();
    const dtMs = this.lastNow ? Math.min(50, Math.max(0, now - this.lastNow)) : 0;
    this.lastNow = now;
    const dt = dtMs / 1000;
    switch (this.scene) {
      case 'rain':
        this.drawRain(now, dt);
        break;
      case 'bubbles':
        this.drawBubbles(now, dt);
        break;
      case 'paper':
        this.drawPaper(now);
        break;
      case 'keys':
        this.drawKeys(now);
        break;
      case 'sand':
        this.drawSand(now, dt);
        break;
      case 'slime':
        this.drawSlime(now, dt);
        break;
    }
  }

  private drawBackground(): void {
    if (this.bg) this.ctx.drawImage(this.bg, 0, 0, this.w, this.h);
  }

  private drawRain(now: number, dt: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    const amb = this.ambient();
    // Glass beads creep down the pane, very slowly.
    for (const b of this.beads) {
      b.y += dt * amb * (3 + b.seed * 7);
      if (b.y > h + 8) {
        b.y = -8;
        b.x = Math.random() * w;
      }
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(180, 215, 255, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(210, 235, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fill();
    }
    // Falling rain, time-based so a 120 Hz screen does not fall twice as fast.
    for (const s of this.streaks) {
      s.y += s.v * dt * amb;
      if (s.y > h + 20) {
        s.y = -16;
        s.x = Math.random() * w;
      }
      const len = 13 + s.v * 0.05;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - 2, s.y + len);
      ctx.strokeStyle = `rgba(180, 215, 255, ${0.18 + s.seed * 0.25})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    // Splash droplets thrown up by the finger.
    this.drops = this.drops.filter((d) => now - d.born < d.life);
    for (const d of this.drops) {
      d.vy += 900 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220, 240, 255, 0.8)';
      ctx.fill();
    }
    // Double-ring ripples from the finger.
    this.ripples = this.ripples.filter((r) => now - r.born < 900);
    for (const r of this.ripples) {
      const age = (now - r.born) / 900;
      const e = easeOutCubic(age);
      const rad = 8 + e * 52 * (0.7 + r.level * 0.5);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, rad * 0.42, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 228, 255, ${0.65 * (1 - age)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad * 0.6, rad * 0.6 * 0.42, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 228, 255, ${0.35 * (1 - age)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  private drawBubbles(now: number, dt: number): void {
    const { ctx } = this;
    this.drawBackground();
    const amb = this.ambient();
    const sprites = this.bubbleSpriteSet();
    // Ambient bubbles drifting up behind the sheet.
    for (const f of this.floaters) {
      f.y -= dt * amb * (6 + f.seed * 8);
      if (f.y < -14) {
        f.y = this.h + 14;
        f.x = Math.random() * this.w;
      }
      ctx.globalAlpha = 0.55;
      ctx.drawImage(sprites[Math.floor(f.phase) % sprites.length], f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    ctx.globalAlpha = 1;
    for (const b of this.bubbles) {
      if (b.poppedAt && now - b.poppedAt < POP_LIFETIME) {
        const age = (now - b.poppedAt) / POP_LIFETIME;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (1 - age * 0.5), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(230, 215, 255, ${0.55 * (1 - age)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (age > 0.7) b.poppedAt = 0; // drift back in
        continue;
      }
      if (b.poppedAt) b.poppedAt = 0;
      const breathe = 1 + 0.02 * Math.sin((now / 1000) * amb * 1.1 + b.phase);
      const r = b.r * breathe;
      ctx.drawImage(sprites[Math.floor(b.phase * 3) % sprites.length], b.x - r, b.y - r, r * 2, r * 2);
    }
    // Pop bursts: a ring and a few shards, gone in half a second.
    this.popBursts = this.popBursts.filter((p) => now - p.born < 500);
    for (const p of this.popBursts) {
      const age = (now - p.born) / 500;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 + easeOutCubic(age) * 0.5), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.7 * (1 - age)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const a = p.seed + (i * Math.PI * 2) / 5;
        const len = p.r * (0.8 + easeOutCubic(age) * 0.9);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(a) * len, p.y + Math.sin(a) * len);
        ctx.strokeStyle = `rgba(230, 215, 255, ${0.5 * (1 - age)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  private drawPaper(now: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    // A soft sheen that follows the drag, so the page feels like paper, not a picture.
    const sheen = ctx.createLinearGradient(this.scrollX * 4 - 120, 0, this.scrollX * 4 + 120, h);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
    if (this.crease && now - this.crease.born < 600) {
      const age = (now - this.crease.born) / 600;
      const e = easeOutCubic(age);
      const { x, y } = this.crease;
      ctx.beginPath();
      ctx.ellipse(x, y, 18 + e * 38, 12 + e * 24, 0.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(150, 120, 80, ${0.22 * (1 - age)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 20 + e * 44, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(160, 135, 95, ${0.55 * (1 - age)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Crease lines radiating from the touch.
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.4;
        const len = (26 + e * 30) * (0.7 + 0.3 * ((i * 37) % 10) / 10);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.strokeStyle = `rgba(150, 120, 80, ${0.4 * (1 - age)})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.globalAlpha = 0.35 * (1 - age);
      ctx.drawImage(this.glowSprite(), x - 26, y - 26, 52, 52);
      ctx.globalAlpha = 1;
    }
  }

  private drawKeys(now: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    const top = h * 0.34;
    const kw = w / 12;
    // Hint pill above the keys.
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const hint = 'tap a key — numbers 1–9, 0, -, = for the rest';
    const hintW = Math.min(w - 32, ctx.measureText(hint).width + 28);
    ctx.beginPath();
    roundRectPath(ctx, w / 2 - hintW / 2, top - 42, hintW, 26, 13);
    ctx.fillStyle = 'rgba(10, 8, 24, 0.45)';
    ctx.fill();
    ctx.fillStyle = 'rgba(235, 228, 255, 0.85)';
    ctx.fillText(hint, w / 2, top - 24);
    for (let i = 0; i < 12; i++) {
      const age = i === this.pressedKey ? now - this.pressedAt : 9999;
      const press = age < 320 ? Math.sin((age / 320) * Math.PI) : 0;
      const depth = 4 * press;
      const x = i * kw + 3;
      const yTop = top + depth;
      const kh = h - top - 24 - depth;
      // Glow first, so the key itself sits on top of it.
      if (press > 0) {
        ctx.globalAlpha = 0.5 * press;
        ctx.drawImage(this.glowSprite(), x + kw / 2 - kw * 0.7, yTop + kh / 2 - kw * 0.7, kw * 1.4, kw * 1.4);
        ctx.globalAlpha = 1;
      }
      const grad = ctx.createLinearGradient(0, yTop, 0, yTop + kh);
      const base = i % 2 === 0 ? '#d9b678' : '#c49e58';
      const light = i % 2 === 0 ? '#ecd09a' : '#dcb97c';
      grad.addColorStop(0, light);
      grad.addColorStop(0.55, base);
      grad.addColorStop(1, '#9c7738');
      ctx.beginPath();
      roundRectPath(ctx, x, yTop, kw - 6, kh, 10);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 22, 12, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Wood grain, clipped to the key.
      ctx.save();
      ctx.beginPath();
      roundRectPath(ctx, x, yTop, kw - 6, kh, 10);
      ctx.clip();
      ctx.strokeStyle = 'rgba(90, 60, 25, 0.35)';
      ctx.lineWidth = 1;
      for (const frac of this.keyGrains[i] ?? []) {
        const gy = yTop + kh * frac;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(x + kw * 0.3, gy + 3, x + kw * 0.6, gy - 3, x + kw, gy + 1);
        ctx.stroke();
      }
      // Top highlight and a brass inlay line.
      ctx.fillStyle = `rgba(255, 240, 200, ${0.35 + 0.3 * press})`;
      ctx.fillRect(x + 2, yTop + 2, kw - 10, 3);
      ctx.strokeStyle = 'rgba(240, 200, 120, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 6, yTop + 14);
      ctx.lineTo(x + kw - 12, yTop + 14);
      ctx.stroke();
      ctx.restore();
      if (press > 0) {
        ctx.fillStyle = `rgba(255, 245, 210, ${0.14 * press})`;
        ctx.beginPath();
        roundRectPath(ctx, x, yTop, kw - 6, kh, 10);
        ctx.fill();
      }
      // Engraved number: dark mark, light offset below it.
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 240, 200, 0.55)';
      ctx.fillText(String(i + 1), x + kw / 2 - 3, yTop + 32);
      ctx.fillStyle = 'rgba(60, 44, 20, 0.75)';
      ctx.fillText(String(i + 1), x + kw / 2 - 3, yTop + 31);
    }
  }

  private drawSand(now: number, dt: number): void {
    const { ctx } = this;
    this.drawBackground();
    const shades = ['#e8cfa0', '#dcbf8e', '#f2ddb4', '#cfae7c'];
    this.grains = this.grains.filter((g) => now - g.born < g.life);
    for (const g of this.grains) {
      const age = (now - g.born) / g.life;
      g.x += g.vx * dt;
      g.y += g.vy * dt + 20 * dt;
      ctx.beginPath();
      ctx.arc(g.x, g.y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = shades[Math.floor(g.shade * shades.length) % shades.length];
      ctx.globalAlpha = 0.9 * (1 - age);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.dimples = this.dimples.filter((d) => now - d.born < 1600);
    for (const d of this.dimples) {
      const age = (now - d.born) / 1600;
      const r = 10 + easeOutCubic(age) * 18;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, r, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(70, 48, 26, ${0.28 * (1 - age)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(d.x, d.y - r * 0.12, r * 0.95, r * 0.45, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.strokeStyle = `rgba(255, 235, 200, ${0.5 * (1 - age)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  private drawSlime(now: number, dt: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    const hue = continuousHue(this.slimeStep);
    const t = (now / 1000) * this.ambient();
    const step = dtMsScale(dt);
    // The pool: a big wobbling mass of translucent goo, rim-lit.
    const cx = w / 2;
    const cy = h / 2;
    const rx = w * 0.38 + Math.sin(t * 0.9) * 10;
    const ry = h * 0.3 + Math.cos(t * 0.7) * 8;
    const pool = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(rx, ry));
    pool.addColorStop(0, `hsla(${hue}, 78%, 56%, 0.38)`);
    pool.addColorStop(1, `hsla(${hue}, 70%, 36%, 0.14)`);
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const wr = wobbleRadius(1, a, t, 0.045);
      const px = cx + Math.cos(a) * rx * wr;
      const py = cy + Math.sin(a) * ry * wr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = pool;
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue}, 90%, 78%, 0.55)`;
    ctx.lineWidth = 3;
    ctx.stroke();
    // A sheen across the pool, offset toward the light.
    ctx.globalAlpha = 0.1;
    ctx.drawImage(this.glowSprite(), cx - rx * 0.9, cy - ry * 0.9, rx * 1.1, ry * 0.9);
    ctx.globalAlpha = 1;
    // Blobs spring back to their homes, jiggled by pokes; drawn as baked sprites.
    for (const b of this.slimeBlobs) {
      b.vx += (b.hx - b.x) * 0.012 * step;
      b.vy += (b.hy - b.y) * 0.012 * step;
      const damp = Math.pow(0.9, step);
      b.vx *= damp;
      b.vy *= damp;
      b.x += b.vx * 14 * step;
      b.y += b.vy * 14 * step;
      const wob = Math.sin(t * 1.4 + b.seed * 2);
      const sx = b.r * (1 + 0.05 * wob);
      const sy = b.r * (1 - 0.04 * wob);
      ctx.globalAlpha = 0.92;
      ctx.drawImage(this.slimeSprite(hue), b.x - sx, b.y - sy, sx * 2, sy * 2);
    }
    ctx.globalAlpha = 1;
    // Bubbles rise inside the goo and fade.
    this.slimeBubbles = this.slimeBubbles.filter((b) => now - b.born < 1600);
    for (const b of this.slimeBubbles) {
      const age = (now - b.born) / 1600;
      const y = b.y - age * 46;
      ctx.beginPath();
      ctx.arc(b.x, y, b.r * (1 + age * 0.3), 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${hue}, 90%, 82%, ${0.8 * (1 - age)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, y - b.r * 0.3, b.r * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${0.6 * (1 - age)})`;
      ctx.fill();
    }
    // The stretch: a tapered strand from where the finger was to where it is.
    if (this.strand && now - this.strand.born < 450) {
      const s = this.strand;
      const age = (now - s.born) / 450;
      const midX = (s.x1 + s.x2) / 2;
      const midY = (s.y1 + s.y2) / 2 + 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.quadraticCurveTo(midX, midY, s.x2, s.y2);
      ctx.strokeStyle = `hsla(${hue}, 88%, 60%, ${0.55 * (1 - age)})`;
      ctx.lineWidth = 12 * (1 - age) + 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.x1 - 1, s.y1 - 2);
      ctx.quadraticCurveTo(midX, midY - 2, s.x2 - 1, s.y2 - 2);
      ctx.strokeStyle = `hsla(${hue}, 95%, 82%, ${0.7 * (1 - age)})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // A soft glow exactly where the finger is, while it is down.
    if (now - this.lastTouchAt < 150) {
      ctx.globalAlpha = 0.3 * (1 - (now - this.lastTouchAt) / 150);
      ctx.drawImage(this.glowSprite(), this.lastX - 44, this.lastY - 44, 88, 88);
      ctx.globalAlpha = 1;
    }
  }
}

/** Scale a per-frame spring constant from a 60 fps assumption to the real frame time. */
function dtMsScale(dtSeconds: number): number {
  return Math.min(3, Math.max(0.2, (dtSeconds * 1000) / 16.7));
}
