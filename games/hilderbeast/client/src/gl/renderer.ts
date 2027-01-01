/**
 * The house drawn by the GPU: the game's only drawing. A screen with no WebGL is told it cannot
 * show the game (`base/src/client/gl/guard.ts`).
 *
 * Why: an old engine (a TV's browser) software-paints a 2D canvas and hands the result to the
 * screen every frame, and most of its frame goes there, outside anything our own code does. A
 * WebGL canvas is drawn and presented by the GPU.
 *
 * Every look is still `art.ts`: each part is painted once, on a small 2D canvas, into a texture
 * (the atlas), and then a frame is a few hundred quads in a handful of draw calls. Where a thing
 * is put, and how it moves, is asked of `art.ts` too (`cousinPose`, `pillStarAt`, `moteAt`…), which
 * the join page's pictures and the catch's cutscene also use. What has no fixed shape (a ring that
 * grows, a shadow that swings) is built from quads each frame.
 *
 * The lamp is the same lamp (`light.ts`): a small lightmap, cut to the very outline of what is in
 * sight (`sight.ts`), multiplied over the picture. Dust and sparks cannot be clipped to that
 * outline here, so each is dropped whole unless all of it is inside (`inSight`): never shown late.
 *
 * The canvas, the atlas and the shapes with no picture (a line, a ring, a disc) are the page's
 * stage (`base/src/client/gl/stage.ts`), kept from round to round and shared with nobody but the
 * next round: what is baked for the players stays baked. What is here is the house's own.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { Mat2d } from '@tggame/base/client/gl/mat';
import { about, theStage, type Box, type Sprite, type Stage } from '@tggame/base/client/gl/stage';
import { createTarget, drawInto, sizeTarget, type Target } from '@tggame/base/client/gl/target';
import { textureFrom } from '@tggame/base/client/gl/texture';
import { F_BEAST, F_BOOST, F_CONVERT, F_DASH, F_GHOST, F_HELD, F_SCARE_SHIFT, F_STEADY, F_WINDED, NOISE_SHOW_MS, SCARE_MAX, SIGHT_R, TILE } from '../../../shared/src/constants';
import { SPIKES_UP, SPIKES_WARN, T_CREAK, T_GOO, T_SPIKE, spikesAt, type GameMap } from '../../../shared/src/map';
import {
  BEAST_R,
  BEAST_STREAK_W,
  COUSIN_R,
  DIZZY,
  GHOST_ALPHA,
  GOO_BLOB,
  HILDER_AT,
  LANTERN_GLOW,
  LANTERN_GLOW_A,
  MARKER_ALPHA,
  PILL_GLOW,
  PILL_GLOW_R,
  TASK_RING,
  WALL_MARGIN,
  STEADY_RING,
  WINDED_RING,
  beastStreakColor,
  beastStreaks,
  beastTilt,
  bodyKind,
  castShadowQuad,
  cousinMouth,
  cousinPose,
  cousinTorso,
  dizzyStar,
  dizzyStarAt,
  steadyAlpha,
  drawCreak,
  drawMarker,
  drawPill,
  drawSpikes,
  exitDoor,
  exitGlow,
  exitGlowA,
  EXIT_RAYS,
  FOG,
  exitRayAngle,
  eyePupil,
  eyeWhite,
  eyeX,
  eyeY,
  floorSharp,
  fogDrift,
  fogSpots,
  ghostBob,
  ghostBobble,
  ghostEye,
  ghostEyeX,
  ghostEyeY,
  ghostMouth,
  ghostMouthX,
  ghostMouthY,
  ghostSheet,
  glow,
  gooBlob,
  gooPool,
  hilderPicture,
  housePicture,
  lanternBody,
  lanternGlowR,
  lanternX,
  lanternY,
  pillBob,
  pillGlowA,
  pillStar,
  pillStarAt,
  shadow,
  sweatDrop,
  sweatX,
  sweatY,
  taskAngle,
  taskBox,
  taskHandle,
  taskTrack,
  wallPicture,
} from '../art';
import { hilderSprite } from '../hilder';
import { bakeLabel, bakeWord } from '../label';
import { AMBIENT, LAMP_CORE, MOTE_ALPHA, MOTE_COUNT, MOTE_RGB, MOTE_SIZE, WARM_ALPHA, WARM_REACH, lampRadius, moteAt, type LampLook } from '../light';
import { ALERT, DREAD, DREAD_EDGE, FLOAT, NOISE, VIGNETTE, alertAlpha, alertPop, bakedLine, noiseRingR, noiseRings, type Renderer, type Scene, type SceneBody } from '../scene';
import { inSight } from '../sight';
import { fanInto } from './fan';

type Ctx = CanvasRenderingContext2D;
const R = COUSIN_R;
/** Room for each baked part, in world units from the point it is drawn about. */
const BOX = {
  shadow: { x0: -R, y0: R * 0.45, x1: R, y1: R * 1.25 },
  torso: { x0: -R - 3, y0: -R * 1.6 - 3, x1: R + 3, y1: R + 3 },
  eyeWhite: about(R * 0.27 + 2),
  eyePupil: about(R * 0.12 + 1),
  mouth: { x0: -R * 0.4, y0: R * 0.3, x1: R * 0.4, y1: R * 0.56 },
  sweat: about(R * 0.15 + 2),
  hilder: { x0: HILDER_AT.x - 1, y0: HILDER_AT.y - 1, x1: HILDER_AT.x + HILDER_AT.w + 1, y1: HILDER_AT.y + HILDER_AT.h + 1 },
  sheet: { x0: -R - 3, y0: -R * 1.1 - 3, x1: R + 3, y1: R + 3 },
  bobble: { x0: -R * 0.24 - 3, y0: -R * 1.44 - 3, x1: R * 0.24 + 3, y1: -R * 0.96 + 3 },
  ghostEye: about(R * 0.14 + 1, R * 0.22 + 1),
  ghostMouth: about(R * 0.13 + 1, R * 0.17 + 1),
  pill: about(16, 14),
  star: about(6.5),
  dizzy: about(DIZZY.r + 2),
  square: { x0: -1, y0: -1, x1: TILE + 1, y1: TILE + 1 },
  task: about(TASK_RING.r + TASK_RING.w / 2 + 1),
  handle: { x0: -3, y0: -6, x1: 15, y1: 6 },
  door: { x0: -16, y0: -20, x1: 16, y1: 18 },
  doorGlow: about(47),
  lantern: { x0: -5.5, y0: -10, x1: 5.5, y1: 6 },
  marker: about(11),
  glow: about(16),
};
/** How big the star is baked: as big as it ever twinkles. */
const STAR_R = 5.5;
/** The frames a ghost's rippling hem is baked as, one turn of the ripple. */
const GHOST_FRAMES = 12;
const GHOST_TURN_MS = 160 * Math.PI * 2;
/** How wide a ramp of colour is baked, in pixels. */
const RAMP = 256;
/** The night outside the house (`NIGHT` in `art.ts`), as the GPU is told a colour. */
const NIGHT_RGB = [12 / 255, 10 / 255, 20 / 255];
/** What of the house's own is on the GPU, beside the page's stage: kept from round to round like it. */
type Own = {
  /** The lightmap: the lamp painted small, then laid over the whole picture. */
  light: Target;
  /** The house last drawn, as one picture: its map, its texture, and how sharp. */
  house: { map: GameMap; tex: WebGLTexture; k: number } | null;
};

