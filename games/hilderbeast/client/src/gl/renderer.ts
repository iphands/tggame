/**
 * The house drawn by the GPU. Asked for with `?gl=1`; the 2D drawing in `screens/play.ts` is what
 * everybody else gets, and what this falls back to where there is no WebGL.
 *
 * Why: an old engine (a TV's browser) software-paints a 2D canvas and hands the result to the
 * screen every frame, and most of its frame goes there, outside anything our own code does. A
 * WebGL canvas is drawn and presented by the GPU. So nothing here is drawn differently, only
 * elsewhere: every look is still `art.ts`, run once into a texture instead of once a frame, and
 * the frame is a few dozen quads.
 *
 * A first cut, to be measured on a real TV before the rest is built: the house, the pills,
 * everybody in one pose, and their names. No traps, chores, lamp or dust yet.
 *
 * There is one canvas and one context for the page, kept from round to round (a browser allows
 * only a handful of contexts, and an old one is slow to make them): each round's play screen
 * borrows it. What is baked for the players stays baked.
 */
import { createAtlas, type Atlas, type Region } from '@tggame/base/client/gl/atlas';
import { clipTransform, createBatch, type Batch } from '@tggame/base/client/gl/batch';
import { createGl, watchContext, type Gl } from '@tggame/base/client/gl/context';
import { maxTexture, textureFrom } from '@tggame/base/client/gl/texture';
import { F_BEAST, F_BOOST, F_CONVERT, F_DASH, F_GHOST, F_HELD } from '../../../shared/src/constants';
import type { GameMap } from '../../../shared/src/map';
import { WALL_MARGIN, drawBody, drawPill, floorSharp, housePicture, wallPicture } from '../art';
import { hilderSprite } from '../hilder';
import { bakeLabel } from '../label';

/** The camera, as `screens/play.ts` keeps it: where it looks, CSS pixels to the world unit, the screen, this frame's shake. */
export type GlView = { x: number; y: number; scale: number; want: number; cw: number; ch: number; sx: number; sy: number };
/** Somebody to draw. `name` is empty for our own body, which wears none. */
export type GlBody = { x: number; y: number; flags: number; facing: number; color: string; name: string };
/** One frame. */
export type GlShot = {
  view: GlView;
  dpr: number;
  /** How much larger everybody is drawn: more than 1 on a screen that shows the whole house. */
  big: number;
  /** Everybody in the house, furthest up the screen first. */
  bodies: GlBody[];
  /** Which pills are there, a bit each. */
  pills: number;
  now: number;
};

export type GlRenderer = {
  /** The canvas it draws on: the page's one WebGL canvas, lent to this round. */
  canvas: HTMLCanvasElement;
  draw: (shot: GlShot) => void;
  /** The house's picture is out of date (a font arrived): bake it again. */
  floorStale: () => void;
  /** A word about the GPU for the heartbeat: the longest texture it allows. */
  info: () => string;
  /** Draw calls in the last frame, for the net graph. */
  calls: () => number;
};

/** A sprite: where it is in the atlas, and the box it fills, in world units from the point it is drawn at. */
type Sprite = { at: Region; x: number; y: number; w: number; h: number };
type Box = { x0: number; y0: number; x1: number; y1: number };

/** Room round a Cousin or a ghost, and round a Beast, in world units from the middle of the body. */
const SMALL_BOX: Box = { x0: -26, y0: -36, x1: 26, y1: 26 };
const BEAST_BOX: Box = { x0: -66, y0: -96, x1: 66, y1: 46 };
const PILL_BOX: Box = { x0: -16, y0: -14, x1: 16, y1: 14 };
/** The ways a Cousin can be seen to face: its eyes follow it round. */
const FACINGS = 4;
/** The night outside the house (`NIGHT` in `art.ts`), as the GPU is told a colour. */
const NIGHT_RGB = [12 / 255, 10 / 255, 20 / 255];

/** What the page's one context holds. */
type Core = {
  canvas: HTMLCanvasElement;
  gl: Gl;
  batch: Batch;
  atlas: Atlas;
  /** The longest side of a texture here. */
  longest: number;
  lost: boolean;
  sprites: Map<string, Sprite | null>;
  /** Pixels to the world unit the sprites in the atlas were baked at. */
  bakedK: number;
  /** Less than 1 once the atlas has been too small for a frame's sprites: they are baked that much smaller. */
  squeeze: number;
  /** The house last drawn, as one picture: its map, its texture, and how sharp. */
  house: { map: GameMap; tex: WebGLTexture; k: number } | null;
};

