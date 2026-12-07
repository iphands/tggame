/** The little map of the whole floor, on a small 2D canvas of its own over the corner of the GPU's picture. */
import { floorX, floorY, mapScale, type Scene } from './scene';

type Ctx = CanvasRenderingContext2D;

/**
 * The whole floor, small, with its top left at `(mx, my)` in CSS pixels.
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
