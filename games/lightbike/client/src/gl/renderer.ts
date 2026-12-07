/**
 * The floor drawn by the GPU. The lobby's switch or `?gl=1` asks for it; the 2D drawing
 * (`render2d.ts`) is what everybody else gets, and what this falls back to.
 *
 * Why: an old engine (a TV's browser) software-paints a 2D canvas and hands the result to the
 * screen every frame. Here the ground (floor, grid, blocks) is one picture drawn once, and the
 * lines, bikes and sparks are a few hundred quads in one draw call.
 *
 * Nothing is drawn differently, only elsewhere: every number is `art.ts`'s or `scene.ts`'s. A
 * line of light is three strokes, two of them see-through, so it is cut into pieces that never
 * overlap (`lines.ts`) where a canvas strokes the whole path as one shape.
 *
 * Everything is put on the screen in CSS pixels, worked out here from the floor's cells: on a tall
 * screen the floor lies turned a quarter, and a batch's own view cannot turn. The canvas, the
 * atlas and the plain shapes are base's `gl/stage.ts`. The little map is not here:
 * `screens/play.ts` keeps it on a small canvas of its own.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { Mat2d } from '@tggame/base/client/gl/mat';
import { theStage } from '@tggame/base/client/gl/stage';
import { textureFrom } from '@tggame/base/client/gl/texture';
import { bakeText } from '@tggame/base/client/label';
import type { Rect } from '../../../shared/src/arenas';
import {
  BIKE,
  GROUND_MARGIN,
  RIM_FILL,
  VOID,
  aheadShown,
  aheadStrokes,
  bikeBody,
  bikeSize,
  bustAlpha,
  bustOffset,
  flameLength,
  groundPicture,
  lineStrokes,
  mineAlpha,
  mineR,
  rimColor,
  rimWidth,
  slipSlide,
} from '../art';
import { LABEL, SKID_TRACK, floorX, floorY, labelUp, skidColor, skidR, skidW, sparkSize, type Renderer, type Scene, type SceneBike, type SceneLine } from '../scene';
import { meshLine, type LineOut } from './lines';

/** Room for a bike's body in its picture, in the bike's own units. */
const BODY_BOX = { x0: -0.9, y0: -0.6, x1: 1, y1: 0.6 };

/** The ground last drawn, as one picture: its floor, how fine, and its texture. Kept from round to round with the page's stage. */
let ground: { w: number; h: number; blocks: readonly Rect[]; k: number; sharp: number; tex: WebGLTexture } | null = null;
let watched = false;

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(anyGpu = false): boolean {
  const st = theStage(anyGpu);
  return !!st && !st.lost();
}