/** The page's context: not yet asked for, or not to be had (null), or there. */
let core: Core | null | undefined;

/** Everything the context holds: made at the start, and again when a lost context comes back. */
function fill(c: Core): void {
  c.batch = createBatch(c.gl);
  c.longest = maxTexture(c.gl);
  c.atlas = createAtlas(c.gl, Math.min(2048, c.longest));
  c.sprites.clear();
  c.bakedK = 0;
  c.house = null;
}

function theCore(anyGpu: boolean): Core | null {
  if (core !== undefined) return core;
  const canvas = document.createElement('canvas');
  const gl = createGl(canvas, anyGpu);
  if (!gl) return (core = null);
  const made = { canvas, gl, lost: false, sprites: new Map(), squeeze: 1 } as Core;
  try {
    fill(made);
  } catch {
    // a GPU that will not build the one small program is no GPU to draw a game on
    return (core = null);
  }
  watchContext(
    canvas,
    () => {
      made.lost = true;
    },
    () => {
      try {
        fill(made);
        made.lost = false;
      } catch {
        /* still lost: the picture stands still, and the game goes on under it */
      }
    },
  );
  return (core = made);
}

/**
 * The renderer for a round on `map`, or null where WebGL is not to be had: draw in 2D then.
 * `anyGpu` takes a context even from a browser that draws WebGL in software.
 */
