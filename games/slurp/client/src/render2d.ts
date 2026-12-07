/** The table on a 2D canvas: the usual drawing where there is no GPU to draw it, and the fallback. */
import { FLAG_GRAVITY, FLAG_SLOW, FLAG_TURBO } from '../../shared/src/constants';
import { GRASS, drawBlanket, drawFood, drawHole, foodStale } from './art';
import {
  ARROW,
  ARROW_IN,
  ARROW_INK,
  FLOAT,
  FLOAT_MS,
  GRAVITY,
  INK,
  NAME,
  NAME_UP,
  SLOW,
  SPARK_MS,
  TURBO,
  WARN,
  floatAlpha,
  floatX,
  floatY,
  foodPose,
  gravityIn,
  gravityOffset,
  gravityR,
  mapWanted,
  mapWidth,
  slowR,
  sparkFly,
  sparkR,
  turboOffset,
  warnOffset,
  type FoodPose,
  type Renderer,
  type Scene,
  type SceneHole,
} from './scene';

type Ctx = CanvasRenderingContext2D;

/** Minimap dot colours, by tier. */
const DOT = ['#ff5d73', '#c98b4a', '#e9c46a', '#c0304a', '#2f9e44', '#c97a2b', '#ffd23f', '#8e44d9'];

/**
 * The whole table, small, with its top left at `(ox, oy)` in CSS pixels and `mw` wide: every piece
 * of food as a dot, the holes, and the part of it the screen is showing. Its own function because
 * the GPU's drawing keeps it too, on a little canvas of its own over the corner.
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

/** `allFoods` gives every piece on the table, on the screen or not: the little map shows them all. */
export function createRenderer2d(allFoods: () => Iterable<{ state: string; tier: number; r: number; x: number; y: number }>): Renderer {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const pose: FoodPose = { x: 0, y: 0, size: 1, turn: 0, alpha: 1, warn: false };

  /** Rings round a hole for whatever is acting on it. */
  function drawEffects(o: SceneHole, now: number): void {
    ctx.lineCap = 'round';
    if (o.flags & FLAG_GRAVITY) {
      // how far the pull reaches, slowly turning inwards
      ctx.lineWidth = GRAVITY.w;
      ctx.strokeStyle = GRAVITY.color;
      for (let i = 0; i < GRAVITY.rings; i++) {
        const k = gravityIn(now, i);
        ctx.globalAlpha = k;
        ctx.setLineDash([GRAVITY.dash, GRAVITY.gap]);
        ctx.lineDashOffset = gravityOffset(now);
        ctx.beginPath();
        ctx.arc(o.x, o.y, gravityR(o.r, k), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
    }
    if (o.flags & FLAG_TURBO) {
      ctx.lineWidth = TURBO.w;
      ctx.strokeStyle = TURBO.color;
      ctx.setLineDash([TURBO.dash, TURBO.gap]);
      ctx.lineDashOffset = turboOffset(now);
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r + TURBO.out, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (o.flags & FLAG_SLOW) {
      ctx.lineWidth = SLOW.w;
      ctx.strokeStyle = SLOW.color;
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += SLOW.step) {
        const rr = slowR(o.r, a, now);
        ctx.lineTo(o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr);
      }
      ctx.stroke();
    }
  }

  return {
    kind: '2d',
    canvas,
    alive: () => true,
    info: () => '2d',
    stale: foodStale,
    draw(sc) {
      const { now, view, dpr, x0, y0, x1, y1, holes, me } = sc;
      const { cw, ch, scale } = view;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = GRASS;
      ctx.fillRect(0, 0, cw, ch);
      if (!sc.w) return;
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(scale, scale);
      ctx.translate(-view.x, -view.y);
      drawBlanket(ctx, sc.w, sc.h, x0, y0, x1, y1);

      for (const o of holes) {
        drawHole(ctx, o.x, o.y, o.r, o.color, o.pulse);
        if (o.flags) drawEffects(o, now);
      }

      // food, small under big
      for (const list of sc.byTier) {
        for (const f of list) {
          const p = foodPose(f, now, holes, me, pose);
          if (p.alpha !== 1) ctx.globalAlpha = p.alpha;
          drawFood(ctx, f.tier, p.x, p.y, p.size, p.turn);
          if (p.alpha !== 1) ctx.globalAlpha = 1;
          if (p.warn) {
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r + WARN.out, 0, Math.PI * 2);
            ctx.lineWidth = WARN.w;
            ctx.setLineDash([WARN.dash, WARN.gap]);
            ctx.lineDashOffset = warnOffset(now);
            ctx.strokeStyle = WARN.color;
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      for (const s of sc.sparks) {
        const t = (now - s.at) / SPARK_MS;
        ctx.globalAlpha = 1 - t;
        ctx.beginPath();
        ctx.arc(s.x + s.vx * sparkFly(t), s.y + s.vy * sparkFly(t), sparkR(t), 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // everything below is drawn in screen pixels
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.font = NAME.font;
      for (const o of holes) {
        if (o.self) continue;
        const px = sx(o.x);
        const py = sy(o.y);
        const off = px < 0 || py < 0 || px > cw || py > ch;
        if (off) {
          // a teammate out of sight: point the way from the edge of the screen
          const a = Math.atan2(py - ch / 2, px - cw / 2);
          const ex = Math.min(cw - ARROW_IN, Math.max(ARROW_IN, px));
          const ey = Math.min(ch - ARROW_IN, Math.max(ARROW_IN, py));
          ctx.save();
          ctx.translate(ex, ey);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(ARROW[0], ARROW[1]);
          ctx.lineTo(ARROW[2], ARROW[3]);
          ctx.lineTo(ARROW[4], ARROW[5]);
          ctx.closePath();
          ctx.fillStyle = o.color;
          ctx.fill();
          ctx.lineWidth = ARROW_INK;
          ctx.strokeStyle = INK;
          ctx.stroke();
          ctx.restore();
          continue;
        }
        const ty = py - o.r * scale - NAME_UP;
        ctx.lineWidth = NAME.inkWidth!;
        ctx.strokeStyle = NAME.ink!;
        ctx.strokeText(o.name, px, ty);
        ctx.fillStyle = NAME.color;
        ctx.fillText(o.name, px, ty);
      }
      ctx.font = FLOAT.font;
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT_MS;
        const px = floatX(sx(f.x), cw);
        const py = floatY(sy(f.y), ch, t);
        ctx.globalAlpha = floatAlpha(t);
        ctx.lineWidth = FLOAT.inkWidth!;
        ctx.strokeStyle = FLOAT.ink!;
        ctx.strokeText(f.text, px, py);
        ctx.fillStyle = FLOAT.color;
        ctx.fillText(f.text, px, py);
      }
      ctx.globalAlpha = 1;
      // the whole table in the top right corner, once it no longer fits on the screen
      if (mapWanted(sc)) {
        const mw = mapWidth(cw);
        drawMap(ctx, sc, cw - mw - 8, 8, mw, allFoods());
      }
    },
  };
}
