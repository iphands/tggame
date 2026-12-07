/**
 * The ring drawn by the GPU: the cheap version. The lobby's switch or `?gl=1` asks for it; the 2D
 * drawing (`render2d.ts`) is what everybody else gets, and what this falls back to.
 *
 * Why: an old engine (a TV's browser) software-paints a 2D canvas the size of the screen and
 * hands it over every frame. Here the screen is WebGL. The ring, the footprints, the sparks and
 * the words are drawn by the GPU from base's `gl/stage.ts`, by the numbers in `art.ts`.
 *
 * The bodies, the bumpers, the power-ups and the going-out sequences are not: they are free-form
 * drawing, a new shape every frame, and splitting them into baked parts is a big job. So for now
 * they are still drawn by the very same 2D code, each into a small square of one hidden sheet,
 * and the sheet is handed to the GPU once a frame and its squares laid out as quads. The falls
 * go on a half-size picture of the whole screen, and only while somebody is falling. Whether a
 * slow screen can afford that small canvas where it could not afford the big one is what this
 * version is here to find out.
 */
import { ShelfPacker } from '@tggame/base/client/gl/atlas';
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { about, theStage } from '@tggame/base/client/gl/stage';
import { textureBlank, textureFrom, texturePut } from '@tggame/base/client/gl/texture';
import { bakeText } from '@tggame/base/client/label';
import { BUMPER_R, PRINT_FADE_MS, PUFF_FADE_MS } from '../../../shared/src/constants';
import { EARTH, INK, PRINT_LOOK, PUFF_LOOK, arenaLook, clayFill, drawBody, drawBumper, drawPower, drawSelfRim } from '../art';
import { FLOAT, FLOAT_MS, NAME, NAME_UP, SPARK_MS, YOU_BOX, YOU_UP, drawYou, floatAlpha, floatX, floatY, sparkFly, sparkR, type Renderer, type Scene } from '../scene';

/** The sheet the bodies are drawn on each frame: how wide (and how tall it may grow), in pixels. */
const SHEET = 2048;
/** No square of it is drawn sharper than this many pixels to the world unit. */
const SHEET_SHARP = 2;
/** The clay is baked for a ring this big (it is smooth: any ring is drawn from it). */
const CLAY_R = 64;
/** Half the side of the square a body, a bumper or a power-up is drawn in, in world units: all of it, its shadow and its rings. */
const bodyHalf = (r: number): number => r * 1.6 + 16;
const BUMPER_HALF = BUMPER_R + 44;
const POWER_HALF = 32;

/** What of ours is on the GPU, kept from round to round with the page's stage. */
let sheetTex: WebGLTexture | null = null;
let fallsTex: { tex: WebGLTexture; w: number; h: number } | null = null;
let watched = false;

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(anyGpu = false): boolean {
  const st = theStage(anyGpu);
  return !!st && !st.lost();
}

