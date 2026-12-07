/**
 * The house drawn on a 2D canvas: what everybody gets unless they asked for the GPU (`?gl=1`,
 * `gl/renderer.ts`), and what that falls back to. It draws a `Scene` and decides nothing.
 */
import { F_BEAST, F_CONVERT, F_GHOST, NOISE_SHOW_MS, SIGHT_R } from '../../shared/src/constants';
import type { GameMap } from '../../shared/src/map';
import { MARKER_ALPHA, NIGHT, WALL_MARGIN, drawBody, drawCastShadow, drawExit, drawLantern, drawMarker, drawPill, drawPillGlow, drawPortal, drawTask, drawTraps, floorSharp, housePicture, wallPicture, wallSharp } from './art';
import { paintParts } from './juice';
import { bakeLabel, strokeWord, type Label } from './label';
import { createLamp } from './light';
import { ALERT, FLOAT, NOISE, alertAlpha, alertPop, bakedLine, noiseRingR, noiseRings, type Renderer, type Scene, type SceneBody } from './scene';
import { COS, RAYS, SIN, sightReach } from './sight';

type Ctx = CanvasRenderingContext2D;

export function createRenderer2d(map: GameMap): Renderer {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const lamp = createLamp();
  // the floor of the house never changes: it is drawn once, at the size the screen needs, and again only if that changes
  let floorPic: HTMLCanvasElement | null = null;
  let floorK = 0;
  // nor the walls standing on it: every face and top of the house baked once, and blitted where the strokes went
  let wallPic: HTMLCanvasElement | null = null;
  let wallK = 0;
  /**
   * Name labels, baked once and blitted after: a stroked webfont glyph per label per frame is the
   * most expensive thing an old engine does — a TV software-paints every glyph path every frame —
   * so each word is rasterised once at the camera's current sharpness instead. The key carries the
   * colour and the sharpness quantised, so the cache is as small as the table is, and a camera
   * that zooms re-bakes only when it crosses a bucket.
   */
  const labelCache = new Map<string, Label>();
  /** The frame being drawn: what `aim` and `sightPath` go by. */
  let scene: Scene;

  /** Set a canvas to draw in world units through the camera, `px` pixels to the CSS pixel. */
  function aim(c: Ctx, px: number): void {
    const { view } = scene;
    const k = px * view.scale;
    c.setTransform(k, 0, 0, k, px * (view.cw / 2 + view.sx) - view.x * k, px * (view.ch / 2 + view.sy) - view.y * k);
  }

  /** The outline of everything in sight, as a path on `c`. Light spills a little way into a wall, so its top is lit. */
  function sightPath(c: Ctx): void {
    const { eye, rays } = scene;
    for (let i = 0; i < RAYS; i++) {
      const d = sightReach(rays, i);
      if (i) c.lineTo(eye.x + COS[i] * d, eye.y + SIN[i] * d);
      else c.moveTo(eye.x + COS[i] * d, eye.y + SIN[i] * d);
    }
    c.closePath();
  }

  /** The floor of the house as a picture sharp enough for this screen. */
  /** How long the house's two pictures took to draw, since the heartbeat last asked. */
  let houseMs = 0;

  function floor(): HTMLCanvasElement {
    const want = floorSharp(map, scene.view.want * scene.dpr);
    if (!floorPic || want > floorK || want < floorK * 0.5) {
      const t0 = performance.now();
      floorPic = housePicture(map, want);
      floorK = want;
      houseMs += performance.now() - t0;
    }
    return floorPic;
  }

  /** The walls of the house as a picture sharp enough for this screen, baked like the floor. */
  function walls(): HTMLCanvasElement {
    const want = wallSharp(map, scene.view.want * scene.dpr);
    if (!wallPic || want > wallK || want < wallK * 0.5) {
      const t0 = performance.now();
      wallPic = wallPicture(map, want);
      wallK = want;
      houseMs += performance.now() - t0;
    }
    return wallPic;
  }

  function label(text: string, x: number, y: number, color: string): void {
    const { view, dpr } = scene;
    const k = dpr * view.scale; // device pixels per world unit, right now
    const key = `${text}|${color}|${Math.round(k * 8) / 8}`;
    let spr = labelCache.get(key);
    if (!spr) {
      spr = bakeLabel(text, color, view.scale, k);
      if (labelCache.size > 120) labelCache.delete(labelCache.keys().next().value!);
      labelCache.set(key, spr);
    }
    // blitted at its baked device pixels: the baseline lands on y, the word centred on x.
    // (The size is said outright: the canvas is drawing in world units here, and a picture given no size takes its pixels for those.)
    ctx.drawImage(spr.c, x - spr.c.width / (2 * k), y - (spr.base * spr.kb) / k, spr.c.width / k, spr.c.height / k);
  }

  function body(b: SceneBody): void {
    const { big, now, lit } = scene;
    const beast = (b.flags & F_BEAST) !== 0;
    if (big !== 1) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(big, big);
      ctx.translate(-b.x, -b.y);
    }
    // at a boost or a dash: where they were a moment ago, fading
    if (b.after.length) {
      for (const was of b.after) {
        ctx.globalAlpha = was.alpha;
        drawBody(ctx, was.x, was.y, b.color, was.facing, was.flags, now);
      }
      ctx.globalAlpha = 1;
    }
    drawBody(ctx, b.x, b.y, b.color, b.facing, b.flags, now, b.walk);
    // the lamp we see by: a Cousin carries one, a Beast has her ears
    if (lit && b.self && !(b.flags & (F_BEAST | F_CONVERT))) drawLantern(ctx, b.x, b.y, b.facing, now);
    if (big !== 1) ctx.restore();
    if (!b.self) label(b.name, b.x, b.y - 26 * big - (beast ? 14 * big : 0), '#f4ecd8');
  }

  return {
    kind: '2d',
    canvas,
    alive: () => true,
    info: () => '2d',
    baked() {
      const line = bakedLine(houseMs, 0, 0);
      houseMs = 0;
      return line;
    },
    stale() {
      floorPic = null;
      labelCache.clear();
    },
    draw(sc) {
      scene = sc;
      const { view, dpr, now, lively, trim, lit, eye } = sc;
      const { cw, ch } = view;
      const inView = (x: number, y: number, pad: number): boolean => x > sc.x0 - pad && x < sc.x1 + pad && y > sc.y0 - pad && y < sc.y1 + pad;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = NIGHT;
      ctx.fillRect(0, 0, cw, ch);
      aim(ctx, dpr);
      ctx.drawImage(floor(), 0, 0, map.w, map.h);
      drawTraps(ctx, map, sc.x0, sc.y0, sc.x1, sc.y1, sc.timeMs, now);
      const wp = walls();
      ctx.drawImage(wp, -WALL_MARGIN, -WALL_MARGIN, wp.width / wallK, wp.height / wallK);

      for (const p of sc.portals) drawPortal(ctx, p.x, p.y, now, p.flare, p.pair);
      for (const t of sc.tasks) drawTask(ctx, t.x, t.y, t.progress, now, t.busy);
      for (const e of sc.exits) drawExit(ctx, e.x, e.y, e.open, now);
      map.pills.forEach((p, i) => {
        const there = ((sc.pills >> i) & 1) === 1;
        if (there && lively && trim && inView(p.x, p.y, 40)) drawPillGlow(ctx, p.x, p.y, now, i);
        drawPill(ctx, p.x, p.y, now, there);
      });

      // everybody but us throws a shadow away from our light
      if (lit) for (const b of sc.shown) if (!b.self && !(b.flags & F_GHOST)) drawCastShadow(ctx, eye.x, eye.y, b.x, b.y, (b.flags & F_BEAST) !== 0);
      sc.shown.forEach(body);

      // dust, drops and sparks: only what is in sight, or a Beast round the corner would give herself away
      ctx.save();
      if (lit) {
        ctx.beginPath();
        sightPath(ctx);
        ctx.clip();
      }
      paintParts(ctx, sc.parts);
      ctx.restore();

      // the dark: we see by our own light, as far as our eyes reach and no further; the rest is moonlight
      if (lit) {
        lamp(ctx, { cw, ch, dpr, aim, path: sightPath, x: eye.x, y: eye.y, r: SIGHT_R, look: sc.lamp, glows: sc.glows, motes: lively && trim, warm: trim, small: trim ? 0.25 : 0.125, now });
        aim(ctx, dpr);
        // our own side is always sent, wall or no wall: those out of sight are drawn over the dark, as markers
        for (const b of sc.unseen) {
          ctx.globalAlpha = MARKER_ALPHA;
          drawMarker(ctx, b.x, b.y, b.color, (b.flags & F_BEAST) !== 0);
          label(b.name, b.x, b.y - 13, '#f4ecd8');
          ctx.globalAlpha = 1;
        }
      }

      // a Beast has just come into sight of us, a Cousin: an ! over our head
      if (sc.alert >= 0) {
        const since = sc.alert;
        const pop = alertPop(since);
        ctx.save();
        ctx.translate(eye.x, eye.y - ALERT.up);
        ctx.scale(pop, pop);
        ctx.globalAlpha = alertAlpha(since);
        strokeWord(ctx, ALERT.text, 0, 0, ALERT.px, ALERT.ink, ALERT.color);
        ctx.restore();
      }

      // what a Beast heard: rings that spread and fade
      for (let i = sc.noises.length - 1; i >= 0; i--) {
        const n = sc.noises[i];
        const t = (now - n.at) / NOISE_SHOW_MS;
        ctx.strokeStyle = `rgba(${NOISE.rgb},${NOISE.a * (1 - t)})`;
        ctx.lineWidth = NOISE.w;
        for (let k = 0; k < noiseRings(n.k); k++) {
          const r = noiseRingR(now, k);
          ctx.beginPath();
          ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      for (let i = sc.floats.length - 1; i >= 0; i--) {
        const f = sc.floats[i];
        const t = (now - f.at) / FLOAT.ms;
        ctx.globalAlpha = 1 - t;
        strokeWord(ctx, f.text, f.x, f.y - t * FLOAT.rise, FLOAT.px, FLOAT.ink, f.color ?? FLOAT.color);
        ctx.globalAlpha = 1;
      }
    },
  };
}