/** Not yet asked for, or not to be had (null), or there. */
let own: Own | null | undefined;

/** The page's stage and the house's own things on it, or null where the GPU cannot draw the house. */
function theHouse(): { st: Stage; c: Own } | null {
  const st = theStage();
  if (!st) return null;
  if (own === undefined) {
    /** Made at the start, and again when a lost context comes back. */
    const make = (): void => {
      const light = createTarget(st.gl, 4, 4);
      if (!light) throw new Error('no render target');
      if (own) {
        own.light = light;
        own.house = null;
      } else own = { light, house: null };
    };
    try {
      make();
      st.onRefill(make);
    } catch {
      // a GPU that will not draw into a texture is no GPU to light a house with
      own = null;
    }
  }
  return own ? { st, c: own } : null;
}

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(): boolean {
  return !!theHouse();
}

/**
 * The renderer for a round on `map`, or null where WebGL is not to be had. (A context that is
 * away just now is waited for: nothing is drawn until it is back.)
 */
export function createGlRenderer(map: GameMap): Renderer | null {
  const got = theHouse();
  if (!got) return null;
  const { st, c } = got;
  const { gl, canvas, sprite, word, put, putThrough, putTinted, cover, disc, line, ring } = st;
  let calls = 0;
  /** How long the house took to bake, since the heartbeat last asked. */
  let houseMs = 0;
  /** The frame being drawn. */
  let sc: Scene;
  /** The transform everything of one body is drawn through (it is bigger on a screen that shows the whole house), and one for a part of it. */
  const outer = new Mat2d();
  const m = new Mat2d();
  const scratch = [0, 0, 0, 0, 0, 0, 0, 0];
  const spot = [0, 0, 0];

  // ---- the house

  /**
   * The whole house as one picture with no holes in it: the floor, and the walls standing on it.
   * A wall's face hangs no lower than its own square, so no trap is ever under one, and the
   * floor and the walls (`housePicture`, `wallPicture`) can be one picture with the traps drawn
   * over it: half the pixels for the GPU to fill, and none of them blended.
   */
  function house(px: number): WebGLTexture {
    const want = Math.min(floorSharp(map, px), st.longest / Math.max(map.w, map.h));
    const had = c.house;
    if (had && had.map === map && want <= had.k && want >= had.k * 0.5) return had.tex;
    if (had) gl.deleteTexture(had.tex);
    const t0 = performance.now();
    const pic = housePicture(map, want);
    const walls = wallPicture(map, want);
    const g = pic.getContext('2d')!;
    // (the floor's own drawing left its scale on the canvas: the walls go on pixel for pixel)
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(walls, -WALL_MARGIN * want, -WALL_MARGIN * want);
    const tex = textureFrom(gl, pic);
    // the GPU has it now, and a house is megabytes
    pic.width = pic.height = walls.width = walls.height = 0;
    c.house = { map, tex, k: want };
    houseMs += performance.now() - t0;
    return tex;
  }

  const faint = (alpha: number, paint: (g: Ctx) => void) => (g: Ctx): void => {
    g.globalAlpha = alpha;
    paint(g);
  };
  /** A strip of colour running left to right: `stops` as a canvas gradient takes them. */
  const ramp = (stops: [number, string][]) => (g: Ctx): void => {
    const grad = g.createLinearGradient(0, 0, RAMP, 0);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    g.fillStyle = grad;
    g.fillRect(-1, 0, RAMP + 2, 2);
  };
  const RAMP_BOX: Box = { x0: 0, y0: 0, x1: RAMP, y1: 2 };
  /** A square of colour that runs from its middle out to its corners: stretched over the screen, it reaches the screen's. */
  const VEIL = 128;
  const VEIL_BOX: Box = { x0: 0, y0: 0, x1: VEIL, y1: VEIL };
  const veil = (stops: [number, string][]) => (g: Ctx): void => {
    const grad = g.createRadialGradient(VEIL / 2, VEIL / 2, 0, VEIL / 2, VEIL / 2, (VEIL / 2) * Math.SQRT2);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    g.fillStyle = grad;
    g.fillRect(-1, -1, VEIL + 2, VEIL + 2);
  };

  /**
   * A key made of `head` and one more word, the same string every time it is asked for: a frame
   * asks for hundreds of sprites, and none of them should cost a new string.
   */
  const keys = (head: string): ((word: string) => string) => {
    const made = new Map<string, string>();
    return (w) => {
      let key = made.get(w);
      if (key === undefined) made.set(w, (key = `${head}|${w}`));
      return key;
    };
  };
  const K = {
    torso: keys('torso'),
    bobble: keys('bobble'),
    name: keys('name'),
    hilder: [keys('hilder|0'), keys('hilder|1')],
    marker: [keys('marker|0'), keys('marker|1')],
    sheet: Array.from({ length: GHOST_FRAMES }, (_, i) => `sheet|${i}`),
    spikes: ['spikes|0', 'spikes|1', 'spikes|2'],
  };

  // Each of these is a part of `art.ts`, baked once. Every one looks for what is already baked
  // before anything else, so that drawing a sprite the thousandth time makes nothing new.
  const S = {
    glow: () => st.had('glow') ?? sprite('glow', BOX.glow, (g) => glow(g, 0, 0, BOX.glow.x1, '255,255,255', 1), 2),
    shadow: () => st.had('shadow') ?? sprite('shadow', BOX.shadow, (g) => shadow(g, 0, 0, R)),
    torso: (color: string) => st.had(K.torso(color)) ?? sprite(K.torso(color), BOX.torso, (g) => cousinTorso(g, R, color)),
    eyeWhite: () => st.had('eyeW') ?? sprite('eyeW', BOX.eyeWhite, (g) => eyeWhite(g, 0, 0, R)),
    eyePupil: () => st.had('eyeP') ?? sprite('eyeP', BOX.eyePupil, (g) => eyePupil(g, 0, 0, R)),
    mouth: () => st.had('mouth') ?? sprite('mouth', BOX.mouth, (g) => cousinMouth(g, R)),
    sweat: () => st.had('sweat') ?? sprite('sweat', BOX.sweat, (g) => sweatDrop(g, 0, 0, R)),
    /** Hilder, standing with her feet at the origin. Not kept until her picture has loaded. */
    hilder: (color: string, angry: boolean) => {
      const key = K.hilder[angry ? 1 : 0](color);
      return st.had(key) ?? (hilderSprite(color, angry) ? sprite(key, BOX.hilder, (g) => void hilderPicture(g, color, angry)) : null);
    },
    sheet: (frame: number) => st.had(K.sheet[frame]) ?? sprite(K.sheet[frame], BOX.sheet, faint(GHOST_ALPHA, (g) => ghostSheet(g, R, (frame / GHOST_FRAMES) * GHOST_TURN_MS))),
    bobble: (color: string) => st.had(K.bobble(color)) ?? sprite(K.bobble(color), BOX.bobble, faint(GHOST_ALPHA, (g) => ghostBobble(g, R, color))),
    ghostEye: () => st.had('gEye') ?? sprite('gEye', BOX.ghostEye, faint(GHOST_ALPHA, (g) => ghostEye(g, 0, 0, R))),
    ghostMouth: () => st.had('gMouth') ?? sprite('gMouth', BOX.ghostMouth, faint(GHOST_ALPHA, (g) => ghostMouth(g, 0, 0, R))),
    pill: (there: boolean) => st.had(there ? 'pill|1' : 'pill|0') ?? sprite(there ? 'pill|1' : 'pill|0', BOX.pill, (g) => drawPill(g, 0, 0, 0, there)),
    star: () => st.had('star') ?? sprite('star', BOX.star, (g) => pillStar(g, 0, 0, STAR_R)),
    dizzy: () => st.had('dizzy') ?? sprite('dizzy', BOX.dizzy, dizzyStar),
    goo: () => st.had('goo') ?? sprite('goo', BOX.square, (g) => gooPool(g, 0, 0)),
    spikes: (state: number) => st.had(K.spikes[state]) ?? sprite(K.spikes[state], BOX.square, (g) => drawSpikes(g, 0, 0, state)),
    creak: () => st.had('creak') ?? sprite('creak', BOX.square, (g) => drawCreak(g, 0, 0)),
    task: (done: boolean) =>
      st.had(done ? 'task|1' : 'task|0') ??
      sprite(done ? 'task|1' : 'task|0', BOX.task, (g) => {
        taskBox(g, done);
        if (!done) taskTrack(g);
      }),
    handle: () => st.had('handle') ?? sprite('handle', BOX.handle, (g) => taskHandle(g, 0)),
    door: (open: boolean) => st.had(open ? 'door|1' : 'door|0') ?? sprite(open ? 'door|1' : 'door|0', BOX.door, (g) => exitDoor(g, open)),
    doorGlow: () => st.had('doorGlow') ?? sprite('doorGlow', BOX.doorGlow, (g) => exitGlow(g, 1)),
    lantern: () => st.had('lantern') ?? sprite('lantern', BOX.lantern, (g) => lanternBody(g, 0, 0)),
    marker: (color: string, beast: boolean) => {
      const key = K.marker[beast ? 1 : 0](color);
      return st.had(key) ?? sprite(key, BOX.marker, faint(MARKER_ALPHA, (g) => drawMarker(g, 0, 0, color, beast)));
    },
    name: (text: string) => st.had(K.name(text)) ?? word(K.name(text), () => bakeLabel(text, '#f4ecd8', sc.view.want, sc.dpr * sc.view.want)),
    word: (text: string, px: number, ink: number, color: string) => word(`word|${text}|${px}|${color}`, () => bakeWord(text, px, ink, color, st.k)),
    /** The dark the corners of the screen fall away into, and the red that closes in when a Beast is near. */
    vignette: () => st.had('vignette') ?? sprite('vignette', VEIL_BOX, veil(VIGNETTE), 1),
    dread: () => st.had('dread') ?? sprite('dread', VEIL_BOX, veil(DREAD), 1),
    /** A lamp's colours from its middle (left) to as far as it shines (right). Its own gradient starts a little way out from the middle. */
    lampRamp: (look: LampLook) =>
      sprite(`ramp|${look.warm}`, RAMP_BOX, ramp([[0, look.stops[0][1]], ...look.stops.map(([at, color]): [number, string] => [(LAMP_CORE + at * (SIGHT_R - LAMP_CORE)) / SIGHT_R, color])]), 1),
    /** The warmth a lamp adds: strongest at its middle, gone by `WARM_REACH` of the way out. */
    warmRamp: () => st.had('ramp|warm') ?? sprite('ramp|warm', RAMP_BOX, ramp([[0, 'rgba(255,255,255,1)'], [WARM_REACH, 'rgba(255,255,255,0)']]), 1),
  };

  // ---- putting things on the screen (the shapes themselves are the stage's)

  /** A soft round light added to what is there: `glow()` under `lighter`. */
  function addGlow(x: number, y: number, r: number, rgb: string, a: number): void {
    const k = colorOf(rgb);
    putTinted(S.glow(), x, y, r / BOX.glow.x1, k[0] * a, k[1] * a, k[2] * a, 0);
  }

  /**
   * Everything in sight as a fan of triangles from where we stand, coloured along each ray from
   * the left of `strip` (where we stand) to its right (as far as a lamp `reach` far shines), and
   * multiplied by a premultiplied colour. `soft` is how far past the outline it fades out, so the
   * cut has no stair to it.
   */
  function fan(strip: Sprite | null, reach: number, soft: number, r: number, g: number, b: number, a: number): void {
    if (!strip) return;
    const size = st.atlas.size;
    // (inside the pixel of nothing at each end, and along the middle of its two rows)
    fanInto(st.batch, sc.eye.x, sc.eye.y, sc.rays, reach, soft, (strip.at.x + 1.5) / size, (strip.at.x + strip.at.w - 1.5) / size, (strip.at.y + strip.at.h / 2) / size, r, g, b, a);
  }

  // ---- the things in the house

  /** Every square with a trap on it, a row at a time: found once, not looked for among all the house's squares every frame. */
  const trapSquares: number[] = [];
  map.kind.forEach((kind, i) => {
    if (kind === T_GOO || kind === T_SPIKE || kind === T_CREAK) trapSquares.push(i);
  });

  function traps(): void {
    for (const i of trapSquares) {
      const col = i % map.cols;
      const r = (i - col) / map.cols;
      const x = col * TILE;
      const y = r * TILE;
      if (x + TILE < sc.x0 || x > sc.x1 || y + TILE < sc.y0 || y > sc.y1) continue;
      const kind = map.kind[i];
      if (kind === T_GOO) {
        put(S.goo(), x, y);
        for (let n = 0; n < 3; n++) {
          gooBlob(n, col, r, sc.now, spot);
          disc(x + spot[0], y + spot[1], spot[2], GOO_BLOB, 1);
        }
      } else if (kind === T_SPIKE) {
        const state = spikesAt(sc.timeMs, col, r);
        put(S.spikes(state === SPIKES_UP || state === SPIKES_WARN ? state : 0), x, y);
      } else put(S.creak(), x, y);
    }
  }

  function chores(): void {
    for (const t of sc.tasks) {
      const done = t.progress >= 100;
      put(S.task(done), t.x, t.y);
      if (done) continue;
      putThrough(m.identity().translate(t.x, t.y).rotate(taskAngle(sc.now, t.busy)), S.handle(), 0, 0);
      ring(t.x, t.y, TASK_RING.r, TASK_RING.w, TASK_RING.color, 1, -Math.PI / 2, -Math.PI / 2 + (t.progress / 100) * Math.PI * 2);
    }
    for (const e of sc.exits) {
      if (e.open) {
        put(S.doorGlow(), e.x, e.y, 1, exitGlowA(sc.now));
        if (sc.lively && sc.trim) for (let i = 0; i < EXIT_RAYS.n; i++) {
          const a = exitRayAngle(i, sc.now);
          st.beam(e.x, e.y, e.x + Math.cos(a) * EXIT_RAYS.long, e.y + Math.sin(a) * EXIT_RAYS.long, EXIT_RAYS.w, EXIT_RAYS.color, EXIT_RAYS.a);
        }
      }
      put(S.door(e.open), e.x, e.y);
    }
  }

  /** Mist in the night outside. Nothing is ever out there, and it says nothing of who is in here. */
  function fog(): void {
    if (!sc.lively || !sc.trim) return;
    fogSpots(map).forEach((f, i) => {
      if (f.x < sc.x0 - FOG.r || f.x > sc.x1 + FOG.r || f.y < sc.y0 - FOG.r || f.y > sc.y1 + FOG.r) return;
      fogDrift(i, sc.now, spot);
      addGlow(f.x + spot[0], f.y + spot[1], FOG.r, FOG.rgb, FOG.a * spot[2]);
    });
  }

  function pills(): void {
    const { now, lively, trim } = sc;
    for (let i = 0; i < map.pills.length; i++) {
      const p = map.pills[i];
      const there = ((sc.pills >> i) & 1) === 1;
      if (there && lively && trim && p.x > sc.x0 - 40 && p.x < sc.x1 + 40 && p.y > sc.y0 - 40 && p.y < sc.y1 + 40) {
        addGlow(p.x, p.y, PILL_GLOW_R, PILL_GLOW, pillGlowA(now, i));
        for (let k = 0; k < 2; k++) {
          pillStarAt(p.x, p.y, now, i, k, spot);
          put(S.star(), spot[0], spot[1], spot[2] / STAR_R);
        }
      }
      put(S.pill(there), p.x, p.y + (there ? pillBob(p.x, now) : 0));
    }
  }

  function cousin(x: number, y: number, color: string, facing: number, flags: number, walk: number, alpha: number): void {
    const lx = Math.cos(facing);
    const ly = Math.sin(facing);
    const scare = (flags >> F_SCARE_SHIFT) & SCARE_MAX;
    putThrough(outer, S.shadow(), x, y, alpha);
    const p = cousinPose(x, y, facing, flags, sc.now, walk);
    m.copy(outer).translate(p.x, p.y);
    if (p.hop) m.translate(0, R).scale(p.squash, 1 / p.squash).rotate(p.lean).translate(0, -R);
    putThrough(m, S.torso(color), 0, 0, alpha);
    for (let side = -1; side <= 1; side += 2) {
      const ex = eyeX(R, side, lx);
      const ey = eyeY(R, ly);
      putThrough(m, S.eyeWhite(), ex, ey, alpha);
      putThrough(m, S.eyePupil(), ex + lx * R * 0.12, ey + ly * R * 0.12, alpha);
    }
    if (scare) {
      putThrough(m, S.mouth(), 0, 0, alpha);
      for (let i = 0; i < scare - 1; i++) putThrough(m, S.sweat(), sweatX(R, i), sweatY(R, i, sc.now), alpha);
    }
  }

  function beast(x: number, y: number, color: string, facing: number, flags: number, alpha: number): void {
    const fast = (flags & (F_BOOST | F_DASH)) !== 0;
    const q = BEAST_R / R;
    putThrough(m.copy(outer).translate(x, y + 8).scale(q, q), S.shadow(), 0, 0, alpha);
    if (fast) {
      const streak = beastStreakColor(flags);
      beastStreaks(x, y, facing, (x0, y0, x1, y1) => line(outer, x0, y0, x1, y1, BEAST_STREAK_W, streak, alpha));
    }
    // standing on her feet: leaning the way she is going, a waddle, and bigger in a dash
    m.copy(outer).translate(x, y + HILDER_AT.feet).rotate(beastTilt(facing, sc.now));
    if (flags & F_DASH) m.scale(1.12, 1.12);
    putThrough(m, S.hilder(color, fast), 0, 0, flags & (F_HELD | F_CONVERT | F_WINDED) ? alpha * 0.75 : alpha);
  }

  function ghost(x: number, y: number, color: string, facing: number, alpha: number): void {
    const lx = Math.cos(facing);
    const ly = Math.sin(facing);
    const now = sc.now;
    m.copy(outer).translate(x, y + ghostBob(x, now));
    const frame = Math.floor((now % GHOST_TURN_MS) / (GHOST_TURN_MS / GHOST_FRAMES)) % GHOST_FRAMES;
    putThrough(m, S.sheet(frame), 0, 0, alpha);
    putThrough(m, S.bobble(color), 0, 0, alpha);
    for (let side = -1; side <= 1; side += 2) putThrough(m, S.ghostEye(), ghostEyeX(R, side, lx), ghostEyeY(R, ly), alpha);
    putThrough(m, S.ghostMouth(), ghostMouthX(R, lx), ghostMouthY(R, ly), alpha);
  }

  /** Whichever the flags say this body is, as `drawBody` has it. */
  function one(x: number, y: number, color: string, facing: number, flags: number, walk: number, alpha: number): void {
    const kind = bodyKind(flags, sc.now);
    if (kind === 'ghost') ghost(x, y, color, facing, alpha);
    else if (kind === 'beast') beast(x, y, color, facing, flags, alpha);
    else cousin(x, y, color, facing, flags & ~F_BOOST, walk, alpha);
  }

  function body(b: SceneBody): void {
    const { big, now } = sc;
    outer.identity();
    if (big !== 1) outer.translate(b.x, b.y).scale(big, big).translate(-b.x, -b.y);
    // at a boost or a dash: where they were a moment ago, fading
    for (const was of b.after) one(was.x, was.y, b.color, was.facing, was.flags, -1, was.alpha);
    one(b.x, b.y, b.color, b.facing, b.flags, b.walk, 1);
    // the lamp we see by: a Cousin carries one, a Beast has her ears
    if (sc.lit && b.self && !(b.flags & (F_BEAST | F_CONVERT))) {
      const lx = lanternX(b.x, b.facing);
      const ly = lanternY(b.y, b.facing);
      putThrough(outer, S.lantern(), lx, ly);
      addGlow(outer.x(lx, ly), outer.y(lx, ly), lanternGlowR(now) * big, LANTERN_GLOW, LANTERN_GLOW_A);
    }
    if (!b.self) put(S.name(b.name), b.x, b.y - 26 * big - (b.flags & F_BEAST ? 14 * big : 0));
  }

  /**
   * That a Beast is winded, over the dark, so it is as plain at the end of the lamp's reach as under
   * it. Only for a body that is drawn at all. (The stars stand still for whoever asked for less motion.)
   */
  function winded(b: SceneBody): void {
    const { big, now, lively } = sc;
    ring(b.x, b.y, WINDED_RING.r * big, (WINDED_RING.w + 3) * big, WINDED_RING.track, 1);
    ring(b.x, b.y, WINDED_RING.r * big, WINDED_RING.w * big, WINDED_RING.color, 1, -Math.PI / 2, -Math.PI / 2 + b.winded * Math.PI * 2);
    outer.identity().translate(b.x, b.y).scale(big, big);
    for (let i = 0; i < DIZZY.n; i++) {
      dizzyStarAt(0, 0, lively ? now : 0, i, spot);
      putThrough(m.copy(outer).translate(spot[0], spot[1]).scale(spot[2], spot[2]), S.dizzy(), 0, 0);
    }
  }

  /** That no ghost can bump her just now: drawn like that, over the dark, and only for a body that is drawn at all. */
  function steady(b: SceneBody): void {
    const { big, now, lively } = sc;
    const a = lively ? steadyAlpha(now) : 1;
    ring(b.x, b.y, STEADY_RING.r * big, STEADY_RING.glow * big, STEADY_RING.color, a * 0.3);
    ring(b.x, b.y, STEADY_RING.r * big, STEADY_RING.w * big, STEADY_RING.color, a);
  }

  /** Dust, drops, sparks and rings: only what is wholly in sight, or a Beast round the corner would give herself away. */
  function parts(): void {
    const { eye, rays, lit } = sc;
    for (const p of sc.parts) {
      const t = p.t / p.life;
      if (p.kind === 'dust') {
        const r = p.size * (0.7 + t * 1.3);
        if (!lit || inSight(p.x, p.y, eye.x, eye.y, rays, r)) disc(p.x, p.y, r, '#e8dcc8', 0.4 * (1 - t));
      } else if (p.kind === 'goo') {
        if (!lit || inSight(p.x, p.y, eye.x, eye.y, rays, p.size)) disc(p.x, p.y, p.size, p.color, 1 - t);
      } else if (p.kind === 'spark') {
        const ex = p.x - p.vx * 0.06;
        const ey = p.y - p.vy * 0.06;
        if (!lit || (inSight(p.x, p.y, eye.x, eye.y, rays, p.size) && inSight(ex, ey, eye.x, eye.y, rays, p.size))) line(null, p.x, p.y, ex, ey, p.size, p.color, 1 - t);
      } else {
        const r = p.size * (0.4 + t * 2.2);
        const w = 2.5 * (1 - t) + 0.5;
        if (!lit || inSight(p.x, p.y, eye.x, eye.y, rays, r + w)) ring(p.x, p.y, r, w, p.color, 1 - t);
      }
    }
  }

  // ---- the dark

  /** How much smaller than the screen the lightmap is painted (a quarter, or an eighth when the machine is struggling), and its size. */
  const lightSize = (): { small: number; w: number; h: number } => {
    const small = sc.trim ? 0.25 : 0.125;
    return { small, w: Math.ceil(sc.view.cw * small), h: Math.ceil(sc.view.ch * small) };
  };

  /**
   * Paint the lightmap: moonlight everywhere, our lamp as far as we can see, and the lesser lights
   * added. Done before anything goes to the screen (see `target.ts`).
   */
  function paintLight(): void {
    const batch = st.batch;
    const { view, now, lively, trim } = sc;
    const { small, w, h } = lightSize();
    sizeTarget(gl, c.light, w, h);
    drawInto(gl, c.light);
    const amb = colorOf(AMBIENT);
    gl.clearColor(amb[0], amb[1], amb[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const k = small * view.scale;
    batch.begin(clipTransform(k, small * (view.cw / 2 + view.sx) - view.x * k, small * (view.ch / 2 + view.sy) - view.y * k, w, h));
    batch.texture(st.atlas.texture());
    // (a pixel of the lightmap of softness at the cut: it is drawn four times as big)
    fan(S.lampRamp(sc.lamp), lampRadius(SIGHT_R, now, lively && trim), 1 / k, 1, 1, 1, 1);
    for (const e of sc.glows) addGlow(e.x, e.y, e.r, e.rgb, e.a);
    // the dark corners of the screen are a dimming like any other: in the lightmap they cost nothing
    batch.begin(clipTransform(1, 0, 0, w, h));
    batch.texture(st.atlas.texture());
    cover(S.vignette(), view.cw * small, view.ch * small, 1);
    batch.flush();
    drawInto(gl, null);
  }

  /** Lay the lightmap over the picture, then the warmth of the lamp itself and the dust in its light. */
  function layLight(world: [number, number, number, number]): void {
    const batch = st.batch;
    const { dpr, eye, now, lively, trim } = sc;
    const { small, w, h } = lightSize();
    batch.begin(clipTransform(1, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight));
    batch.multiply(true);
    batch.texture(c.light.tex);
    // stretched by exactly how much smaller it was drawn
    const qw = (w / small) * dpr;
    const qh = (h / small) * dpr;
    batch.quad4(0, 0, qw, 0, qw, qh, 0, qh, 0, 1, 1, 0, 1, 1, 1, 1);
    batch.multiply(false);
    batch.begin(world);
    batch.texture(st.atlas.texture());
    // the warmth and the dust are the first to go when the machine is struggling
    if (!trim) return;
    const warm = colorOf(sc.lamp.warm);
    fan(S.warmRamp(), lampRadius(SIGHT_R, now, lively), 1 / (dpr * sc.view.scale), warm[0] * WARM_ALPHA, warm[1] * WARM_ALPHA, warm[2] * WARM_ALPHA, 0);
    if (!lively) return;
    const dot = st.white();
    if (!dot) return;
    const mote = colorOf(MOTE_RGB);
    const u = dot[0];
    const v = dot[1];
    for (let i = 0; i < MOTE_COUNT; i++) {
      moteAt(i, now, eye.x, eye.y, SIGHT_R, spot);
      const a = spot[2] * MOTE_ALPHA;
      if (a <= 0 || !inSight(spot[0] + MOTE_SIZE / 2, spot[1] + MOTE_SIZE / 2, eye.x, eye.y, sc.rays, MOTE_SIZE)) continue;
      batch.quad4(spot[0], spot[1], spot[0] + MOTE_SIZE, spot[1], spot[0] + MOTE_SIZE, spot[1] + MOTE_SIZE, spot[0], spot[1] + MOTE_SIZE, u, v, u, v, mote[0] * a, mote[1] * a, mote[2] * a, 0);
    }
  }

  /**
   * What lies over the whole screen: the dark corners (where there is no lightmap to carry them;
   * a struggling machine goes without) and, when a Beast is near, the red closing in.
   */
  function veils(w: number, h: number): void {
    const batch = st.batch;
    const corners = !sc.lit && sc.trim;
    if (!corners && sc.dread <= 0) return;
    batch.begin(clipTransform(1, 0, 0, w, h));
    batch.texture(st.atlas.texture());
    if (corners) cover(S.vignette(), w, h, 1);
    if (sc.dread <= 0) return;
    cover(S.dread(), w, h, sc.dread);
    const dot = st.white();
    if (!dot) return;
    const u = dot[0];
    const v = dot[1];
    const k = colorOf(DREAD_EDGE.rgb);
    const a = DREAD_EDGE.a * sc.dread;
    const d = DREAD_EDGE.reach * sc.dpr;
    /** A strip from the edge `(x0,y0)-(x1,y1)` in to `(x2,y2)-(x3,y3)`: red at the edge, nothing by the time it is in. */
    const strip = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): void => {
      batch.corner(x0, y0, u, v, k[0] * a, k[1] * a, k[2] * a, a);
      batch.corner(x1, y1, u, v, k[0] * a, k[1] * a, k[2] * a, a);
      batch.corner(x2, y2, u, v, 0, 0, 0, 0);
      batch.corner(x3, y3, u, v, 0, 0, 0, 0);
    };
    strip(0, 0, w, 0, w, d, 0, d);
    strip(w, h, 0, h, 0, h - d, w, h - d);
    strip(0, h, 0, 0, d, 0, d, h);
    strip(w, 0, w, h, w - d, h, w - d, 0);
  }

  return {
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws`,
    baked() {
      const small = st.baked();
      const line = bakedLine(houseMs, small.n, small.ms);
      houseMs = 0;
      return line;
    },
    stale() {
      if (c.house && !gl.isContextLost()) gl.deleteTexture(c.house.tex);
      c.house = null;
      st.stale();
    },
    draw(scene) {
      if (st.lost()) return;
      sc = scene;
      const batch = st.batch;
      const { view, dpr, now, lit, eye } = sc;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      // (by where the camera is going, not where it is: it thumps with the heart, and nothing is baked twice for that)
      const px = view.want * dpr;

      // the sprites are baked as sharp as the biggest thing drawn from them is on this screen
      st.frame(Math.min(4, Math.ceil(px * sc.big * 4) / 4), dpr * view.scale);

      if (lit) paintLight();

      const k = dpr * view.scale;
      const world = clipTransform(k, dpr * (view.cw / 2 + view.sx) - view.x * k, dpr * (view.ch / 2 + view.sy) - view.y * k, w, h);
      gl.viewport(0, 0, w, h);
      gl.clearColor(NIGHT_RGB[0], NIGHT_RGB[1], NIGHT_RGB[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      batch.begin(world);
      batch.blend(false);
      batch.texture(house(px));
      batch.quad4(0, 0, map.w, 0, map.w, map.h, 0, map.h, 0, 0, 1, 1, 1, 1, 1, 1);
      batch.blend(true);
      batch.texture(st.atlas.texture());

      traps();
      chores();
      pills();
      // everybody but us throws a shadow away from our light
      if (lit) for (const b of sc.shown) if (!b.self && !(b.flags & F_GHOST)) st.flat(castShadowQuad(eye.x, eye.y, b.x, b.y, (b.flags & F_BEAST) !== 0, scratch), 'rgba(0,0,0,0.3)');
      for (const b of sc.shown) body(b);
      parts();

      // the dark: we see by our own light, as far as our eyes reach and no further; the rest is moonlight
      if (lit) {
        layLight(world);
        fog();
        // our own side is always sent, wall or no wall: those out of sight are drawn over the dark, as markers
        for (const b of sc.unseen) {
          put(S.marker(b.color, (b.flags & F_BEAST) !== 0), b.x, b.y);
          put(S.name(b.name), b.x, b.y - 13, 1, MARKER_ALPHA);
        }
      }

      for (const b of sc.shown) {
        if (b.flags & F_STEADY) steady(b);
        if (b.winded > 0) winded(b);
      }
      // a Beast has just come into sight of us, a Cousin: an ! over our head
      if (sc.alert >= 0) {
        const pop = alertPop(sc.alert);
        putThrough(m.identity().translate(eye.x, eye.y - ALERT.up).scale(pop, pop), S.word(ALERT.text, ALERT.px, ALERT.ink, ALERT.color), 0, 0, alertAlpha(sc.alert));
      }
      // what a Beast heard: rings that spread and fade
      for (const n of sc.noises) {
        const t = (now - n.at) / NOISE_SHOW_MS;
        for (let i = 0; i < noiseRings(n.k); i++) ring(n.x, n.y, noiseRingR(now, i), NOISE.w, NOISE.rgb, NOISE.a * (1 - t));
      }
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT.ms;
        put(S.word(f.text, FLOAT.px, FLOAT.ink, f.color ?? FLOAT.color), f.x, f.y - t * FLOAT.rise, 1, 1 - t);
      }
      veils(w, h);

      calls = st.end();
    },
  };
}
