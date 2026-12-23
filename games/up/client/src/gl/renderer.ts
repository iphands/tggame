/** The tower drawn by the GPU: the game's only drawing (`base/src/client/gl/guard.ts` says so where there is none). */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { Mat2d } from '@tggame/base/client/gl/mat';
import { theStage, type Sprite } from '@tggame/base/client/gl/stage';
import { bakeText, type Hand } from '@tggame/base/client/label';
import { BISCUIT, GLASS_IN, LASTS, metres } from '../../../shared/src/constants';
import { crumbled, ledgeH, ledgeX, thingDir, thingH, thingOn, thingWarns, thingX } from '../../../shared/src/tower';
import { C_BOX, C_LOAF, C_NAP, C_SOAKED, C_TOAST, C_TUNA, C_ZOOM } from '../../../shared/src/types';
import { CAT_BOX, CAT_SIZE, FRAMES, cat, type Pose } from '../art/cats';
import { INK, Pen, RIM, SUN, sticker, type Box } from '../art/pen';
import { SIGN_BOX, THINGS, bubble, bubbleBox, ledge, ledgeBox, ledgeKey, signpost, type ThingArt } from '../art/things';
import { ITEM_ART, MARK, NAME, type Renderer, type Scene, type SceneCat } from '../scene';
import { createSky } from './sky';

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export const glCan = (): boolean => !!theStage();

/** Pixels the atlas may give to the cats, all their poses together. The rest is for the tower. */
const CAT_PIXELS = 1_500_000;
const POSES = Object.keys(FRAMES) as Pose[];
const PICTURES = POSES.reduce((n, p) => n + FRAMES[p], 0);
/** New pictures of cats a frame: each takes some milliseconds. */
const BAKES = 2;
const RAINBOW = ['#ff5d73', '#ff9f43', '#ffd23f', '#3ddc97', '#4da3ff', '#b36bff'];