/** The renderer, or null where WebGL is not to be had: draw in 2D then. `anyGpu` takes a context even from a browser that draws WebGL in software. */
export function createGlRenderer(anyGpu = false): Renderer | null {
  const got = theStage(anyGpu);
  if (!got || got.lost()) return null;
  const st = got;
  const { gl, canvas } = st;
  if (!watched) {
    watched = true;
    // a context that comes back has none of our textures
    st.onRefill(() => {
      ground = null;
    });
  }
  let calls = 0;
  let sc: Scene;
  const voidRgb = colorOf(VOID);
  const m = new Mat2d();
  const q = [0, 0, 0, 0, 0, 0, 0, 0];
  const path: number[] = [];
  const keys = new Map<string, string>();
  const keyOf = (head: string, a: string, b = ''): string => {
    const id = `${head}|${a}|${b}`;
    let key = keys.get(id);
    if (key === undefined) keys.set(id, (key = id));
    return key;
  };

  /** Where a spot on the floor (in cells) is on the screen, in CSS pixels. */
  const X = (wx: number, wy: number): number => sc.ox + floorX(sc, wx, wy) * sc.view.k;
  const Y = (wx: number, wy: number): number => sc.oy + floorY(sc, wx, wy) * sc.view.k;
  /** How far the floor lies turned on the screen. */
  const turn = (): number => (sc.view.turned ? Math.PI / 2 : 0);

  /** A box on the floor, corner to corner in cells, as a flat shape. */
  function box(x0: number, y0: number, x1: number, y1: number, color: string, alpha = 1): void {
    q[0] = X(x0, y0);
    q[1] = Y(x0, y0);
    q[2] = X(x1, y0);
    q[3] = Y(x1, y0);
    q[4] = X(x1, y1);
    q[5] = Y(x1, y1);
    q[6] = X(x0, y1);
    q[7] = Y(x0, y1);
    st.flat(q, color, alpha);
  }

  /** The ground as one picture: as fine as the screen shows it, or as the longest texture allows. */
  function groundTex(): WebGLTexture {
    const { w, h, blocks, dpr } = sc;
    const k = sc.view.k;
    const sharp = Math.min(dpr, st.longest / ((Math.max(w, h) + GROUND_MARGIN * 2) * k));
    const had = ground;
    if (had && had.w === w && had.h === h && had.blocks === blocks && had.k === k && had.sharp === sharp) return had.tex;
    if (had) gl.deleteTexture(had.tex);
    const pic = groundPicture(w, h, blocks, k, sharp);
    const tex = textureFrom(gl, pic);
    pic.width = pic.height = 0;
    ground = { w, h, blocks, k, sharp, tex };
    return tex;
  }

  // the pieces of a line come here, in the colour and strength of the stroke being laid
  let ink = '#fff';
  let inkAlpha = 1;
  const out: LineOut = {
    run(x0, y0, x1, y1, w) {
      st.line(null, x0, y0, x1, y1, w, ink, inkAlpha);
    },
    box(x0, y0, x1, y1) {
      q[0] = x0;
      q[1] = y0;
      q[2] = x1;
      q[3] = y0;
      q[4] = x1;
      q[5] = y1;
      q[6] = x0;
      q[7] = y1;
      st.flat(q, ink, inkAlpha);
    },
    pie(x, y, r, a0, a1) {
      st.circle(x, y, r, ink, inkAlpha, null, r, a0, a1);
    },
  };

  /** The points of a line as they lie on the screen: its corners at the middles of their cells, then where it ends. */
  function trace(l: SceneLine): void {
    path.length = 0;
    for (let i = 0; i < l.pts.length; i += 2) path.push(X(l.pts[i] + 0.5, l.pts[i + 1] + 0.5), Y(l.pts[i] + 0.5, l.pts[i + 1] + 0.5));
    for (let i = 0; i < l.more.length; i += 2) path.push(X(l.more[i] + 0.5, l.more[i + 1] + 0.5), Y(l.more[i] + 0.5, l.more[i + 1] + 0.5));
    path.push(X(l.hx, l.hy), Y(l.hx, l.hy));
  }

  function line(l: SceneLine): void {
    const k = sc.view.k;
    trace(l);
    for (const stroke of lineStrokes(k)) {
      ink = stroke.color ?? l.color;
      inkAlpha = l.alpha * stroke.alpha;
      meshLine(path, stroke.w * k, true, out);
    }
  }

  /** The way ahead of a rival: from the bike through the corners to come, to where it is headed. */
  function ahead(b: SceneBike): void {
    if (!b.ahead || !aheadShown(b.x, b.y, b.ahead, b.tipX, b.tipY)) return;
    const k = sc.view.k;
    path.length = 0;
    path.push(X(b.x, b.y), Y(b.x, b.y));
    for (let i = 0; i < b.ahead.length; i += 2) path.push(X(b.ahead[i] + 0.5, b.ahead[i + 1] + 0.5), Y(b.ahead[i] + 0.5, b.ahead[i + 1] + 0.5));
    path.push(X(b.tipX, b.tipY), Y(b.tipX, b.tipY));
    ink = b.color;
    for (const stroke of aheadStrokes(k)) {
      inkAlpha = stroke.alpha;
      meshLine(path, stroke.w * k, false, out);
    }
  }

  const body = (color: string) => st.had(keyOf('body', color)) ?? st.sprite(keyOf('body', color), BODY_BOX, (g) => bikeBody(g, color));
  // (words are in CSS pixels, baked as sharp as the screen)
  const label = (text: string, color: string) => st.had(keyOf('label', color, text)) ?? st.word(keyOf('label', color, text), () => bakeText(text, { ...LABEL, color }, sc.dpr));

  function bike(b: SceneBike): void {
    const k = sc.view.k;
    const s = bikeSize(k);
    const t = sc.now;
    const x = X(b.x, b.y);
    const y = Y(b.x, b.y);
    const rot = (b.dir * Math.PI) / 2 + turn();
    // (from here on, in the bike's own units)
    m.identity().translate(x, y).rotate(rot).scale(s * k, s * k);
    // the headlight: a wedge of white, fading out ahead
    const dot = st.white();
    if (dot) {
      const { beam } = BIKE;
      const a = beam.alpha * (1 - beam.x0 / beam.x1);
      const u = dot[0];
      const v = dot[1];
      const batch = st.batch;
      batch.corner(m.x(beam.x0, 0), m.y(beam.x0, 0), u, v, a, a, a, a);
      batch.corner(m.x(beam.x1, -beam.half), m.y(beam.x1, -beam.half), u, v, 0, 0, 0, 0);
      batch.corner(m.x(beam.x1, beam.half), m.y(beam.x1, beam.half), u, v, 0, 0, 0, 0);
      batch.corner(m.x(beam.x1, beam.half), m.y(beam.x1, beam.half), u, v, 0, 0, 0, 0);
    }
    if (b.boost) {
      q[0] = -0.7;
      q[1] = -0.3;
      q[2] = -0.7 - flameLength(t);
      q[3] = 0;
      q[4] = -0.7;
      q[5] = 0.3;
      st.poly(m, q.slice(0, 6), '#fff');
    }
    if (b.slip) {
      const { slip } = BIKE;
      const o = slipSlide(t);
      st.line(m, slip.from - o, -slip.side, slip.to - o, -slip.side, slip.w, slip.color, 1);
      st.line(m, slip.from - o, slip.side, slip.to - o, slip.side, slip.w, slip.color, 1);
    }
    st.putThrough(m, body(b.color), 0, 0, b.bust ? bustAlpha(t) : 1);
    const unit = s * k;
    if (b.bust) {
      const { bust } = BIKE;
      const r = bust.r * unit;
      // (the dashes start from the bike's nose, wherever that is pointing)
      st.dashRing(x, y, r, bust.w * unit, '#fff', 1, bust.dash * unit, bust.gap * unit, bustOffset(t) * k - rot * r);
    }
    if (b.mine) st.ring(x, y, mineR(t) * unit, BIKE.mine.w * unit, b.color, mineAlpha(t));
  }

  return {
    kind: 'gl',
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws`,
    draw(scene) {
      if (st.lost()) return;
      sc = scene;
      const { now, view, dpr } = sc;
      const { cw, ch, k } = view;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const batch = st.batch;
      // a bike's picture is baked in its own units, as sharp as it is on this screen
      st.frame(Math.min(96, Math.ceil(bikeSize(k) * k * dpr)), dpr);

      gl.viewport(0, 0, w, h);
      gl.clearColor(voidRgb[0], voidRgb[1], voidRgb[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!sc.started) {
        calls = st.end();
        return;
      }
      batch.begin(clipTransform(dpr, 0, 0, w, h));
      batch.blend(false);
      batch.texture(groundTex());
      const M = GROUND_MARGIN;
      batch.quad4(X(-M, -M), Y(-M, -M), X(sc.w + M, -M), Y(sc.w + M, -M), X(sc.w + M, sc.h + M), Y(sc.w + M, sc.h + M), X(-M, sc.h + M), Y(-M, sc.h + M), 0, 0, 1, 1, 1, 1, 1, 1);
      batch.blend(true);
      batch.texture(st.atlas.texture());

      // the part of the floor the rim has swallowed, and the edge of what is left
      const ring = sc.ring;
      if (ring > 0) {
        box(0, 0, sc.w, ring, RIM_FILL);
        box(0, sc.h - ring, sc.w, sc.h, RIM_FILL);
        box(0, ring, ring, sc.h - ring, RIM_FILL);
        box(sc.w - ring, ring, sc.w, sc.h - ring, RIM_FILL);
      }
      const e = rimWidth(k) / 2;
      const edge = rimColor(ring);
      box(ring - e, ring - e, sc.w - ring + e, ring + e, edge);
      box(ring - e, sc.h - ring - e, sc.w - ring + e, sc.h - ring + e, edge);
      box(ring - e, ring + e, ring + e, sc.h - ring - e, edge);
      box(sc.w - ring - e, ring + e, sc.w - ring + e, sc.h - ring - e, edge);

      // the lines of whoever is out, then the lines being ridden, with the way ahead of the others
      for (const l of sc.dead) line(l);
      for (const b of sc.bikes) {
        ahead(b);
        line(b.line);
      }
      for (const b of sc.bikes) bike(b);

      // what is left of our skid, round the bike, while it stands at something
      if (sc.skid) {
        const x = X(sc.skid.x, sc.skid.y);
        const y = Y(sc.skid.x, sc.skid.y);
        const r = skidR(k) * k;
        st.ring(x, y, r, skidW(k) * k, SKID_TRACK, 1);
        const a0 = -Math.PI / 2 + turn();
        st.ring(x, y, r, skidW(k) * k, skidColor(sc.skid.left), 1, a0, a0 + sc.skid.left * Math.PI * 2);
      }

      for (const s of sc.sparks) {
        const age = (now - s.at) / s.life;
        const half = sparkSize(k, age) / 2;
        box(s.x - half, s.y - half, s.x + half, s.y + half, s.color, 1 - age);
      }

      // names over the bikes
      for (const b of sc.bikes) if (b.label) st.put(label(b.label, b.labelColor), X(b.x, b.y), Y(b.x, b.y) - labelUp(k), 1, b.labelAlpha);

      if (sc.flash > 0) {
        q[0] = 0;
        q[1] = 0;
        q[2] = cw;
        q[3] = 0;
        q[4] = cw;
        q[5] = ch;
        q[6] = 0;
        q[7] = ch;
        st.flat(q, '#fff', sc.flash);
      }
      calls = st.end();
    },
  };
}
