/**
 * The table drawn by the GPU. The lobby's switch or `?gl=1` asks for it; the 2D drawing
 * (`render2d.ts`) is what everybody else gets, and what this falls back to.
 *
 * Why: an old engine (a TV's browser) software-paints a 2D canvas and hands the result to the
 * screen every frame, and a TV shows the whole table: a couple of thousand turned pictures a
 * frame. Here each is one quad of a single draw call.
 *
 * Nothing is drawn differently, only elsewhere. Every look is still `art.ts` (painted once into
 * the page's atlas, where the 2D drawing paints it every frame) and every number and motion is
 * `scene.ts`'s, so the two cannot drift apart. The blanket is one picture, as the food always was.
 * The canvas, the atlas and the plain shapes are base's `gl/stage.ts`.
 *
 * The little map of the table is not here: `screens/play.ts` keeps it on a small canvas of its own.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { Mat2d } from '@tggame/base/client/gl/mat';
import { about, theStage } from '@tggame/base/client/gl/stage';
import { textureFrom } from '@tggame/base/client/gl/texture';
import { bakeText } from '@tggame/base/client/label';
import { EXTRAS, FLAG_GRAVITY, FLAG_SLOW, FLAG_TURBO, TIERS } from '../../../shared/src/constants';
import { BLANKET_MARGIN, GRASS, HOLE_LINE, blanketPicture, foodHalf, holePit, holeRim, paintFood, pitFill } from '../art';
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
  slowR,
  sparkFly,
  sparkR,
  turboOffset,
  warnOffset,
  type FoodPose,
  type Renderer,
  type Scene,
  type SceneHole,
} from '../scene';

/** The blanket is kept as one picture of no more than this many pixels. */
const BLANKET_PIXELS = 8_000_000;
/** The dark down a hole is baked for a hole this big (it is smooth: any hole is drawn from it). */
const PIT_R = 48;
const FOOD_KEYS = [...TIERS, ...EXTRAS].map((_, tier) => `food|${tier}`);

/** The blanket last drawn, as one picture: its table, its texture, and how sharp. Kept from course to course with the page's stage. */
let blanket: { w: number; h: number; tex: WebGLTexture; k: number } | null = null;
let watched = false;

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(anyGpu = false): boolean {
  const st = theStage(anyGpu);
  return !!st && !st.lost();
}

