/** The floor on a 2D canvas: the usual drawing where there is no GPU to draw it, and the fallback. */
import { VOID, drawAhead, drawBike, drawFloor, drawLine } from './art';
import { LABEL, SKID_TRACK, floorX, floorY, labelUp, mapScale, skidColor, skidR, skidW, sparkSize, type Renderer, type Scene } from './scene';

type Ctx = CanvasRenderingContext2D;

/**
 * The whole floor, small, with its top left at `(mx, my)` in CSS pixels. Its own function because
 * the GPU's drawing keeps it too, on a little canvas of its own over the corner.
 */
export function drawMap(ctx: Ctx, sc: Scene, mx: number, my: number): void {
  const { view } = sc;
  const fw = view.turned ? sc.h : sc.w;
  const fh = view.turned ? sc.w : sc.h;
  const m = mapScale(fw, fh, view.cw);
  const mw = fw * m;
  const mh = fh * m;
  const px = (wx: number, wy: number): number => mx + floorX(sc, wx, wy) * m;
  const py = (wx: number, wy: number): number => my + floorY(sc, wx, wy) * m;
  ctx.fillStyle = 'rgba(7, 4, 26, 0.8)';
  ctx.fillRect(mx, my, mw, mh);
  ctx.fillStyle = 'rgba(124, 108, 255, 0.45)';
  for (const [bx, by, bw, bh] of sc.blocks) {
    const x0 = px(bx, by + (view.turned ? bh : 0));
    ctx.fillRect(x0, py(bx, by), (view.turned ? bh : bw) * m, (view.turned ? bw : bh) * m);
  }
  ctx.lineJoin = 'round';
  for (const l of sc.map ?? []) {
    const pts = l.pts;
    ctx.beginPath();
    ctx.moveTo(px(pts[0], pts[1]), py(pts[0], pts[1]));
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(px(pts[i], pts[i + 1]), py(pts[i], pts[i + 1]));
    ctx.strokeStyle = l.color;
    ctx.globalAlpha = l.dead ? 0.4 : 1;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (l.head) {
      ctx.fillStyle = l.headColor;
      ctx.fillRect(px(pts[pts.length - 2], pts[pts.length - 1]) - 2, py(pts[pts.length - 2], pts[pts.length - 1]) - 2, 4, 4);
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = sc.ring > 0 ? '#ff3d6e' : '#7c6cff';
  ctx.strokeRect(mx + sc.ring * m, my + sc.ring * m, mw - sc.ring * 2 * m, mh - sc.ring * 2 * m);
  // what the screen is showing
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mx + (view.x - view.cw / view.k / 2) * m, my + (view.y - view.ch / view.k / 2) * m, (view.cw / view.k) * m, (view.ch / view.k) * m);
}

/** How big the little map is, in CSS pixels. */
export function mapSize(sc: Scene): { mw: number; mh: number } {
  const fw = sc.view.turned ? sc.h : sc.w;
  const fh = sc.view.turned ? sc.w : sc.h;
  const m = mapScale(fw, fh, sc.view.cw);
  return { mw: fw * m, mh: fh * m };
}

export function createRenderer2d(): Renderer {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  return {
    kind: '2d',
    canvas,
    alive: () => true,
    info: () => '2d',
    draw(sc) {
      const { now, view, dpr, ox, oy } = sc;
      const { cw, ch, k } = view;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = VOID;
      ctx.fillRect(0, 0, cw, ch);
      if (!sc.started) return;

      if (view.turned) {
        ctx.setTransform(0, dpr * k, -dpr * k, 0, dpr * (ox + sc.h * k), dpr * oy);
        drawFloor(ctx, sc.w, sc.h, sc.blocks, sc.ring, k, -oy / k, sc.h - (cw - ox) / k, (ch - oy) / k, sc.h + ox / k);
      } else {
        ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
        drawFloor(ctx, sc.w, sc.h, sc.blocks, sc.ring, k, -ox / k, -oy / k, (cw - ox) / k, (ch - oy) / k);
      }

      // the lines of whoever is out, then the lines being ridden, with the way ahead of the others
      for (const l of sc.dead) drawLine(ctx, l.pts, l.hx, l.hy, l.color, k, l.alpha);
      for (const b of sc.bikes) {
        if (b.ahead) drawAhead(ctx, b.x, b.y, b.ahead, b.tipX, b.tipY, b.color, k);
        drawLine(ctx, b.line.pts, b.line.hx, b.line.hy, b.line.color, k, b.line.alpha, b.line.more);
      }
      for (const b of sc.bikes) drawBike(ctx, b.x, b.y, b.dir, b.color, k, { boost: b.boost, bust: b.bust, slip: b.slip, mine: b.mine, t: now });

      // what is left of our skid, round the bike, while it stands at something
      if (sc.skid) {
        const r = skidR(k);
        ctx.lineWidth = skidW(k);
        ctx.strokeStyle = SKID_TRACK;
        ctx.beginPath();
        ctx.arc(sc.skid.x, sc.skid.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = skidColor(sc.skid.left);
        ctx.beginPath();
        ctx.arc(sc.skid.x, sc.skid.y, r, -Math.PI / 2, -Math.PI / 2 + sc.skid.left * Math.PI * 2);
        ctx.stroke();
      }

      for (const s of sc.sparks) {
        const age = (now - s.at) / s.life;
        const size = sparkSize(k, age);
        ctx.globalAlpha = 1 - age;
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;

      // names over the bikes, and everything else that is measured in pixels
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = LABEL.font;
      ctx.textAlign = 'center';
      for (const b of sc.bikes) {
        if (!b.label) continue;
        ctx.fillStyle = b.labelColor;
        ctx.globalAlpha = b.labelAlpha;
        ctx.fillText(b.label, ox + floorX(sc, b.x, b.y) * k, oy + floorY(sc, b.x, b.y) * k - labelUp(k));
      }
      ctx.globalAlpha = 1;
      if (sc.map) drawMap(ctx, sc, cw - mapSize(sc).mw - 8, 8);
      if (sc.flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${sc.flash})`;
        ctx.fillRect(0, 0, cw, ch);
      }
    },
  };
}