/** A square of the sheet, and the square of the world that is drawn in it. */
type Tile = { x: number; y: number; side: number; wx: number; wy: number; half: number };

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
      sheetTex = null;
      fallsTex = null;
    });
  }
  let calls = 0;
  let sc: Scene;
  const earth = colorOf(EARTH);
  const sheet = document.createElement('canvas');
  sheet.width = SHEET;
  sheet.height = 64;
  const pen = sheet.getContext('2d')!;
  const packer = new ShelfPacker(SHEET, 1);
  const tiles: Tile[] = [];
  let tileN = 0;
  const falls = document.createElement('canvas');
  const fallsPen = falls.getContext('2d')!;
  const q = [0, 0, 0, 0, 0, 0, 0, 0];
  const names = new Map<string, string>();
  const floats = new Map<string, string>();
  const keyOf = (made: Map<string, string>, head: string, text: string): string => {
    let key = made.get(text);
    if (key === undefined) made.set(text, (key = `${head}|${text}`));
    return key;
  };

  const S = {
    /** The clay of a ring of radius `CLAY_R`, filling a square: a circle is cut from it, at any size. */
    clay: () =>
      st.had('clay') ??
      st.sprite(
        'clay',
        about(CLAY_R),
        (g) => {
          g.fillStyle = clayFill(g, CLAY_R);
          g.fillRect(-CLAY_R - 1, -CLAY_R - 1, CLAY_R * 2 + 2, CLAY_R * 2 + 2);
        },
        1,
      ),
    // (words and the tag are in CSS pixels, baked as sharp as the screen)
    name: (text: string) => st.had(keyOf(names, 'name', text)) ?? st.word(keyOf(names, 'name', text), () => bakeText(text, NAME, sc.dpr)),
    float: (text: string) => st.had(keyOf(floats, 'float', text)) ?? st.word(keyOf(floats, 'float', text), () => bakeText(text, FLOAT, sc.dpr)),
    you: () => st.had('you') ?? st.sprite('you', YOU_BOX, drawYou, sc.dpr),
  };

  /** A square of the sheet for the world about `(wx, wy)`, `half` either way, `k` pixels to the world unit. With no room left it has no side, and nothing is drawn for it. */
  function tile(wx: number, wy: number, half: number, k: number): void {
    const side = Math.ceil(half * 2 * k);
    const at = packer.place(side, side);
    const t = (tiles[tileN] ??= { x: 0, y: 0, side: 0, wx: 0, wy: 0, half: 0 });
    tileN += 1;
    t.x = at ? at.x : 0;
    t.y = at ? at.y : 0;
    t.side = at ? side : 0;
    t.wx = wx;
    t.wy = wy;
    t.half = half;
  }

  /** Lay a square of the sheet on the world where what is drawn in it belongs. */
  function lay(t: Tile): void {
    if (!t.side) return;
    const { batch } = st;
    batch.quad4(t.wx - t.half, t.wy - t.half, t.wx + t.half, t.wy - t.half, t.wx + t.half, t.wy + t.half, t.wx - t.half, t.wy + t.half, t.x / SHEET, t.y / SHEET, (t.x + t.side) / SHEET, (t.y + t.side) / SHEET, 1, 1, 1, 1);
  }

  /**
   * Draw the bumpers, the power-ups and the bodies on the sheet with the 2D drawing's own code,
   * each in a square of its own, and hand the sheet to the GPU. `k`: pixels to the world unit.
   */
  function drawSheet(k: number): void {
    const { now } = sc;
    packer.reset();
    tileN = 0;
    for (const b of sc.bumpers) tile(b.x, b.y, BUMPER_HALF, k);
    for (const p of sc.powers) tile(p.x, p.y, POWER_HALF, k);
    for (const o of sc.bodies) tile(o.x, o.y, bodyHalf(o.r), k);
    let tall = 64;
    for (let i = 0; i < tileN; i++) tall = Math.max(tall, tiles[i].y + tiles[i].side + 1);
    // (as tall as it needs to be and no taller, in steps: every pixel of it is handed over every frame)
    tall = Math.min(SHEET, Math.ceil(tall / 64) * 64);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    if (sheet.height !== tall) sheet.height = tall;
    else pen.clearRect(0, 0, SHEET, tall);

    let i = 0;
    /** Draw in the next square: the world as it is, moved and scaled so that the square's own patch of it lands there, and nothing outside. */
    const into = (paint: () => void): void => {
      const t = tiles[i++];
      if (!t.side) return;
      pen.save();
      pen.beginPath();
      pen.rect(t.x, t.y, t.side, t.side);
      pen.clip();
      pen.setTransform(k, 0, 0, k, t.x + t.side / 2 - t.wx * k, t.y + t.side / 2 - t.wy * k);
      paint();
      pen.restore();
    };
    for (const b of sc.bumpers) into(() => drawBumper(pen, b.x, b.y, BUMPER_R, now, b.age, b.hitAge));
    for (const p of sc.powers) into(() => drawPower(pen, p.kind, p.x, p.y, now, p.age));
    for (const o of sc.bodies) {
      into(() => {
        drawBody(pen, o.x, o.y, o.r, o.color, o.flags, o.fdx, o.fdy, now, o.pulse);
        if (o.self) drawSelfRim(pen, o.x, o.y, o.r, now);
      });
    }
    sheetTex ??= textureBlank(gl, SHEET, SHEET);
    texturePut(gl, sheetTex, 0, 0, sheet);
  }

  /** The falls, on a half-size picture of the whole screen: only while somebody is falling. */
  function drawFalls(w: number, h: number): WebGLTexture | null {
    if (!sc.outs.length) return null;
    const { view, dpr } = sc;
    const fw = Math.ceil(w / 2);
    const fh = Math.ceil(h / 2);
    fallsPen.setTransform(1, 0, 0, 1, 0, 0);
    if (falls.width !== fw || falls.height !== fh) {
      falls.width = fw;
      falls.height = fh;
    } else fallsPen.clearRect(0, 0, fw, fh);
    const k = (view.scale * dpr) / 2;
    fallsPen.setTransform(k, 0, 0, k, (dpr * (view.cw / 2 + sc.shx)) / 2 - view.x * k, (dpr * (view.ch / 2 + sc.shy)) / 2 - view.y * k);
    for (const o of sc.outs) o.inst.draw(fallsPen, o.frame, o.t, o.color);
    if (fallsTex && (fallsTex.w !== fw || fallsTex.h !== fh)) {
      gl.deleteTexture(fallsTex.tex);
      fallsTex = null;
    }
    if (!fallsTex) fallsTex = { tex: textureFrom(gl, falls), w: fw, h: fh };
    else texturePut(gl, fallsTex.tex, 0, 0, falls);
    return fallsTex.tex;
  }

  return {
    kind: 'gl',
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws · sheet ${SHEET}×${sheet.height}`,
    stale() {
      st.stale();
    },
    draw(scene) {
      if (st.lost()) return;
      sc = scene;
      const { now, view, dpr } = sc;
      const { cw, ch, scale } = view;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const px = scale * dpr;
      const batch = st.batch;
      st.frame(Math.min(3, Math.ceil(px * 4) / 4), px);

      // the 2D drawing first: both pictures are on the GPU before anything is drawn from them
      drawSheet(Math.min(SHEET_SHARP, px));
      const fallen = drawFalls(w, h);

      gl.viewport(0, 0, w, h);
      gl.clearColor(earth[0], earth[1], earth[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // the camera jolts when something lands
      const world = clipTransform(px, dpr * (cw / 2 + sc.shx) - view.x * px, dpr * (ch / 2 + sc.shy) - view.y * px, w, h);
      const screen = clipTransform(dpr, 0, 0, w, h);
      batch.begin(world);
      batch.texture(st.atlas.texture());

      // the ring: its shadow, the straw rim, the clay, the starting lines, the warning as it closes
      const a = arenaLook(now, sc.ringR);
      const { cx, cy } = a;
      st.circle(cx + a.shadow.dx, cy + a.shadow.dy, a.shadow.r, a.shadow.color, 1);
      st.circle(cx, cy, a.rim.r + a.rim.line / 2, INK, 1);
      st.circle(cx, cy, a.rim.r - a.rim.line / 2, a.rim.color, 1);
      st.circle(cx, cy, a.clay.r + a.clay.line / 2, INK, 1);
      st.circle(cx, cy, a.clay.r - a.clay.line / 2, '#fff', 1, S.clay(), a.clay.r);
      for (const y of a.lines.y) {
        q[0] = cx + a.lines.x;
        q[1] = cy + y;
        q[2] = cx + a.lines.x + a.lines.w;
        q[3] = cy + y;
        q[4] = cx + a.lines.x + a.lines.w;
        q[5] = cy + y + a.lines.h;
        q[6] = cx + a.lines.x;
        q[7] = cy + y + a.lines.h;
        st.flat(q, a.lines.color);
      }
      if (a.warn) st.dashRing(cx, cy, a.warn.r, a.warn.w, a.warn.color, 1, a.warn.dash, a.warn.gap, a.warn.offset);

      // the clay remembers: prints under every body's feet, dust off a hard drive
      for (const p of sc.prints) {
        const t = (now - p.at) / PRINT_FADE_MS;
        if (t < 1) st.oval(p.x, p.y, PRINT_LOOK.rx, PRINT_LOOK.ry, PRINT_LOOK.color, (1 - t) * PRINT_LOOK.alpha);
      }
      for (const p of sc.puffs) {
        const t = (now - p.at) / PUFF_FADE_MS;
        if (t < 1) st.circle(p.x, p.y - t * PUFF_LOOK.rise, p.r * (1 + t * PUFF_LOOK.swell), PUFF_LOOK.color, (1 - t) * PUFF_LOOK.alpha);
      }

      // the bumpers, the power-ups and the bodies, each from its square of the sheet
      if (sheetTex) {
        batch.texture(sheetTex);
        for (let i = 0; i < tileN; i++) lay(tiles[i]);
      }
      // the ones that went out, over them
      if (fallen) {
        batch.begin(screen);
        batch.texture(fallen);
        batch.quad4(0, 0, cw, 0, cw, ch, 0, ch, 0, 0, 1, 1, 1, 1, 1, 1);
        batch.begin(world);
      }
      batch.texture(st.atlas.texture());

      for (const s of sc.sparks) {
        const t = (now - s.at) / SPARK_MS;
        const x = s.x + s.vx * sparkFly(t);
        const y = s.y + s.vy * sparkFly(t);
        st.disc(x, y, sparkR(t) + 0.5, INK, 1 - t);
        st.disc(x, y, sparkR(t) - 0.5, s.color, 1 - t);
      }

      // everything below is drawn in screen pixels
      batch.begin(screen);
      batch.texture(st.atlas.texture());
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      for (const o of sc.bodies) {
        if (o.self) st.put(S.you(), sx(o.x), sy(o.y) - o.r * scale - YOU_UP);
        else st.put(S.name(o.name), sx(o.x), sy(o.y) - o.r * scale - NAME_UP);
      }
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT_MS;
        st.put(S.float(f.text), floatX(sx(f.x), cw), floatY(sy(f.y), ch, t), 1, floatAlpha(t));
      }
      calls = st.end();
    },
  };
}
