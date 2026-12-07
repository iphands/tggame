/**
 * The ring drawn by the GPU, the cheap version: the game's only drawing. A screen with no WebGL is
 * told it cannot show the game (`base/src/client/gl/guard.ts`).
 *
 * Why: an old engine (a TV's browser) software-paints a 2D canvas and hands it over every frame,
 * and that is what it cannot afford. Here the ring, the footprints, the sparks and the words are
 * drawn by the GPU from base's `gl/stage.ts`, by the numbers in `art.ts`; the bodies, the bumpers
 * and the power-ups are `art.ts`'s parts, each baked once into the stage's atlas and put where
 * `bodyLayout`, `bumperLook` and `powerLook` say, with the rings round them drawn as rings.
 *
 * The going-out sequences are not: each is free-form drawing, a new shape every frame. They go on
 * a half-size picture of the whole screen painted with 2D, and only while somebody is falling;
 * the heartbeat says what that costs (`falls … ms`).
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { about, theStage, type Box, type Sprite } from '@tggame/base/client/gl/stage';
import { textureFrom, texturePut } from '@tggame/base/client/gl/texture';
import { bakeText } from '@tggame/base/client/label';
import { BUMPER_R, PRINT_FADE_MS, PUFF_FADE_MS } from '../../../shared/src/constants';
import { BADGE_HALF, EARTH, INK, PART_BOX, PRINT_LOOK, PUFF_LOOK, arenaLook, bodyEye, bodyHead, bodyKnot, bodyLayout, bodyMouth, bodyRings, bodyTorso, bumperBody, bumperLook, clayFill, powerBadge, powerLook, selfRing, type BodyRing } from '../art';
import { FLOAT, FLOAT_MS, NAME, NAME_UP, SPARK_MS, YOU_BOX, YOU_UP, drawYou, floatAlpha, floatX, floatY, sparkFly, sparkR, type Renderer, type Scene, type SceneBody } from '../scene';

/** The clay is baked for a ring this big (it is smooth: any ring is drawn from it). */
const CLAY_R = 64;
/** How much of a fall's cost is kept from frame to frame, for the heartbeat. */
const FALLS_SMOOTH = 0.1;

/** A part's box in world units, from its box in units of the body's radius. */
const boxOf = (b: { x0: number; y0: number; x1: number; y1: number }, r: number): Box => ({ x0: b.x0 * r, y0: b.y0 * r, x1: b.x1 * r, y1: b.y1 * r });
/** The keys a body's parts are baked under, for one colour and size. */
type PartKeys = { torso: string; knot: string; head: string; eye: string; mouth: string };

/** What of ours is on the GPU, kept from round to round with the page's stage. */
let fallsTex: { tex: WebGLTexture; w: number; h: number } | null = null;
let watched = false;

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(): boolean {
  return !!theStage();
}