export function createGlRenderer(map: GameMap, anyGpu = false): GlRenderer | null {
  const c = theCore(anyGpu);
  if (!c) return null;
  const { gl, canvas, sprites } = c;
  let resets = 0;
  let calls = 0;

  /**
   * The whole house as one picture with no holes in it: the floor, and the walls standing on it.
   * A wall's face hangs no lower than its own square, so no trap is ever under one, and the two
   * pictures the 2D drawing lays down either side of the traps can be one here: half the pixels
   * for the GPU to fill, and none of them blended.
   */
  function house(px: number): WebGLTexture {
    const want = Math.min(floorSharp(map, px), c!.longest / Math.max(map.w, map.h));
    const had = c!.house;
    if (had && had.map === map && want <= had.k && want >= had.k * 0.5) return had.tex;
    if (had) gl.deleteTexture(had.tex);
    const pic = housePicture(map, want);
    const walls = wallPicture(map, want);
    const g = pic.getContext('2d')!;
    // (the floor's own drawing left its scale on the canvas: the walls go on pixel for pixel)
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(walls, -WALL_MARGIN * want, -WALL_MARGIN * want);
    const tex = textureFrom(gl, pic);
    // the GPU has it now, and a house is megabytes
    pic.width = pic.height = walls.width = walls.height = 0;
    c!.house = { map, tex, k: want };
    return tex;
  }

  /** Start the atlas afresh: everything in it is baked again as it is next wanted. */
  function clearAtlas(): void {
    c!.atlas.reset();
    sprites.clear();
    resets += 1;
  }

  /** Put a small picture in the atlas, to be drawn with its top left `(x, y)` from its point. Null if there is no room even in an empty one. */
  function keep(key: string, pic: HTMLCanvasElement, x: number, y: number, k: number): Sprite | null {
    const { atlas, batch } = c!;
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
    return s;
  }

  /** The sprite under `key`: `paint` draws it about the origin, inside `box`, the first time it is asked for. */
  function sprite(key: string, box: Box, paint: (c: CanvasRenderingContext2D) => void): Sprite | null {
    const had = sprites.get(key);
    if (had !== undefined) return had;
    const k = c!.bakedK;
    const pic = document.createElement('canvas');
    // a pixel of nothing all round, so the picture's edge is soft and never its neighbour's
    pic.width = Math.ceil((box.x1 - box.x0) * k) + 2;
    pic.height = Math.ceil((box.y1 - box.y0) * k) + 2;
    const g = pic.getContext('2d')!;
    g.setTransform(k, 0, 0, k, 1 - box.x0 * k, 1 - box.y0 * k);
    paint(g);
    return keep(key, pic, box.x0 - 1 / k, box.y0 - 1 / k, k);
  }

  /** `s` drawn at `(x, y)`, `size` times its own size, faded to `alpha`. */
  function put(s: Sprite, x: number, y: number, size = 1, alpha = 1): void {
    c!.batch.sprite(s.at, x + s.x * size, y + s.y * size, s.w * size, s.h * size, alpha);
  }

  function body(b: GlBody, shot: GlShot): void {
    const face = ((Math.round(b.facing / ((Math.PI * 2) / FACINGS)) % FACINGS) + FACINGS) % FACINGS;
    const facing = (face * Math.PI * 2) / FACINGS;
    let s: Sprite | null;
    let alpha = 1;
    // a Cousin turning into a Beast flickers between the two, as in `drawBody`
    const turning = b.flags & F_CONVERT && Math.floor(shot.now / 110) % 2 === 0;
    if (b.flags & F_GHOST) s = sprite(`g|${b.color}|${face}`, SMALL_BOX, (g) => drawBody(g, 0, 0, b.color, facing, F_GHOST, 0));
    else if (b.flags & F_BEAST && !turning) {
      const angry = (b.flags & (F_BOOST | F_DASH)) !== 0;
      // her picture is an image that takes a frame or two to arrive: nothing is kept until it has
      if (!hilderSprite(b.color, angry)) return;
      // she only leans the way she goes: left or right is all there is to tell apart
      const left = Math.cos(b.facing) < 0;
      s = sprite(`b|${b.color}|${left ? 1 : 0}|${angry ? 1 : 0}`, BEAST_BOX, (g) => drawBody(g, 0, 0, b.color, left ? Math.PI : 0, F_BEAST | (angry ? F_BOOST : 0), 0));
      if (b.flags & (F_HELD | F_CONVERT)) alpha = 0.75;
    } else s = sprite(`c|${b.color}|${face}`, SMALL_BOX, (g) => drawBody(g, 0, 0, b.color, facing, 0, 0));
    if (s) put(s, b.x, b.y, shot.big, alpha);
  }

  function name(b: GlBody, shot: GlShot): void {
    if (!b.name) return;
    const key = `n|${b.name}`;
    let s = sprites.get(key);
    if (s === undefined) {
      const k = shot.dpr * shot.view.want;
      const l = bakeLabel(b.name, '#f4ecd8', shot.view.want, k);
      s = keep(key, l.c, -l.c.width / (2 * k), -l.base, k);
    }
    const beast = (b.flags & F_BEAST) !== 0;
    if (s) put(s, b.x, b.y - 26 * shot.big - (beast ? 14 * shot.big : 0));
  }

  return {
    canvas,
    draw(shot) {
      if (c.lost || gl.isContextLost()) return;
      const { batch, atlas } = c;
      const { view, dpr } = shot;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const k = dpr * view.scale;
      gl.viewport(0, 0, w, h);
      gl.clearColor(NIGHT_RGB[0], NIGHT_RGB[1], NIGHT_RGB[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      batch.begin(clipTransform(k, dpr * (view.cw / 2 + view.sx) - view.x * k, dpr * (view.ch / 2 + view.sy) - view.y * k, w, h));

      // (by where the camera is going, not where it is: it thumps with the heart, and nothing is baked twice for that)
      const px = view.want * dpr;
      batch.blend(false);
      batch.texture(house(px));
      batch.quad4(0, 0, map.w, 0, map.w, map.h, 0, map.h, 0, 0, 1, 1, 1, 1, 1, 1);
      batch.blend(true);

      // the sprites are baked as sharp as the biggest thing drawn from them is on this screen
      const want = Math.min(4, Math.ceil(px * shot.big * 4) / 4) * c.squeeze;
      if (want > c.bakedK || want < c.bakedK * 0.5) {
        c.bakedK = want;
        clearAtlas();
      }
      resets = 0;
      batch.texture(atlas.texture());
      const pill = sprite('pill', PILL_BOX, (g) => drawPill(g, 0, 0, 0, true));
      if (pill) {
        map.pills.forEach((p, i) => {
          const there = ((shot.pills >> i) & 1) === 1;
          put(pill, p.x, p.y + (there ? Math.sin(shot.now / 300 + p.x) * 2 : 0), 1, there ? 1 : 0.18);
        });
      }
      for (const b of shot.bodies) body(b, shot);
      for (const b of shot.bodies) name(b, shot);
      batch.flush();
      // the atlas filled more than once in a frame: it cannot hold them all this sharp, so they are baked smaller
      if (resets > 1) {
        c.squeeze *= 0.75;
        c.bakedK = 0;
      }
      calls = batch.calls();
    },
    floorStale() {
      if (c.house && !gl.isContextLost()) gl.deleteTexture(c.house.tex);
      c.house = null;
    },
    info: () => `max${c.longest}`,
    calls: () => calls,
  };
}
