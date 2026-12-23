/**
 * The page's one WebGL canvas, and what every 2D game drawn on it needs: sprites baked once into
 * an atlas and asked for by name, and the handful of shapes that have no fixed picture (a line, a
 * ring, a disc, a flat four-cornered or many-cornered shape), all through one batch.
 *
 * One canvas and one context for the page, kept from round to round: a browser allows only a
 * handful of contexts and an old one is slow to make them, so each round's play screen borrows
 * this (`theStage`) and what is baked for the players stays baked. A game's own renderer adds what
 * is the game's: its pictures (painted by its own `art.ts` on small 2D canvases),
 * where they go, and any texture of its own (told to make them again by `onRefill`).
 *
 * A sprite is never held on to: ask for it by its key every time it is drawn. Baking one may fill
 * the atlas, which then starts again, and everything in it has a new place.
 *
 * Colours given to the batch are premultiplied; the helpers here take a CSS colour and an alpha
 * and do that themselves.
 */
import type { Label } from '../label.js';
import { createAtlas, type Atlas, type Region } from './atlas.js';
import { clipTransform, createBatch, type Batch } from './batch.js';
import { colorOf } from './color.js';
import { createGl, watchContext, type Gl } from './context.js';
import type { Mat2d } from './mat.js';
import { maxTexture } from './texture.js';

type Ctx = CanvasRenderingContext2D;
/** A sprite: where it is in the atlas, and the box it fills, in world units from the point it is drawn at. */
export type Sprite = { at: Region; x: number; y: number; w: number; h: number };
/** Room for a picture, in world units from the point it is drawn about. */
export type Box = { x0: number; y0: number; x1: number; y1: number };
/** A box `rx` either side of the point and `ry` above and below. */
export const about = (rx: number, ry = rx): Box => ({ x0: -rx, y0: -ry, x1: rx, y1: ry });

/** A context that has been gone this long is not coming back in time to be worth waiting for. */
const GIVE_UP_MS = 3000;
/** How big the disc every filled circle is drawn from is baked, in world units. */
const DISC_R = 6;
/** And the soft round every glow is drawn from, in its own pixels. */
const GLOW_R = 32;

/**
 * The gaps and dashes of a dashed ring: `[from, to]` angles of each dash between `a0` and `a1`,
 * for dashes `dash` long and gaps `gap` long (both along the ring, in the units of `r`), the
 * pattern slid `offset` along. Pure, for the tests.
 */
export function dashes(r: number, a0: number, a1: number, dash: number, gap: number, offset: number, out: number[] = []): number[] {
  out.length = 0;
  const period = (dash + gap) / r;
  if (!(period > 0) || !(dash > 0) || a1 <= a0) return out;
  const on = dash / r;
  // the first dash starts at or before a0
  let at = a0 - ((((offset / r) % period) + period) % period);
  for (; at < a1; at += period) {
    const from = Math.max(a0, at);
    const to = Math.min(a1, at + on);
    if (to > from) out.push(from, to);
  }
  return out;
}

