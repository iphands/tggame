/** The little map of the whole table, on a small 2D canvas of its own over the corner of the GPU's picture. */
import { INK, type Scene } from './scene';

type Ctx = CanvasRenderingContext2D;

/** Minimap dot colours, by tier. */
const DOT = ['#ff5d73', '#c98b4a', '#e9c46a', '#6b3f26', '#ff9f1c', '#c0304a', '#c97a2b', '#ffd23f', '#8e44d9'];

/**
 * The whole table, small, with its top left at `(ox, oy)` in CSS pixels and `mw` wide: every piece
 * of food as a dot, the holes, and the part of it the screen is showing.
 */
export function drawMap(ctx: Ctx, sc: Scene, ox: number, oy: number, mw: number, foods: Iterable<{ state: string; tier: number; r: number; x: number; y: number }>): void {
  const { x0, y0, x1, y1 } = sc;
  const k = mw / sc.w;
  const mh = sc.h * k;
  ctx.fillStyle = 'rgba(255,247,234,.88)';
  ctx.fillRect(ox, oy, mw, mh);
  for (const f of foods) {
    if (f.state !== 'on') continue;
    const s = Math.max(1.5, f.r * k);
    ctx.fillStyle = DOT[f.tier];
    ctx.fillRect(ox + f.x * k - s, oy + f.y * k - s, s * 2, s * 2);
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(31,36,64,.5)';
  ctx.strokeRect(ox + Math.max(0, x0) * k, oy + Math.max(0, y0) * k, (Math.min(sc.w, x1) - Math.max(0, x0)) * k, (Math.min(sc.h, y1) - Math.max(0, y0)) * k);
  for (const o of sc.holes) {
    ctx.beginPath();
    ctx.arc(ox + o.x * k, oy + o.y * k, Math.max(3, o.r * k), 0, Math.PI * 2);
    ctx.fillStyle = o.color;
    ctx.fill();
    ctx.lineWidth = o.self ? 2.5 : 1.2;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.strokeRect(ox, oy, mw, mh);
}