export function createGlRenderer(): Renderer | null {
  const got = theStage();
  if (!got) return null;
  const st = got;
  const { gl, canvas } = st;
  const m = new Mat2d();
  let calls = 0;
  let sharpest = 0;
  let catK = 1;
  let bakes = 0;

  const grown = (b: Box, by: number): Box => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by * 2 });
  /** A sticker, drawn at `size` times its own units and kept `k` pixels to the world unit. */
  function keep(key: string, box: Box, size: number, paint: (p: Pen) => void, k = st.k, plain = false): Sprite | null {
    const had = st.had(key);
    if (had !== undefined) return had;
    const b = grown(box, plain ? 0 : RIM + 2);
    return st.sprite(key, { x0: b.x0 * size, y0: b.y0 * size, x1: b.x1 * size, y1: b.y1 * size }, (g) => {
      g.scale(size, size);
      if (plain) paint(new Pen(g));
      else sticker(g, paint);
    }, k);
  }
  const word = (key: string, text: string, hand: Hand, dpr: number): Sprite | null => st.had(key) ?? st.word(key, () => bakeText(text, hand, dpr));

  /** A thing, `f` of the way through its little animation. */
  function art(name: ThingArt, size: number, f = 0, k = Math.min(st.k, 1.6)): Sprite | null {
    const T = THINGS[name];
    const i = Math.floor((((f % 1) + 1) % 1) * T.n);
    return keep(`${name}|${i}|${size}`, T.b, size, (p) => T.d(p, i / T.n), k);
  }
  const catKey = (c: SceneCat, pose: Pose, frame: number): string => `cat|${c.look}|${c.color}|${pose}|${frame}`;
  /** The picture of a cat as it is now, or while that is not drawn yet the nearest there is. */
  function catOf(c: SceneCat): Sprite | null {
    const key = catKey(c, c.pose, c.frame);
    const had = st.had(key);
    if (had !== undefined) return had;
    if (bakes < BAKES) {
      bakes++;
      return keep(key, CAT_BOX, CAT_SIZE, (p) => cat(p, c.look, c.color, c.pose, c.frame), catK);
    }
    for (const pose of [c.pose, 'idle', 'run', 'jump'] as const) for (let f = 0; f < FRAMES[pose]; f++) {
      const s = st.had(catKey(c, pose, f));
      if (s) return s;
    }
    return null;
  }
  /** With nothing else to draw afresh, get on with the poses that will be wanted. */
  function bakeAhead(cats: SceneCat[]): void {
    for (const c of cats) for (const pose of POSES) for (let f = 0; f < FRAMES[pose]; f++) {
      if (bakes >= BAKES) return;
      const key = catKey(c, pose, f);
      if (st.had(key) !== undefined) continue;
      bakes++;
      keep(key, CAT_BOX, CAT_SIZE, (p) => cat(p, c.look, c.color, pose, f), catK);
    }
  }

  const sky = createSky(st, (name, x, y, size, alpha = 1) => {
    const T = THINGS[name];
    st.put(keep(`far|${name}`, T.b, 1, (p) => T.d(p, 0), Math.min(st.k, 1), true), x, y, size, alpha);
  });

  function drawCat(c: SceneCat, now: number): void {
    const { flags } = c;
    const mid = 24;
    if (flags & C_TUNA) {
      st.putThrough(m.identity().translate(c.x, c.y - 14), art('tuna', 0.72, now / 90), 0, 0);
      st.putThrough(m.identity().translate(c.x, c.y - 28).scale(c.left ? -1 : 1, 1), catOf(c), 0, 0);
      return;
    }
    m.identity().translate(c.x, c.y);
    if (c.rot) m.translate(0, -mid).rotate(c.rot).translate(0, mid);
    m.scale((c.left ? -1 : 1) * (1 + c.squash), 1 - c.squash);
    if (flags & C_LOAF) m.scale(1.16, 1.16);
    if (flags & C_BOX) {
      // up out of the box, ears first
      st.putThrough(m.translate(0, -15 - 4 * Math.sin(now / 90)), catOf(c), 0, 0);
      st.put(art('mybox', 0.72), c.x, c.y);
      return;
    }
    if (flags & C_TOAST) st.putThrough(m, art('toast', 0.9), 0, -mid);
    if (flags & C_LOAF) st.ring(c.x, c.y - 20, 40 + Math.sin(now / 160) * 2, 3, '#ffe2a6', 0.8);
    st.putThrough(m, catOf(c), 0, 0, c.away ? 0.45 : 1);
    if (flags & C_SOAKED) for (let i = 0; i < 3; i++) {
      const t = (now / 520 + i / 3) % 1;
      st.oval(c.x - 14 + i * 14, c.y - 34 + t * 34, 2.4, 4, '#4db4ff', 1 - t);
    }
  }

  return {
    canvas,
    alive: () => st.alive(),
    stale: () => st.stale(),
    info: () => `${calls} calls · cats at ${catK.toFixed(2)}`,
    draw(sc: Scene) {
      if (st.lost()) return;
      const { view, dpr, now, deck, tick } = sc;
      const { cw, ch, scale } = view;
      const { tower } = deck;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      // (a canvas that grows and shrinks with how the frames go must not have everything drawn afresh each time)
      const want = Math.min(2.5, Math.ceil(scale * dpr * 4) / 4);
      if (want > sharpest || want < sharpest * 0.45) sharpest = want;
      st.frame(sharpest, scale * dpr);
      const area = (CAT_BOX.x1 - CAT_BOX.x0 + 20) * (CAT_BOX.y1 - CAT_BOX.y0 + 24) * CAT_SIZE * CAT_SIZE;
      const fits = Math.sqrt(CAT_PIXELS / (Math.max(3, sc.cats.length) * PICTURES * area));
      catK = Math.min(st.k, Math.max(0.6, Math.floor(fits * 10) / 10));
      bakes = 0;
      gl.viewport(0, 0, w, h);
      gl.clearColor(0.36, 0.31, 0.68, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const { batch } = st;
      batch.begin(clipTransform(scale * dpr, dpr * (cw / 2 - view.x * scale), dpr * (ch / 2 - view.y * scale), w, h));
      batch.texture(st.atlas.texture());
      const hw = cw / 2 / scale;
      const hh = ch / 2 / scale;
      const eye = { x: view.x, y: view.y, x0: view.x - hw, x1: view.x + hw, y0: view.y - hh, y1: view.y + hh };
      const { x0, x1, y0, y1 } = eye;
      const seen = (y: number, up = 90, down = 30): boolean => y - up < y1 && y + down > y0;

      sky.draw(tower, eye, now);
      sky.walls(tower, eye);

      // ---- the tower
      if (y1 > 0) {
        sky.rect(x0, 0, x1, y1, '#6b4a4a');
        sky.rect(x0, 0, x1, 16, '#8fbf6a');
        sky.rect(x0, -3, x1, 1, INK);
        for (let x = Math.floor(x0 / 60) * 60; x < x1; x += 60) st.poly(null, [x, 16, x + 60, 16, x + 30, 27], '#8fbf6a');
      }
      tower.floors.forEach((f, z) => {
        if (seen(-f, 120, 10)) st.put(keep(`sign|${z}`, SIGN_BOX, 0.95, (p) => signpost(p, z), Math.min(st.k, 1.6)), z ? 660 : 790, -f);
      });
      for (const r of deck.ropes) {
        const t = tick - r[3];
        if (t < -LASTS.unroll || t > LASTS.rope || !seen(-r[1], 20, r[1] - r[2])) continue;
        const end = r[1] - (r[1] - r[2]) * Math.min(1, (t + LASTS.unroll) / LASTS.unroll);
        const fade = Math.min(1, (LASTS.rope - t) / 60);
        let px = r[0];
        for (let y = -r[1]; y < -end; y += 16) {
          const nx = r[0] + Math.sin(y / 26 + now / 300) * 3.5;
          st.line(null, px, y, nx, Math.min(-end, y + 16.5), 8, INK, fade);
          st.line(null, px, y, nx, Math.min(-end, y + 16.5), 4.6, '#ff6b9d', fade);
          px = nx;
        }
        st.put(art('yarn', 0.55), px, -end + 6, 1, fade);
      }
      const ledgeK = Math.min(st.k, 1.4);
      tower.ledges.forEach((l, i) => {
        const y = -ledgeH(l, tick);
        if (l.kind === 'ground' || !seen(y, 20, 90) || crumbled(deck, i, tick)) return;
        let x = ledgeX(l, tick);
        const breaks = deck.crumbs.get(i);
        if (breaks !== undefined && tick < breaks) x += Math.sin(now / 14) * 3 * Math.min(1, 1 - (breaks - tick) / BISCUIT.holds + 0.3);
        if (l.moves) for (const rope of [x + 12, x + l.w - 12]) st.line(null, rope, Math.max(y0 - 5, l.moves.dy ? -1e5 : y - 210), rope, y, 3, INK, 0.55);
        st.put(keep(`ledge|${ledgeKey(l)}`, ledgeBox(l.w), 1, (p) => ledge(p, l), ledgeK, true), x, y);
        if (l.wet) st.put(art('wetfloor', 0.52), x + l.w - 34, y);
        if (l.kind === 'jean') for (let z = 0; z < 3; z++) {
          const t = (now / 2600 + z / 3) % 1;
          st.put(word(`z|${z}`, 'z', { ...MARK, size: 20 + z * 2 }, 2), x + l.w - 24 + t * 22, y - 8 - t * 46, 0.7 + t * 0.6, 1 - t);
        }
        if (l.box !== undefined && deck.boxes) st.put(art(i === sc.box ? 'mybox' : 'carton', 0.72), l.box, y);
        if (i === tower.goal && !sc.glass) st.put(art('glass', 0.8), l.x + l.w - GLASS_IN, y);
      });

      // ---- what is in the way
      for (const t of tower.things) {
        const y = -thingH(t, tick);
        const x = thingX(t, tick);
        if (!seen(y, t.kind === 'vent' ? t.reach + 40 : 120)) continue;
        const side = thingDir(t, tick);
        const on = thingOn(t, tick);
        if (t.kind === 'duck') st.putThrough(m.identity().translate(x, y).scale(side * 0.95, 0.95), art(t.zone === 2 ? 'moonduck' : 'duck', 0.66, now / 260), 0, 0);
        else if (t.kind === 'cucumber') st.putThrough(m.identity().translate(x, y).scale(1, 1 + Math.sin(now / 330 + t.h) * 0.04), art('cucumber', 0.68), 0, 0);
        else if (t.kind === 'sprinkler') st.put(on ? art('sprinkler', 0.92, now / 240) : art('sprinkleroff', 0.92), x + (thingWarns(t, tick) ? Math.sin(now / 16) * 2.4 : 0), y);
        else if (t.kind === 'fan') {
          st.putThrough(m.identity().translate(x, y).scale(side, 1), art('fan', 0.72, on ? now / 130 : 0), 0, 0);
          if (on) for (let i = 0; i < 7; i++) {
            const f = (now / 620 + i / 7) % 1;
            const from = x + side * (30 + f * (t.reach - 80));
            const up = y - 18 - ((i * 29) % 78);
            st.line(null, from, up, from + side * 44 * (1 - f * 0.5), up, 3.4, '#ffffff', Math.sin(f * Math.PI) * 0.8);
          }
        } else if (t.kind === 'vent') {
          for (let i = 0; i < 12; i++) {
            const f = (now / 1500 + i / 12) % 1;
            st.disc(x + Math.sin(f * 9 + i * 2) * 26, y - 14 - f * t.reach, 9 + f * 13, '#ffffff', 0.42 * (1 - f));
          }
          st.put(art('vent', 0.95), x, y);
        } else {
          st.putThrough(m.identity().translate(x, y).rotate(Math.sin(now / 190) * 0.06).scale(side, 1), art(t.zone === 2 ? 'moonpigeon' : 'pigeon', 0.72, now / 420), 0, 0);
          st.putThrough(m.identity().translate(x - side * 4, y - 27).scale(side, Math.sin(now / 62)), art('wing', 0.8), 0, 0);
        }
      }
      tower.parcels.forEach((p, i) => {
        if (!sc.gone.has(i) && seen(-p.h, 50, 40)) st.putTurned(art('parcel', 0.62), p.x, -p.h + Math.sin(now / 380 + i) * 4, 1 + Math.sin(now / 250 + i) * 0.04, Math.sin(now / 520 + i * 2) * 0.12);
      });

      // ---- the cats, ours last
      const inView = sc.cats.filter((c) => seen(c.y, 110, 20));
      for (const c of inView) {
        if (!(c.flags & C_ZOOM)) continue;
        for (let i = 0; i < 6; i++) st.line(null, c.x - (c.left ? -1 : 1) * 14, c.y - 34 + i * 5, c.x - (c.left ? -1 : 1) * (74 + Math.sin(now / 60 + i) * 9), c.y - 34 + i * 5 + Math.sin(now / 80 + i * 0.4) * 3, 5.4, RAINBOW[i], 0.85);
      }
      for (const c of inView) drawCat(c, now);
      bakeAhead(sc.cats);
      if (sc.glass) st.putTurned(art('glass', 0.8), sc.glass.x, sc.glass.y, 1, sc.glass.turn);

      for (const b of sc.bits) {
        const t = (now - b.at) / b.life;
        if (t < 0 || t > 1) continue;
        const s = (now - b.at) / 1000;
        const x = b.x + b.vx * s;
        const y = b.y + b.vy * s + (b.g * s * s) / 2;
        const fade = Math.min(1, (1 - t) * 2.2);
        if (b.kind === 'puff') st.disc(x, y, b.size * (0.5 + t * 0.9), b.color, 0.8 * (1 - t));
        else if (b.kind === 'dot') st.disc(x, y, b.size, b.color, fade);
        else if (b.kind === 'chip') {
          m.identity().translate(x, y).rotate(b.spin * s);
          st.poly(m, [-b.size, -b.size * 0.6, b.size, -b.size * 0.6, b.size, b.size * 0.6, -b.size, b.size * 0.6], b.color, fade);
        } else if (b.kind === 'heart') {
          st.disc(x - b.size * 0.45, y, b.size * 0.6, b.color, fade);
          st.disc(x + b.size * 0.45, y, b.size * 0.6, b.color, fade);
          st.poly(null, [x - b.size, y + b.size * 0.15, x + b.size, y + b.size * 0.15, x, y + b.size * 1.25], b.color, fade);
        } else {
          m.identity().translate(x, y).rotate(b.spin * s);
          for (let i = 0; i < 2; i++) st.poly(m.rotate((i * Math.PI) / 2), [-b.size, 0, 0, -b.size * 0.3, b.size, 0, 0, b.size * 0.3], b.color, fade);
        }
      }

      // ---- words, at the size of the screen
      batch.begin(clipTransform(dpr, 0, 0, w, h));
      batch.texture(st.atlas.texture());
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      for (let mark = 500; mark < tower.height; mark += 500) if (-mark > y0 && -mark < y1) st.put(word(`m|${mark}`, `${metres(mark)} m`, MARK, dpr), Math.max(36, sx(0) + 36), sy(-mark), 1, 0.6);
      const small = Math.min(1, Math.max(0.72, scale * 1.15));
      for (const c of inView) {
        const up = sy(c.y) - 88 * scale;
        if (!c.self && c.name) st.put(word(`name|${c.name}`, c.name, NAME, dpr), sx(c.x), up - 2, Math.max(1, scale), c.away ? 0.5 : 0.92);
        const holds = ITEM_ART[c.item];
        if (holds) st.put(art(holds, 0.6), sx(c.x) + 30 * scale, sy(c.y) - 52 * scale, scale * 0.62, 1);
        if (c.flags & C_NAP) for (let z = 0; z < 2; z++) {
          const t = (now / 1900 + z / 2) % 1;
          st.put(word(`z|${z}`, 'z', { ...MARK, size: 20 + z * 2 }, 2), sx(c.x) + (16 + t * 16) * scale, sy(c.y) - (44 + t * 40) * scale, small * (0.6 + t * 0.5), 1 - t);
        }
        if (!c.self) continue;
        // which one is me, whatever else is going on
        const y = up - 8 + Math.sin(now / 260) * 2;
        st.poly(null, [sx(c.x) - 11, y - 13, sx(c.x) + 11, y - 13, sx(c.x), y + 4], INK);
        st.poly(null, [sx(c.x) - 7, y - 11, sx(c.x) + 7, y - 11, sx(c.x), y], SUN);
      }
      for (const s of sc.says) {
        const t = Math.min(1, (now - s.at) / 140);
        const wide = Math.max(44, s.text.length * 8.6 + 22);
        const size = small * (0.6 + 0.4 * t) * Math.min(1, Math.max(0.01, (s.until - now) / 120));
        const x = Math.max(wide * size * 0.5 + 6, Math.min(cw - wide * size * 0.5 - 6, sx(s.x)));
        st.put(keep(`say|${s.text}`, bubbleBox(wide), 1, (p) => bubble(p, s.text, wide), Math.min(2, dpr), true), x, sy(s.y), size);
      }
      calls = st.end();
    },
  };
}
