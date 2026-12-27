/**
 * The pictures under the finger. Canvas, drawn on a requestAnimationFrame loop the main
 * screen owns; the surface only knows scenes, particles and where the touch last was.
 * No DOM state leaks in here — `main.ts` decides what a touch sounds like, this decides
 * what it looks like.
 */
import { SCALE, type SceneId } from '../../shared/src/scenes';

type Ripple = { x: number; y: number; born: number; r0: number };
type Grain = { x: number; y: number; vx: number; vy: number; born: number; life: number };
type Bubble = { x: number; y: number; r: number; poppedAt: number };
type Fibre = { x: number; y: number; a: number; len: number };

const POP_LIFETIME = 1200; // ms before a popped bubble drifts back in

export class Surface {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  scene: SceneId = 'rain';
  private w = 0;
  private h = 0;
  private ripples: Ripple[] = [];
  private streaks: { x: number; y: number; v: number }[] = [];
  private bubbles: Bubble[] = [];
  private grains: Grain[] = [];
  private fibres: Fibre[] = [];
  private scrollX = 0;
  private scrollY = 0;
  private crinkle: { x: number; y: number; born: number } | null = null;
  private pressedKey = -1;
  private pressedAt = 0;
  private lastX = 0;
  private lastY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    this.setScene('rain');
  }

  resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.makeBubbles();
    this.makeFibres();
    this.makeStreaks();
  }

  setScene(scene: SceneId): void {
    this.scene = scene;
    this.ripples = [];
    this.grains = [];
    this.crinkle = null;
    this.pressedKey = -1;
    this.scrollX = 0;
    this.scrollY = 0;
    this.makeBubbles();
    this.makeFibres();
  }

  /** A finger landed or moved to (x, y) in CSS pixels. Returns true when a bubble popped. */
  touch(x: number, y: number): boolean {
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.lastX = x;
    this.lastY = y;
    switch (this.scene) {
      case 'rain':
        this.ripples.push({ x, y, born: performance.now(), r0: 6 });
        if (this.ripples.length > 60) this.ripples.shift();
        break;
      case 'bubbles': {
        const b = this.bubbles.find(
          (b) => b.poppedAt === 0 && Math.hypot(b.x - x, b.y - y) < b.r + 6,
        );
        if (b) {
          b.poppedAt = performance.now();
          return true;
        }
        break;
      }
      case 'paper':
        this.scrollX = Math.max(-40, Math.min(40, this.scrollX + dx * 0.3));
        this.scrollY = Math.max(-40, Math.min(40, this.scrollY + dy * 0.3));
        this.crinkle = { x, y, born: performance.now() };
        break;
      case 'sand':
        for (let i = 0; i < 6; i++) {
          this.grains.push({
            x: x + (Math.random() - 0.5) * 14,
            y: y + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 0.12,
            vy: (Math.random() - 0.5) * 0.12,
            born: performance.now(),
            life: 1400 + Math.random() * 1200,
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

  private makeStreaks(): void {
    this.streaks = Array.from({ length: 40 }, () => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      v: 60 + Math.random() * 90,
    }));
  }

  private makeBubbles(): void {
    const cols = Math.max(4, Math.floor(this.w / 92));
    const rows = Math.max(4, Math.floor(this.h / 110));
    this.bubbles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.bubbles.push({
          x: ((c + 0.5) * this.w) / cols + (Math.random() - 0.5) * 14,
          y: ((r + 0.5) * this.h) / rows + (Math.random() - 0.5) * 14,
          r: 26 + Math.random() * 10,
          poppedAt: 0,
        });
      }
    }
  }

  private makeFibres(): void {
    this.fibres = Array.from({ length: 130 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      a: Math.random() * Math.PI,
      len: 8 + Math.random() * 22,
    }));
  }

  frame(now: number): void {
    switch (this.scene) {
      case 'rain':
        this.drawRain(now);
        break;
      case 'bubbles':
        this.drawBubbles(now);
        break;
      case 'paper':
        this.drawPaper(now);
        break;
      case 'keys':
        this.drawKeys(now);
        break;
      case 'sand':
        this.drawSand(now);
        break;
    }
  }

  private drawRain(now: number): void {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#1d2a3d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(160, 200, 255, 0.08)';
    ctx.fillRect(0, 0, w, h * 0.45);
    // Slow ambient rain, always falling gently, touch or no touch.
    ctx.strokeStyle = 'rgba(180, 215, 255, 0.35)';
    ctx.lineWidth = 1;
    for (const s of this.streaks) {
      s.y = (s.y + (s.v * 16) / 1000) % (h + 20);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - 2, s.y + 12);
      ctx.stroke();
    }
    // Ripples from the finger.
    this.ripples = this.ripples.filter((r) => now - r.born < 900);
    for (const r of this.ripples) {
      const age = (now - r.born) / 900;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r0 + age * 46, (r.r0 + age * 46) * 0.42, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 228, 255, ${0.7 * (1 - age)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  private drawBubbles(now: number): void {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#2b2340';
    ctx.fillRect(0, 0, w, h);
    for (const b of this.bubbles) {
      if (b.poppedAt && now - b.poppedAt < POP_LIFETIME) {
        // The shrinking ring of a fresh pop, fading back into a bubble.
        const age = (now - b.poppedAt) / POP_LIFETIME;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (1 - age * 0.6), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(220, 200, 255, ${0.5 * (1 - age)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (age > 0.7) b.poppedAt = 0; // drift back in
        continue;
      }
      if (b.poppedAt) b.poppedAt = 0;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(190, 180, 240, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(230, 222, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.fill();
    }
  }

  private drawPaper(now: number): void {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#4a3f55';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(this.scrollX, this.scrollY);
    ctx.fillStyle = '#f3ead8';
    ctx.fillRect(-48, -48, w + 96, h + 96);
    ctx.strokeStyle = 'rgba(160, 140, 110, 0.35)';
    ctx.lineWidth = 1;
    for (const f of this.fibres) {
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x + Math.cos(f.a) * f.len, f.y + Math.sin(f.a) * f.len);
      ctx.stroke();
    }
    if (this.crinkle && now - this.crinkle.born < 500) {
      const age = (now - this.crinkle.born) / 500;
      ctx.beginPath();
      ctx.arc(this.crinkle.x - this.scrollX, this.crinkle.y - this.scrollY, 26 + age * 30, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(190, 165, 120, ${0.5 * (1 - age)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawKeys(now: number): void {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#232038';
    ctx.fillRect(0, 0, w, h);
    const top = h * 0.34;
    const kw = w / SCALE.length;
    for (let i = 0; i < SCALE.length; i++) {
      const pressed = i === this.pressedKey && now - this.pressedAt < 320;
      ctx.fillStyle = pressed ? '#e8c98a' : i % 2 === 0 ? '#c9a86a' : '#b8945a';
      ctx.strokeStyle = 'rgba(30, 22, 12, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(i * kw + 3, top + (pressed ? 4 : 0), kw - 6, h - top - 24, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(60, 44, 20, 0.55)';
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), i * kw + kw / 2, top + 24 + (pressed ? 4 : 0));
    }
    ctx.fillStyle = 'rgba(230, 220, 255, 0.7)';
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('tap a key — numbers 1–9, 0, -, = for the rest', w / 2, top - 18);
  }

  private drawSand(now: number): void {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#5a4632';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(210, 180, 130, 0.25)';
    for (let y = 0; y < h; y += 26) {
      for (let x = 0; x < w; x += 26) {
        if (((x + y) / 26) % 2 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }
    this.grains = this.grains.filter((g) => now - g.born < g.life);
    for (const g of this.grains) {
      const age = (now - g.born) / g.life;
      ctx.beginPath();
      ctx.arc(g.x + g.vx * (now - g.born) / 10, g.y + g.vy * (now - g.born) / 10, 2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(235, 210, 160, ${0.85 * (1 - age)})`;
      ctx.fill();
    }
  }
}