/** The renderer, or null where WebGL is not to be had: draw in 2D then. `anyGpu` takes a context even from a browser that draws WebGL in software. */
export function createGlRenderer(anyGpu = false): Renderer | null {
  const st = theStage(anyGpu);
  if (!st || st.lost()) return null;
  const { gl, canvas } = st;
  if (!watched) {
    watched = true;
    // a context that comes back has none of our textures
    st.onRefill(() => {
      blanket = null;
    });
  }
  let calls = 0;
  let sc: Scene;
  const grass = colorOf(GRASS);
  const pose: FoodPose = { x: 0, y: 0, size: 1, turn: 0, alpha: 1, warn: false };
  const m = new Mat2d();
  const names = new Map<string, string>();
  const floats = new Map<string, string>();
  const keyOf = (made: Map<string, string>, head: string, text: string): string => {
    let key = made.get(text);
    if (key === undefined) made.set(text, (key = `${head}|${text}`));
    return key;
  };

  /** The blanket on its grass, as sharp as the screen shows it, as the texture can be and as the budget allows. */
  function blanketTex(px: number): WebGLTexture {
    const { w, h } = sc;
    const pw = w + BLANKET_MARGIN * 2;
    const ph = h + BLANKET_MARGIN * 2;
    const want = Math.min(3, Math.ceil(px * 4) / 4, Math.sqrt(BLANKET_PIXELS / (pw * ph)), st!.longest / Math.max(pw, ph));
    const had = blanket;
    if (had && had.w === w && had.h === h && want <= had.k && want >= had.k * 0.5) return had.tex;
    if (had) gl.deleteTexture(had.tex);
    const pic = blanketPicture(w, h, want);
    const tex = textureFrom(gl, pic);
    // the GPU has it now, and a blanket is megabytes
    pic.width = pic.height = 0;
    blanket = { w, h, tex, k: want };
    return tex;
  }

  const S = {
    food: (tier: number) => st.had(FOOD_KEYS[tier]) ?? st.sprite(FOOD_KEYS[tier], about(foodHalf(tier)), (g) => paintFood(g, tier)),
    /** The dark down a hole of radius `PIT_R`, filling a square: a circle is cut from it, at any size. */
    pit: () =>
      st.had('pit') ??
      st.sprite(
        'pit',
        about(PIT_R),
        (g) => {
          g.fillStyle = pitFill(g, PIT_R);
          g.fillRect(-PIT_R - 1, -PIT_R - 1, PIT_R * 2 + 2, PIT_R * 2 + 2);
        },
        1,
      ),
    // (words are in CSS pixels, baked as sharp as the screen)
    name: (text: string) => st.had(keyOf(names, 'name', text)) ?? st.word(keyOf(names, 'name', text), () => bakeText(text, NAME, sc.dpr)),
    float: (text: string) => st.had(keyOf(floats, 'float', text)) ?? st.word(keyOf(floats, 'float', text), () => bakeText(text, FLOAT, sc.dpr)),
  };

  /** A dashed ring as a canvas draws one with round ends to its dashes: each is half the line's width longer at either end. */
  function roundDashes(x: number, y: number, r: number, w: number, color: string, alpha: number, dash: number, gap: number, offset: number): void {
    st!.dashRing(x, y, r, w, color, alpha, dash + w, gap - w, offset + w / 2);
  }

  function hole(o: SceneHole): void {
    const rim = holeRim(o.r, o.pulse);
    st!.circle(o.x, o.y, o.r + rim * 0.5, INK, 1);
    st!.circle(o.x, o.y, o.r + rim * 0.5 - HOLE_LINE, o.color, 1);
    st!.circle(o.x, o.y, o.r - rim * 0.5, INK, 1);
    // the dark is the same picture whatever the hole's size: its own radius to the picture's
    st!.circle(o.x, o.y, holePit(o.r, rim), '#fff', 1, S.pit(), o.r);
  }

  /** Rings round a hole for whatever is acting on it. */
  function effects(o: SceneHole): void {
    const now = sc.now;
    if (o.flags & FLAG_GRAVITY) {
      for (let i = 0; i < GRAVITY.rings; i++) {
        const k = gravityIn(now, i);
        roundDashes(o.x, o.y, gravityR(o.r, k), GRAVITY.w, GRAVITY.color, k, GRAVITY.dash, GRAVITY.gap, gravityOffset(now));
      }
    }
    if (o.flags & FLAG_TURBO) roundDashes(o.x, o.y, o.r + TURBO.out, TURBO.w, TURBO.color, 1, TURBO.dash, TURBO.gap, turboOffset(now));
    if (o.flags & FLAG_SLOW) {
      let px = 0;
      let py = 0;
      for (let a = 0, i = 0; a <= Math.PI * 2 + 0.01; a += SLOW.step, i++) {
        const rr = slowR(o.r, a, now);
        const x = o.x + Math.cos(a) * rr;
        const y = o.y + Math.sin(a) * rr;
        if (i) st!.line(null, px, py, x, y, SLOW.w, SLOW.color, 1);
        px = x;
        py = y;
      }
    }
  }

  return {
    kind: 'gl',
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws`,
    stale() {
      st.stale();
    },
    draw(scene) {
      if (st.lost()) return;
      sc = scene;
      const { now, view, dpr, holes, me } = sc;
      const { cw, ch, scale } = view;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const px = scale * dpr;
      const batch = st.batch;
      st.frame(Math.min(3, Math.ceil(px * 4) / 4), px);

      gl.viewport(0, 0, w, h);
      gl.clearColor(grass[0], grass[1], grass[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!sc.w) {
        calls = st.end();
        return;
      }
      batch.begin(clipTransform(px, dpr * (cw / 2) - view.x * px, dpr * (ch / 2) - view.y * px, w, h));
      batch.blend(false);
      batch.texture(blanketTex(px));
      const M = BLANKET_MARGIN;
      batch.quad4(-M, -M, sc.w + M, -M, sc.w + M, sc.h + M, -M, sc.h + M, 0, 0, 1, 1, 1, 1, 1, 1);
      batch.blend(true);
      batch.texture(st.atlas.texture());

      for (const o of holes) {
        hole(o);
        if (o.flags) effects(o);
      }

      // food, small under big
      for (const list of sc.byTier) {
        for (const f of list) {
          const p = foodPose(f, now, holes, me, pose);
          st.putTurned(S.food(f.tier), p.x, p.y, p.size, p.turn, p.alpha);
          if (p.warn) st.dashRing(f.x, f.y, f.r + WARN.out, WARN.w, WARN.color, 1, WARN.dash, WARN.gap, warnOffset(now));
        }
      }

      for (const s of sc.sparks) {
        const t = (now - s.at) / SPARK_MS;
        const x = s.x + s.vx * sparkFly(t);
        const y = s.y + s.vy * sparkFly(t);
        const r = sparkR(t);
        st.disc(x, y, r + 0.5, INK, 1 - t);
        st.disc(x, y, r - 0.5, s.color, 1 - t);
      }

      // everything below is drawn in screen pixels
      batch.begin(clipTransform(dpr, 0, 0, w, h));
      batch.texture(st.atlas.texture());
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      for (const o of holes) {
        if (o.self) continue;
        const ox = sx(o.x);
        const oy = sy(o.y);
        if (ox < 0 || oy < 0 || ox > cw || oy > ch) {
          // a teammate out of sight: point the way from the edge of the screen
          m.identity()
            .translate(Math.min(cw - ARROW_IN, Math.max(ARROW_IN, ox)), Math.min(ch - ARROW_IN, Math.max(ARROW_IN, oy)))
            .rotate(Math.atan2(oy - ch / 2, ox - cw / 2));
          st.poly(m, ARROW, o.color);
          for (let i = 0; i < 3; i++) {
            const j = (i + 1) % 3;
            st.line(m, ARROW[i * 2], ARROW[i * 2 + 1], ARROW[j * 2], ARROW[j * 2 + 1], ARROW_INK, INK, 1);
            st.disc(m.x(ARROW[i * 2], ARROW[i * 2 + 1]), m.y(ARROW[i * 2], ARROW[i * 2 + 1]), ARROW_INK / 2, INK, 1);
          }
          continue;
        }
        st.put(S.name(o.name), ox, oy - o.r * scale - NAME_UP);
      }
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT_MS;
        st.put(S.float(f.text), floatX(sx(f.x), cw), floatY(sy(f.y), ch, t), 1, floatAlpha(t));
      }
      calls = st.end();
    },
  };
}
