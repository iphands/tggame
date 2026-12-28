import { fitDpr } from '@tggame/base/client/canvas';
import { clamp } from '@tggame/base/shared/num';
import { hslToHex } from '../../shared/src/salon';

const SIZE = 220;
const CENTRE = SIZE / 2;
const RADIUS = 100;

/** A hue wheel with a white centre for softer, pastel colours. */
export class ColourWheel {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly observer: ResizeObserver | null = null;
  private readonly abort = new AbortController();
  private activePointer: number | null = null;
  private hue = 330;
  private saturation = 0.65;
  private value = '#f49ac1';

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onChange: (colour: string) => void) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Hair Hut needs a colour-wheel canvas');
    this.ctx = context;
    canvas.addEventListener('pointerdown', (event) => {
      if (this.activePointer !== null) return;
      this.activePointer = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      this.update(event);
    }, { signal: this.abort.signal });
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.activePointer) this.update(event);
    }, { signal: this.abort.signal });
    const finish = (event: PointerEvent): void => {
      if (event.pointerId !== this.activePointer) return;
      this.activePointer = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    };
    canvas.addEventListener('pointerup', finish, { signal: this.abort.signal });
    canvas.addEventListener('pointercancel', finish, { signal: this.abort.signal });
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
    }
    this.resize();
  }

  get colour(): string {
    return this.value;
  }

  refresh(): void {
    this.resize();
  }

  destroy(): void {
    this.abort.abort();
    this.observer?.disconnect();
  }

  private update(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * SIZE - CENTRE;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * SIZE - CENTRE;
    const distance = Math.hypot(x, y);
    if (distance > 4) this.hue = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    this.saturation = clamp(distance / RADIUS, 0, 1);
    this.value = hslToHex(this.hue, this.saturation * 100, 100 - this.saturation * 50);
    this.onChange(this.value);
    this.paint();
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width || SIZE);
    const height = Math.max(1, rect.height || SIZE);
    const dpr = fitDpr(width, height);
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.paint();
  }

  private paint(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.canvas.width / SIZE, 0, 0, this.canvas.height / SIZE, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    for (let index = 0; index < 72; index++) {
      const start = (index / 72) * Math.PI * 2;
      const end = ((index + 1) / 72) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(CENTRE, CENTRE);
      ctx.arc(CENTRE, CENTRE, RADIUS, start, end);
      ctx.closePath();
      ctx.fillStyle = `hsl(${index * 5} 100% 55%)`;
      ctx.fill();
    }
    const soften = ctx.createRadialGradient(CENTRE, CENTRE, 0, CENTRE, CENTRE, RADIUS);
    soften.addColorStop(0, 'rgba(255,255,255,1)');
    soften.addColorStop(0.55, 'rgba(255,255,255,.55)');
    soften.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = soften;
    ctx.beginPath();
    ctx.arc(CENTRE, CENTRE, RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(CENTRE, CENTRE, RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    const angle = this.hue * Math.PI / 180;
    const distance = this.saturation * RADIUS;
    const x = CENTRE + Math.cos(angle) * distance;
    const y = CENTRE + Math.sin(angle) * distance;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = this.value;
    ctx.fill();
    ctx.strokeStyle = '#674b63';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}