export type Stage = {
  readonly canvas: HTMLCanvasElement;
  readonly gl: Gl;
  /** The batch and the atlas: made again when a lost context comes back, so read them afresh each frame. */
  readonly batch: Batch;
  readonly atlas: Atlas;
  /** The longest side of a texture here. */
  readonly longest: number;
  /** Is the context gone just now? */
  lost(): boolean;
  /** False once the context has been gone too long to wait for (true again if it comes back after all). */
  alive(): boolean;
  /** `fn` is called whenever the context has come back: whatever of the game's own was on the GPU is gone and is made again. Throw if it cannot be. */
  onRefill(fn: () => void): void;

  /**
   * Start a frame. `sharp` is how many pixels to the world unit the sprites should be baked at
   * (they are baked again when it grows, or falls below half); `px` how many pixels a world unit
   * is on the screen now, which is how round a ring is made.
   */
  frame(sharp: number, px: number): void;
  /** End a frame: draws what is waiting. Says how many draw calls the frame took. */
  end(): number;
  /** Pixels to the world unit sprites are baked at. */
  readonly k: number;
  /** Something arrived late (a font, a picture): every sprite is baked again as it is next wanted. */
  stale(): void;
  /** How many small pictures were baked since last asked, and in how many ms. */
  baked(): { n: number; ms: number };

  /** The sprite under `key` if it is baked (null: it was tried and there is no room for it); undefined if not yet. */
  had(key: string): Sprite | null | undefined;
  /**
   * The sprite under `key`: `paint` draws it about the origin, inside `box`, the first time it is
   * asked for. Baked as sharp as the atlas is, or `k` pixels to the world unit for something soft
   * that needs no more. (Look with `had` first where it is asked for often: `had(key) ?? sprite(…)`
   * makes no painter for a sprite already there.)
   */
  sprite(key: string, box: Box, paint: (g: Ctx) => void, k?: number): Sprite | null;
  /** A picture baked elsewhere (a word), kept under `key`. */
  word(key: string, bake: () => Label): Sprite | null;

  /** `s` upright at `(x, y)`, `size` times its own size, faded to `alpha`. */
  put(s: Sprite | null, x: number, y: number, size?: number, alpha?: number): void;
  /** `s` at `(x, y)` as `t` has it: turned, squashed, scaled. */
  putThrough(t: Mat2d, s: Sprite | null, x: number, y: number, alpha?: number): void;
  /** `s` upright at `(x, y)`, multiplied by a colour that is already premultiplied (alpha 0 adds its light to what is there). */
  putTinted(s: Sprite | null, x: number, y: number, size: number, r: number, g: number, b: number, a: number): void;
  /** `s` stretched over `w` by `h` from the top left, all of it but the pixel of nothing round its edge, faded to `alpha`. */
  cover(s: Sprite | null, w: number, h: number, alpha: number): void;
  /** `s` about `(x, y)`, `size` times its own size and turned by `turn` (radians), faded to `alpha`. */
  putTurned(s: Sprite | null, x: number, y: number, size: number, turn: number, alpha?: number): void;
  /** A soft round light, `r` from its middle to nothing, added to what is there (one quad; no blur, and no pass of its own). */
  glow(x: number, y: number, r: number, color: string, alpha: number): void;
  /** A straight stretch of light, brightest along its middle and gone `w / 2` either side, added to what is there. Its ends are square. */
  beam(x0: number, y0: number, x1: number, y1: number, w: number, color: string, alpha: number): void;
  /** The same soft round in ordinary paint: a shadow with no edge, or a patch of haze. Stretched to `rx` by `ry`. */
  soft(x: number, y: number, rx: number, ry: number, color: string, alpha: number): void;
  /** A small filled circle: one quad, from a little baked disc. Soft at the edge when drawn many times its size: for a big one use `circle`. */
  disc(x: number, y: number, r: number, color: string, alpha: number): void;
  /** A small filled oval, `rx` across and `ry` up and down from its middle: the little disc, stretched. */
  oval(x: number, y: number, rx: number, ry: number, color: string, alpha: number): void;
  /**
   * A filled circle of any size, sharp at the edge (it is built of triangles, with a pixel of
   * fade round it). With `of`, it is filled from that sprite instead of a flat colour, tinted:
   * the sprite's middle at the circle's, and `span` world units of the circle to the sprite's
   * half-width. That is how a gradient that belongs to one radius fills a disc of another.
   * With `a0` and `a1`, only the slice between those angles (its two straight sides are hard: they
   * are for laying against something).
   */
  circle(x: number, y: number, r: number, color: string, alpha: number, of?: Sprite | null, span?: number, a0?: number, a1?: number): void;
  /** A straight line `w` wide with soft sides and square ends, through `t` if given. */
  line(t: Mat2d | null, x0: number, y0: number, x1: number, y1: number, w: number, color: string, alpha: number): void;
  /** A ring (or from `a0` round to `a1`, an arc of one) `w` wide, with soft sides. */
  ring(x: number, y: number, r: number, w: number, color: string, alpha: number, a0?: number, a1?: number): void;
  /** A ring of dashes `dash` long with `gap` between them, the pattern slid `offset` along it (a canvas's `setLineDash` and `lineDashOffset`). */
  dashRing(x: number, y: number, r: number, w: number, color: string, alpha: number, dash: number, gap: number, offset?: number): void;
  /** A flat four-cornered shape (corners in `q`, x then y of each, in order round it). */
  flat(q: ArrayLike<number>, color: string, alpha?: number): void;
  /** A flat shape with any number of corners and no dents (x then y of each, in order round it), through `t` if given. */
  poly(t: Mat2d | null, pts: ArrayLike<number>, color: string, alpha?: number): void;
  /** The middle of the few solid white pixels everything flat is drawn from: `[u, v]`. */
  white(): [number, number] | null;
};