/** The renderer, or null where WebGL is not to be had. (A context that is away just now is waited for: nothing is drawn until it is back.) */
export function createGlRenderer(): Renderer | null {
  const got = theStage();
  if (!got) return null;
  const st = got;
  const { gl, canvas } = st;
  if (!watched) {
    watched = true;
    // a context that comes back has none of our textures
    st.onRefill(() => {
      fallsTex = null;
    });
  }
  let calls = 0;
  let sc: Scene;
  const earth = colorOf(EARTH);
  /** How long a frame's falls took to paint and hand over, smoothed; 0 until there has been one. */
  let fallsMs = 0;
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
    bumper: () => st.had('bumper') ?? st.sprite('bumper', about(BUMPER_R + 3), (g) => bumperBody(g, BUMPER_R)),
    badge: (kind: number) => st.had(`badge|${kind}`) ?? st.sprite(`badge|${kind}`, about(BADGE_HALF), (g) => powerBadge(g, kind)),
  };

  /** The keys of each colour's and size's parts, made once. */
  const keysMade = new Map<string, Map<number, PartKeys>>();
  function keysOf(color: string, r: number): PartKeys {
    let bySize = keysMade.get(color);
    if (!bySize) keysMade.set(color, (bySize = new Map()));
    let k = bySize.get(r);
    if (!k) bySize.set(r, (k = { torso: `torso|${color}|${r}`, knot: `knot|${color}|${r}`, head: `head|${color}|${r}`, eye: `eye|${r}`, mouth: `mouth|${r}` }));
    return k;
  }
  /** Bake a body's part under `key` (look with `st.had` first: that makes no painter for a part already baked). */
  const part = (key: string, box: { x0: number; y0: number; x1: number; y1: number }, r: number, paint: (g: CanvasRenderingContext2D) => void): Sprite | null => st.sprite(key, boxOf(box, r), paint);

  /** A ring round a body, as `art.ts` strokes it: a canvas's dashes have round caps, so each dash here is a cap longer. */
  function ring(x: number, y: number, g: BodyRing): void {
    if (!g.dash) st.ring(x, y, g.r, g.w, g.color, g.alpha);
    else st.dashRing(x, y, g.r, g.w, g.color, g.alpha, g.dash + g.w, Math.max(0.5, g.gap - g.w), g.offset + g.w / 2);
  }

  /** One body, from its parts, where `bodyLayout` puts them for the way it faces; then its rings. */
  function body(o: SceneBody): void {
    const { r, color } = o;
    const k = keysOf(color, r);
    const at = bodyLayout(r, o.fdx, o.fdy);
    st.put(st.had(k.torso) ?? part(k.torso, PART_BOX.torso, r, (g) => bodyTorso(g, r, color, 0, 0, 0, true)), o.x, o.y);
    st.put(st.had(k.knot) ?? part(k.knot, PART_BOX.knot, r, (g) => bodyKnot(g, r, color)), o.x + at.knotX, o.y);
    st.put(st.had(k.head) ?? part(k.head, PART_BOX.head, r, (g) => bodyHead(g, r, color)), o.x + at.hx, o.y + at.hy);
    const eye = st.had(k.eye) ?? part(k.eye, PART_BOX.eye, r, (g) => bodyEye(g, r));
    st.put(eye, o.x + at.eyes[0], o.y + at.eyes[1]);
    st.put(eye, o.x + at.eyes[2], o.y + at.eyes[3]);
    st.put(st.had(k.mouth) ?? part(k.mouth, PART_BOX.mouth, r, (g) => bodyMouth(g, r)), o.x + at.mouthX, o.y + at.mouthY);
    for (const g of bodyRings(r, o.flags, sc.now, o.pulse)) ring(o.x, o.y, g);
    if (o.self) ring(o.x, o.y, selfRing(r, sc.now));
  }

  /** The falls, on a half-size picture of the whole screen: only while somebody is falling. */
  function drawFalls(w: number, h: number): WebGLTexture | null {
    if (!sc.outs.length) return null;
    const t0 = performance.now();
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
    const took = performance.now() - t0;
    fallsMs = fallsMs ? fallsMs + (took - fallsMs) * FALLS_SMOOTH : took;
    return fallsTex.tex;
  }

  return {
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws${fallsMs ? ` · falls ${fallsMs.toFixed(1)} ms` : ''}`,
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

      // the 2D painting first: the falls are on the GPU before anything is drawn from them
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

      // the bumpers, the power-ups and the bodies (ours last), from their baked parts
      for (const b of sc.bumpers) {
        const look = bumperLook(b.x, BUMPER_R, now, b.age, b.hitAge);
        const sh = look.shadow;
        st.oval(b.x + sh.dx, b.y + sh.dy, sh.rx, sh.ry, sh.color, sh.alpha);
        st.put(S.bumper(), b.x, b.y, look.grow);
        const f = look.flash;
        if (f) {
          st.circle(b.x, b.y, f.r, f.color, f.alpha);
          st.ring(b.x, b.y, f.ring.r, f.ring.w, f.color, f.ring.alpha);
        }
      }
      for (const p of sc.powers) {
        const look = powerLook(p.x, now, p.age);
        const sh = look.shadow;
        st.oval(p.x + sh.dx, p.y + sh.dy, sh.rx, sh.ry, sh.color, sh.alpha);
        st.put(S.badge(p.kind), p.x, p.y + look.bob, look.grow);
      }
      for (const o of sc.bodies) body(o);
      // the ones that went out, over them
      if (fallen) {
        batch.begin(screen);
        batch.texture(fallen);
        batch.quad4(0, 0, cw, 0, cw, ch, 0, ch, 0, 0, 1, 1, 1, 1, 1, 1);
        batch.begin(world);
        batch.texture(st.atlas.texture());
      }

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