/** The page's stage: not yet asked for, or not to be had (null), or there. */
let made: Stage | null | undefined;

/** The page's stage, or null where WebGL is not to be had. Asking makes it, and it is then kept. */
export function theStage(): Stage | null {
  if (made !== undefined) return made;
  const canvas = document.createElement('canvas');
  const gl = createGl(canvas);
  if (!gl) return (made = null);

  let batch!: Batch;
  let atlas!: Atlas;
  let longest = 0;
  let lostAt = 0;
  const sprites = new Map<string, Sprite | null>();
  /** Pixels to the world unit the sprites in the atlas were baked at. */
  let bakedK = 0;
  /** Less than 1 once the atlas has been too small for a frame's sprites: they are baked that much smaller. */
  let squeeze = 1;
  /** How often the atlas started again this frame. */
  let resets = 0;
  let px = 1;
  const bakes = { n: 0, ms: 0 };
  const refills: (() => void)[] = [];
  const spot: [number, number] = [0, 0];
  const arcs: number[] = [];

  /** Everything the context holds: made at the start, and again when a lost context comes back. */
  function fill(): void {
    batch = createBatch(gl!, 4096);
    longest = maxTexture(gl!);
    atlas = createAtlas(gl!, Math.min(2048, longest));
    sprites.clear();
    bakedK = 0;
    // One small draw of nothing now. Many a driver only really builds a program at the first draw
    // call that uses it, and that wait belongs here (the lobby, usually), not in a round's first frame.
    gl!.viewport(0, 0, 4, 4);
    batch.begin(clipTransform(1, 0, 0, 4, 4));
    batch.texture(atlas.texture());
    batch.quad4(0, 0, 4, 0, 4, 4, 0, 4, 0, 0, 1, 1, 0, 0, 0, 0);
    batch.flush();
    batch.calls();
    for (const fn of refills) fn();
  }

  try {
    fill();
  } catch {
    // a GPU that will not build the one small program is no GPU to draw a game on
    return (made = null);
  }
  watchContext(
    canvas,
    () => {
      lostAt = performance.now();
    },
    () => {
      try {
        fill();
        lostAt = 0;
      } catch {
        /* still lost: in a moment the screen says so (`guard.ts`) */
      }
    },
  );

  /** Start the atlas afresh: everything in it is baked again as it is next wanted. */
  function clearAtlas(): void {
    atlas.reset();
    sprites.clear();
    resets += 1;
  }

  /** Put a small picture in the atlas, to be drawn with its top left `(x, y)` from its point. Null if there is no room even in an empty one. */
  function keep(key: string, pic: HTMLCanvasElement, x: number, y: number, k: number, t0: number): Sprite | null {
    let at = atlas.add(key, pic);
    if (!at) {
      // full: draw what is waiting from the old one, then start again
      batch.flush();
      clearAtlas();
      batch.texture(atlas.texture());
      at = atlas.add(key, pic);
    }
    const s = at ? { at, x, y, w: pic.width / k, h: pic.height / k } : null;
    sprites.set(key, s);
    bakes.n += 1;
    bakes.ms += performance.now() - t0;
    return s;
  }

  function sprite(key: string, box: Box, paint: (g: Ctx) => void, k = bakedK): Sprite | null {
    const had = sprites.get(key);
    if (had !== undefined) return had;
    const t0 = performance.now();
    const pic = document.createElement('canvas');
    // a pixel of nothing all round, so the picture's edge is soft and never its neighbour's
    pic.width = Math.ceil((box.x1 - box.x0) * k) + 2;
    pic.height = Math.ceil((box.y1 - box.y0) * k) + 2;
    const g = pic.getContext('2d')!;
    g.setTransform(k, 0, 0, k, 1 - box.x0 * k, 1 - box.y0 * k);
    paint(g);
    return keep(key, pic, box.x0 - 1 / k, box.y0 - 1 / k, k, t0);
  }

  const whitePaint = (w: number, h: number) => (g: Ctx): void => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
  };
  /** A few solid white pixels: anything flat is drawn from the middle of them, tinted. */
  const whiteSprite = (): Sprite | null => sprites.get('~white') ?? sprite('~white', { x0: 0, y0: 0, x1: 4, y1: 4 }, whitePaint(4, 4), 1);
  /** White with a soft top and bottom edge (the pixel of nothing above and below): a line drawn across it has soft sides. */
  const softSprite = (): Sprite | null => sprites.get('~soft') ?? sprite('~soft', { x0: 0, y0: 0, x1: 4, y1: 6 }, whitePaint(4, 6), 1);
  const discSprite = (): Sprite | null =>
    sprites.get('~disc') ??
    sprite('~disc', about(DISC_R), (g) => {
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(0, 0, DISC_R, 0, Math.PI * 2);
      g.fill();
    });

  /** A round of light fading to nothing, baked small once: it is smooth, so it is drawn at any size. */
  const glowSprite = (): Sprite | null =>
    sprites.get('~glow') ??
    sprite(
      '~glow',
      about(GLOW_R),
      (g) => {
        const fade = g.createRadialGradient(0, 0, 0, 0, 0, GLOW_R);
        // (steeper than a straight ramp, which looks like a cone)
        for (const [at, a] of [[0, 1], [0.2, 0.72], [0.4, 0.4], [0.6, 0.17], [0.8, 0.045], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${a})`);
        g.fillStyle = fade;
        g.fillRect(-GLOW_R, -GLOW_R, GLOW_R * 2, GLOW_R * 2);
      },
      1,
    );

  function white(): [number, number] | null {
    const s = whiteSprite();
    if (!s) return null;
    spot[0] = (s.at.x + s.at.w / 2) / atlas.size;
    spot[1] = (s.at.y + s.at.h / 2) / atlas.size;
    return spot;
  }

  function putTinted(s: Sprite | null, x: number, y: number, size: number, r: number, g: number, b: number, a: number): void {
    if (!s) return;
    const x0 = x + s.x * size;
    const y0 = y + s.y * size;
    const x1 = x0 + s.w * size;
    const y1 = y0 + s.h * size;
    batch.quad4(x0, y0, x1, y0, x1, y1, x0, y1, s.at.u0, s.at.v0, s.at.u1, s.at.v1, r, g, b, a);
  }

  function ring(x: number, y: number, r: number, w: number, color: string, alpha: number, a0 = 0, a1 = Math.PI * 2): void {
    const s = softSprite();
    if (!s || a1 <= a0) return;
    const k = colorOf(color);
    const a = k[3] * alpha;
    const size = atlas.size;
    const u = (s.at.x + s.at.w / 2) / size;
    const v0 = (s.at.y + 0.5) / size;
    const v1 = (s.at.y + s.at.h - 0.5) / size;
    const out = r + (w * 7) / 12;
    const inn = Math.max(0, r - (w * 7) / 12);
    // enough pieces that it looks round at the size it is on the screen
    const turn = (a1 - a0) / (Math.PI * 2);
    const n = Math.max(3, Math.ceil(Math.min(64, Math.max(14, r * px * 0.6)) * turn));
    let cos0 = Math.cos(a0);
    let sin0 = Math.sin(a0);
    for (let i = 1; i <= n; i++) {
      const at = a0 + ((a1 - a0) * i) / n;
      const cos1 = Math.cos(at);
      const sin1 = Math.sin(at);
      batch.quad4(x + cos0 * out, y + sin0 * out, x + cos1 * out, y + sin1 * out, x + cos1 * inn, y + sin1 * inn, x + cos0 * inn, y + sin0 * inn, u, v0, u, v1, k[0] * a, k[1] * a, k[2] * a, a);
      cos0 = cos1;
      sin0 = sin1;
    }
  }

  const stage: Stage = {
    canvas,
    gl,
    get batch() {
      return batch;
    },
    get atlas() {
      return atlas;
    },
    get longest() {
      return longest;
    },
    get k() {
      return bakedK;
    },
    lost: () => lostAt !== 0 || gl.isContextLost(),
    alive: () => !lostAt || performance.now() - lostAt < GIVE_UP_MS,
    onRefill(fn) {
      refills.push(fn);
    },
    frame(sharp, pxNow) {
      const want = sharp * squeeze;
      if (want > bakedK || want < bakedK * 0.5) {
        bakedK = want;
        clearAtlas();
      }
      resets = 0;
      px = pxNow;
    },
    end() {
      batch.flush();
      // the atlas filled more than once in a frame: it cannot hold them all this sharp, so they are baked smaller
      if (resets > 1) {
        squeeze *= 0.75;
        bakedK = 0;
      }
      return batch.calls();
    },
    stale() {
      bakedK = 0;
    },
    baked() {
      const was = { n: bakes.n, ms: bakes.ms };
      bakes.n = bakes.ms = 0;
      return was;
    },
    had: (key) => sprites.get(key),
    sprite,
    word(key, bake) {
      const had = sprites.get(key);
      if (had !== undefined) return had;
      const t0 = performance.now();
      const l = bake();
      return keep(key, l.c, -l.c.width / (2 * l.kb), -l.base, l.kb, t0);
    },
    put(s, x, y, size = 1, alpha = 1) {
      if (s) batch.sprite(s.at, x + s.x * size, y + s.y * size, s.w * size, s.h * size, alpha);
    },
    putThrough(t, s, x, y, alpha = 1) {
      if (!s) return;
      const x0 = x + s.x;
      const y0 = y + s.y;
      const x1 = x0 + s.w;
      const y1 = y0 + s.h;
      batch.quad4(t.x(x0, y0), t.y(x0, y0), t.x(x1, y0), t.y(x1, y0), t.x(x1, y1), t.y(x1, y1), t.x(x0, y1), t.y(x0, y1), s.at.u0, s.at.v0, s.at.u1, s.at.v1, alpha, alpha, alpha, alpha);
    },
    putTinted,
    cover(s, w, h, alpha) {
      if (!s) return;
      const size = atlas.size;
      batch.quad4(0, 0, w, 0, w, h, 0, h, (s.at.x + 1) / size, (s.at.y + 1) / size, (s.at.x + s.at.w - 1) / size, (s.at.y + s.at.h - 1) / size, alpha, alpha, alpha, alpha);
    },
    putTurned(s, x, y, size, turn, alpha = 1) {
      if (!s) return;
      const cos = Math.cos(turn) * size;
      const sin = Math.sin(turn) * size;
      const x0 = s.x;
      const y0 = s.y;
      const x1 = s.x + s.w;
      const y1 = s.y + s.h;
      batch.quad4(
        x + x0 * cos - y0 * sin, y + x0 * sin + y0 * cos,
        x + x1 * cos - y0 * sin, y + x1 * sin + y0 * cos,
        x + x1 * cos - y1 * sin, y + x1 * sin + y1 * cos,
        x + x0 * cos - y1 * sin, y + x0 * sin + y1 * cos,
        s.at.u0, s.at.v0, s.at.u1, s.at.v1, alpha, alpha, alpha, alpha,
      );
    },
    circle(x, y, r, color, alpha, of, span = r, a0 = 0, a1 = Math.PI * 2) {
      const flatAt = of ? null : white();
      if ((!of && !flatAt) || r <= 0) return;
      const k = colorOf(color);
      const a = k[3] * alpha;
      const cr = k[0] * a;
      const cg = k[1] * a;
      const cb = k[2] * a;
      // where in the atlas a point `(dx, dy)` from the middle is found
      const size = atlas.size;
      const mu = of ? (of.at.x + of.at.w / 2) / size : flatAt![0];
      const mv = of ? (of.at.y + of.at.h / 2) / size : flatAt![1];
      // (the sprite's picture is its box less the pixel of nothing round it)
      const ku = of ? (of.at.w / 2 - 1) / size / span : 0;
      const kv = of ? (of.at.h / 2 - 1) / size / span : 0;
      // half a pixel either side of the edge fades out
      const half = 0.5 / px;
      const inn = Math.max(0, r - half);
      const out = r + half;
      const turn = (a1 - a0) / (Math.PI * 2);
      if (turn <= 0) return;
      const n = Math.max(2, Math.ceil(Math.max(8, Math.min(72, Math.max(14, r * px * 0.6))) * turn));
      let c0 = Math.cos(a0);
      let s0 = Math.sin(a0);
      for (let i = 1; i <= n; i++) {
        const at = a0 + ((a1 - a0) * i) / n;
        const c1 = Math.cos(at);
        const s1 = Math.sin(at);
        // the solid part: a triangle from the middle (its last corner twice)
        batch.corner(x, y, mu, mv, cr, cg, cb, a);
        batch.corner(x + c0 * inn, y + s0 * inn, mu + c0 * inn * ku, mv + s0 * inn * kv, cr, cg, cb, a);
        batch.corner(x + c1 * inn, y + s1 * inn, mu + c1 * inn * ku, mv + s1 * inn * kv, cr, cg, cb, a);
        batch.corner(x + c1 * inn, y + s1 * inn, mu + c1 * inn * ku, mv + s1 * inn * kv, cr, cg, cb, a);
        // and the fade round it
        batch.corner(x + c0 * inn, y + s0 * inn, mu + c0 * inn * ku, mv + s0 * inn * kv, cr, cg, cb, a);
        batch.corner(x + c1 * inn, y + s1 * inn, mu + c1 * inn * ku, mv + s1 * inn * kv, cr, cg, cb, a);
        batch.corner(x + c1 * out, y + s1 * out, mu + c1 * inn * ku, mv + s1 * inn * kv, 0, 0, 0, 0);
        batch.corner(x + c0 * out, y + s0 * out, mu + c0 * inn * ku, mv + s0 * inn * kv, 0, 0, 0, 0);
        c0 = c1;
        s0 = s1;
      }
    },
    oval(x, y, rx, ry, color, alpha) {
      const s = discSprite();
      if (!s) return;
      const k = colorOf(color);
      const a = k[3] * alpha;
      // (the sprite's box is the disc and the pixel of nothing round it)
      const wx = (rx * s.w) / (DISC_R * 2);
      const wy = (ry * s.h) / (DISC_R * 2);
      batch.quad4(x - wx, y - wy, x + wx, y - wy, x + wx, y + wy, x - wx, y + wy, s.at.u0, s.at.v0, s.at.u1, s.at.v1, k[0] * a, k[1] * a, k[2] * a, a);
    },
    glow(x, y, r, color, alpha) {
      const k = colorOf(color);
      const a = k[3] * alpha;
      // (no alpha of its own: with a premultiplied blend that adds, in the same batch as everything else)
      putTinted(glowSprite(), x, y, r / GLOW_R, k[0] * a, k[1] * a, k[2] * a, 0);
    },
    beam(x0, y0, x1, y1, w, color, alpha) {
      const s = glowSprite();
      if (!s) return;
      const k = colorOf(color);
      const a = k[3] * alpha;
      // (the soft round's middle column, pulled out along the line)
      const u = (s.at.x + s.at.w / 2) / atlas.size;
      const h = w / 2 / (Math.hypot(x1 - x0, y1 - y0) || 1);
      const nx = -(y1 - y0) * h;
      const ny = (x1 - x0) * h;
      batch.quad4(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, u, s.at.v0, u, s.at.v1, k[0] * a, k[1] * a, k[2] * a, 0);
    },
    soft(x, y, rx, ry, color, alpha) {
      const s = glowSprite();
      if (!s) return;
      const k = colorOf(color);
      const a = k[3] * alpha;
      batch.quad4(x - rx, y - ry, x + rx, y - ry, x + rx, y + ry, x - rx, y + ry, s.at.u0, s.at.v0, s.at.u1, s.at.v1, k[0] * a, k[1] * a, k[2] * a, a);
    },
    disc(x, y, r, color, alpha) {
      const k = colorOf(color);
      const a = k[3] * alpha;
      putTinted(discSprite(), x, y, r / DISC_R, k[0] * a, k[1] * a, k[2] * a, a);
    },
    line(t, x0, y0, x1, y1, w, color, alpha) {
      const s = softSprite();
      if (!s) return;
      if (t) {
        const ax = t.x(x0, y0);
        const ay = t.y(x0, y0);
        const bx = t.x(x1, y1);
        const by = t.y(x1, y1);
        x0 = ax;
        y0 = ay;
        x1 = bx;
        y1 = by;
        w *= t.size();
      }
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      // the picture's soft edges are a seventh of it each: that much wider, and the line is `w` between their middles
      const h = (w * 7) / 12 / len;
      const nx = -(y1 - y0) * h;
      const ny = (x1 - x0) * h;
      const k = colorOf(color);
      const a = k[3] * alpha;
      const size = atlas.size;
      const u = (s.at.x + s.at.w / 2) / size;
      batch.quad4(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, u, (s.at.y + 0.5) / size, u, (s.at.y + s.at.h - 0.5) / size, k[0] * a, k[1] * a, k[2] * a, a);
    },
    ring,
    dashRing(x, y, r, w, color, alpha, dash, gap, offset = 0) {
      dashes(r, 0, Math.PI * 2, dash, gap, offset, arcs);
      for (let i = 0; i < arcs.length; i += 2) ring(x, y, r, w, color, alpha, arcs[i], arcs[i + 1]);
    },
    flat(q, color, alpha = 1) {
      const at = white();
      if (!at) return;
      const k = colorOf(color);
      const a = k[3] * alpha;
      batch.quad4(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], at[0], at[1], at[0], at[1], k[0] * a, k[1] * a, k[2] * a, a);
    },
    poly(t, pts, color, alpha = 1) {
      const at = white();
      if (!at || pts.length < 6) return;
      const k = colorOf(color);
      const a = k[3] * alpha;
      const r = k[0] * a;
      const g = k[1] * a;
      const b = k[2] * a;
      const X = (i: number): number => (t ? t.x(pts[i * 2], pts[i * 2 + 1]) : pts[i * 2]);
      const Y = (i: number): number => (t ? t.y(pts[i * 2], pts[i * 2 + 1]) : pts[i * 2 + 1]);
      const x0 = X(0);
      const y0 = Y(0);
      // a fan from the first corner, two triangles to the quad (an odd one out has its last corner twice)
      for (let i = 1; i + 1 < pts.length / 2; i += 2) {
        const last = Math.min(i + 2, pts.length / 2 - 1);
        batch.quad4(x0, y0, X(i), Y(i), X(i + 1), Y(i + 1), X(last), Y(last), at[0], at[1], at[0], at[1], r, g, b, a);
      }
    },
    white,
  };
  return (made = stage);
}
