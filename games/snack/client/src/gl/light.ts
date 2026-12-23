/**
 * The light in the house. The picture is painted as if every lamp were on, and a small lightmap is
 * then laid over it (multiplied): the night, the moon through the windows, candles, an open
 * fridge, a little round every mouse, and the landing light when somebody comes to the stairs.
 *
 * The landing light goes in first and the shadows are cut out of it; everything else is added on
 * top, so a shadow of the one is still lit by the others. The shadows are only for show: nobody
 * can hide in one (`caughtAt` in `shared/src/sim.ts` asks nothing about where you are), so they
 * are never black.
 *
 * It is painted before anything of the frame goes to the screen (see base's `gl/target.ts`), a
 * quarter the size of the page: the softness of every edge comes from that.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import type { Stage } from '@tggame/base/client/gl/stage';
import { createTarget, drawInto, sizeTarget, type Target } from '@tggame/base/client/gl/target';
import { HOUSE_H, HOUSE_W, ITEMS } from '../../../shared/src/constants';
import { PRIZE_CARRIED, PRIZE_HOME } from '../../../shared/src/types';
import { STAIRS, WINDOW, candlesOf, lipOf, windowsOf } from '../room';
import type { Scene } from '../scene';

type Rgb = readonly [r: number, g: number, b: number];
const NIGHT: Rgb = [0.27, 0.33, 0.6];
/** A screen that shows the whole house, from across a room, is let see a little more of it. */
const NIGHT_WIDE: Rgb = [0.4, 0.46, 0.72];
const MOON: Rgb = [0.4, 0.42, 0.62];
/** The air itself, where the moon shines through it: over the picture, so that even a brown floor looks blue under it. */
const SHAFT: Rgb = [0.1, 0.16, 0.33];
const LANDING: Rgb = [1, 0.87, 0.6];
const FLAME: Rgb = [0.95, 0.56, 0.2];
const COLD: Rgb = [1, 0.93, 0.72];
const POOL: Rgb = [0.74, 0.66, 0.52];

/** The bulb hangs a little way up the stairs, out of sight. */
const BULB = { x: STAIRS.x + 150, y: STAIRS.y };
/** How long a shadow each thing throws. */
const LONG = { wall: 430, furniture: 290, prize: 130, thing: 105, pet: 210, mouse: 120 };
const GLOW_R = 64;

/** A candle's flame is never still: 0.8 to 1.1, each to its own time. */
export const flicker = (now: number, i: number): number => 0.95 + Math.sin(now / 97 + i * 2.1) * 0.06 + Math.sin(now / 43 + i * 5.3) * 0.05 + Math.sin(now / 310 + i) * 0.05;

export type Lights = {
  /** Paint the lightmap. Before anything is drawn to the screen. */
  paint(sc: Scene): void;
  /** Lay it over what has been drawn. Leaves the batch to be begun again. */
  lay(sc: Scene): void;
  /** The moonbeams, over the picture. */
  shafts(sc: Scene): void;
  /** Now and then a glint on the prize and the cheese. */
  glints(sc: Scene): void;
  /** Light of our own round a point, added to what is there: in the lightmap, or over the picture. */
  glow(x: number, y: number, r: number, c: Rgb, k: number): void;
};

/** The house's light, or null on a GPU that will not draw into a texture (`flat` is then all there is). */
export function createLights(st: Stage): Lights {
  const { gl } = st;
  let map: Target | null = createTarget(gl, 4, 4);
  let spare: Target | null = createTarget(gl, 4, 4);
  st.onRefill(() => {
    map = createTarget(gl, 4, 4);
    spare = createTarget(gl, 4, 4);
  });
  const sizeOf = (sc: Scene): { small: number; w: number; h: number } => {
    const small = sc.trim ? 0.125 : 0.25;
    return { small, w: Math.ceil(sc.view.cw * small), h: Math.ceil(sc.view.ch * small) };
  };

  function glow(x: number, y: number, r: number, c: Rgb, k: number): void {
    const s = st.had('~glow') ?? st.sprite('~glow', { x0: -GLOW_R, y0: -GLOW_R, x1: GLOW_R, y1: GLOW_R }, (g) => {
      const f = g.createRadialGradient(0, 0, 0, 0, 0, GLOW_R);
      for (let i = 0; i <= 10; i++) f.addColorStop(i / 10, `rgba(255,255,255,${((1 - (i / 10) ** 2) ** 2).toFixed(3)})`);
      g.fillStyle = f;
      g.fillRect(-GLOW_R, -GLOW_R, GLOW_R * 2, GLOW_R * 2);
    }, 1);
    st.putTinted(s, x, y, r / GLOW_R, c[0] * k, c[1] * k, c[2] * k, 0);
  }

  let u = 0;
  let v = 0;
  /** A corner of light (`a` 0 adds it) or of shadow (black, `a` of it). */
  const at = (x: number, y: number, c: Rgb | null, k: number, a: number): void => st.batch.corner(x, y, u, v, c ? c[0] * k : 0, c ? c[1] * k : 0, c ? c[2] * k : 0, a);

  /** The shadow of a rectangle, away from the bulb: one piece behind each side the light does not reach. */
  function castRect(x: number, y: number, w: number, h: number, long: number, dark: number): void {
    const p = [x, y, x + w, y, x + w, y + h, x, y + h];
    for (let i = 0; i < 8; i += 2) {
      const [ax, ay, bx, by] = [p[i], p[i + 1], p[(i + 2) % 8], p[(i + 3) % 8]];
      if ((ax - BULB.x) * (by - ay) - (ay - BULB.y) * (bx - ax) <= 0) continue;
      const da = long / Math.hypot(ax - BULB.x, ay - BULB.y);
      const db = long / Math.hypot(bx - BULB.x, by - BULB.y);
      at(ax, ay, null, 0, dark);
      at(bx, by, null, 0, dark);
      at(bx + (bx - BULB.x) * db, by + (by - BULB.y) * db, null, 0, 0);
      at(ax + (ax - BULB.x) * da, ay + (ay - BULB.y) * da, null, 0, 0);
    }
  }
  /** The shadow of something about `r` across: it starts past its middle, so its near side stays lit. */
  function castRound(x: number, y: number, r: number, long: number, dark: number): void {
    const d = Math.hypot(x - BULB.x, y - BULB.y) || 1;
    const [dx, dy] = [(x - BULB.x) / d, (y - BULB.y) / d];
    const [x0, y0, x1, y1] = [x + dx * r * 0.45, y + dy * r * 0.45, x + dx * (r + long), y + dy * (r + long)];
    at(x0 - dy * r * 0.85, y0 + dx * r * 0.85, null, 0, dark);
    at(x0 + dy * r * 0.85, y0 - dx * r * 0.85, null, 0, dark);
    at(x1 + dy * r * 1.3, y1 - dx * r * 1.3, null, 0, 0);
    at(x1 - dy * r * 1.3, y1 + dx * r * 1.3, null, 0, 0);
  }

  /** Every edge a little out of focus: `from` into `to`, four times over, a texel or so out each way. */
  function soften(from: Target, to: Target, w: number, h: number, out: number): void {
    const { batch } = st;
    sizeTarget(gl, to, w, h);
    drawInto(gl, to);
    gl.clear(gl.COLOR_BUFFER_BIT);
    batch.begin(clipTransform(1, 0, 0, w, h));
    batch.texture(from.tex);
    for (const [x, y] of [[-out, -out], [out, -out], [out, out], [-out, out]]) {
      const [du, dv] = [x / w, y / h];
      batch.quad4(0, 0, w, 0, w, h, 0, h, du, 1 + dv, 1 + du, dv, 0.25, 0.25, 0.25, 0);
    }
    batch.flush();
  }

  /** The door at the top opens: from a crack of light across the floor to all of it. */
  function landing(sc: Scene): void {
    const { open, k } = sc.landing;
    if (k <= 0.01) return;
    const wide = 0.012 + open * 1.5;
    const soft = 0.02 + open * 0.08;
    const far = 2100;
    const ray = (a: number, b: number, ka: number, kb: number): void => {
      const [ax, ay] = [BULB.x - Math.cos(a) * far, BULB.y + Math.sin(a) * far];
      const [bx, by] = [BULB.x - Math.cos(b) * far, BULB.y + Math.sin(b) * far];
      const near = Math.max(ka, kb);
      at(BULB.x, BULB.y, LANDING, near, near);
      at(ax, ay, LANDING, ka * 0.72, ka);
      at(bx, by, LANDING, kb * 0.72, kb);
      at(bx, by, LANDING, kb * 0.72, kb);
    };
    const n = 14;
    for (let i = 0; i < n; i++) ray(-wide + (2 * wide * i) / n, -wide + (2 * wide * (i + 1)) / n, k, k);
    ray(-wide - soft, -wide, 0, k);
    ray(wide, wide + soft, k, 0);

    const dark = 0.68;
    for (const s of sc.house.solids) castRect(s.x, s.y, s.w, s.h, s.style === 'wall' ? LONG.wall : LONG.furniture, dark);
    for (const o of sc.items) if (!o.placed) castRound(o.x, o.y, ITEMS[o.kind].r * 0.9, LONG.thing, dark);
    if (sc.prize.up <= 0) castRound(sc.prize.x, sc.prize.y, 46, LONG.prize, dark);
    for (const p of sc.pets) castRound(p.x, p.y, 38, LONG.pet, dark);
    for (const m of sc.mice) castRound(m.x, m.y, 15, LONG.mouse, dark * (m.away ? 0.5 : 1));
    if (sc.vac) castRound(sc.vac.x, sc.vac.y, 32, 60, dark);
    // the tops of things stand clear of the shadows on the floor
    const top = k * Math.min(1, Math.max(0, (open - 0.5) * 2));
    if (top > 0) for (const s of sc.house.solids) {
      const y1 = s.y + s.h - lipOf(s);
      const [l, r] = [0.72 + 0.28 * (s.x / HOUSE_W), 0.72 + 0.28 * ((s.x + s.w) / HOUSE_W)];
      at(s.x, s.y, LANDING, top * l, top);
      at(s.x + s.w, s.y, LANDING, top * r, top);
      at(s.x + s.w, y1, LANDING, top * r, top);
      at(s.x, y1, LANDING, top * l, top);
    }
  }

  /** The moon, through two panes over two: brightest under the window, gone at the far end. */
  function moon(sc: Scene, k: number): void {
    const { w, y0, y1, slide } = WINDOW;
    const bar = 0.045;
    for (const x of windowsOf(sc.house)) {
      for (const [a0, a1] of [[0, 0.5 - bar], [0.5 + bar, 1]]) for (const [t0, t1] of [[0, 0.46], [0.54, 1]]) {
        const X = (a: number, t: number): number => x + a * w * (1 + t * 0.25) + t * slide;
        const Y = (t: number): number => y0 + (y1 - y0) * t;
        const K = (t: number): number => k * (1 - t * 0.72);
        at(X(a0, t0), Y(t0), MOON, K(t0), 0);
        at(X(a1, t0), Y(t0), MOON, K(t0), 0);
        at(X(a1, t1), Y(t1), MOON, K(t1), 0);
        at(X(a0, t1), Y(t1), MOON, K(t1), 0);
      }
      glow(x + w / 2, 0, 190, MOON, k * 0.55);
    }
  }

  function shafts(sc: Scene): void {
    const white = st.white();
    const k = 1 - sc.landing.k * sc.landing.open * 0.8;
    if (!white) return;
    [u, v] = white;
    const { w, y0, y1, slide } = WINDOW;
    // (soft at both sides, and gone before it is all the way down)
    const across = [[-0.12, 0], [0.12, 1], [0.88, 1], [1.12, 0]];
    for (const x of windowsOf(sc.house)) for (let i = 0; i < 3; i++) {
      const [[a, ka], [b, kb]] = [across[i], across[i + 1]];
      const X = (n: number, t: number): number => x + n * w * (1 + t * 0.25) + t * slide;
      const Y = (t: number): number => y0 + (y1 - y0) * t;
      const top = -y0 / (y1 - y0);
      at(X(a, top), Y(top), SHAFT, ka * k, 0);
      at(X(b, top), Y(top), SHAFT, kb * k, 0);
      at(X(b, 1.05), Y(1.05), SHAFT, kb * k * 0.12, 0);
      at(X(a, 1.05), Y(1.05), SHAFT, ka * k * 0.12, 0);
    }
    if (sc.trim) return;
    // the open fridge: its light lies out across the floor in a fan, and its cold rolls off after it
    if (sc.fridgeOpen) for (const s of sc.house.solids) {
      if (s.style !== 'fridge') continue;
      const [l, r, foot] = [s.x, s.x + s.w, s.y + s.h];
      const far = 230;
      const spread = 90;
      at(l, foot, COLD, 0.3 * k, 0);
      at(r, foot, COLD, 0.3 * k, 0);
      at(r + spread, foot + far, COLD, 0, 0);
      at(l - spread, foot + far, COLD, 0, 0);
      if (sc.lively) for (let i = 0; i < 7; i++) {
        const t = (sc.now / 4200 + i * 0.143) % 1;
        const x = l + s.w * (0.12 + 0.76 * ((i * 0.618) % 1)) + Math.sin(sc.now / 900 + i * 2) * 10;
        st.glow(x, foot + 8 + t * 130, 26 + t * 46, '#dff1ff', 0.2 * Math.sin(t * Math.PI) * k);
      }
    }
    // dust, sinking slowly through them
    windowsOf(sc.house).forEach((x, j) => {
      for (let i = 0; i < 18; i++) {
        const own = i * 0.618 + j * 0.37;
        const t = (sc.now / (15000 + (i % 5) * 2600) + own) % 1;
        const across = 0.08 + 0.84 * ((own * 7.3) % 1) + Math.sin(sc.now / 1900 + i * 1.7) * 0.035;
        const seen = Math.sin(t * Math.PI) * (0.45 + 0.4 * Math.sin(sc.now / 520 + i * 2.6)) * k;
        if (seen > 0.03) st.disc(x + across * w * (1 + t * 0.25) + t * slide, y0 + (y1 - y0) * t, 1.5 + (i % 3) * 0.55, '#e6eeff', seen);
      }
    });
  }

  /** A glint on something worth having: a small star that comes and goes, one at a time. */
  function glint(x: number, y: number, r: number, now: number, own: number): void {
    const t = ((now / 2600 + own * 0.37) % 1) * 4;
    if (t >= 1) return;
    const n = Math.floor(now / 2600 + own * 0.37);
    const a = n * 2.4 + own;
    const gx = x + Math.cos(a) * r * 0.55;
    const gy = y + Math.sin(a) * r * 0.45;
    const big = Math.sin(t * Math.PI);
    st.glow(gx, gy, 12 * big, '#fff3c4', 0.7 * big);
    for (const turn of [0, Math.PI / 2]) {
      const [dx, dy] = [Math.cos(turn + 0.4) * 11 * big, Math.sin(turn + 0.4) * 11 * big];
      st.beam(gx - dx, gy - dy, gx + dx, gy + dy, 3.4, '#ffffff', 0.9 * big);
    }
  }

  return {
    glow,
    glints(sc) {
      if (!sc.lively) return;
      const { prize: p, now, house } = sc;
      if (p.state !== PRIZE_CARRIED && p.state !== PRIZE_HOME) glint(p.x, p.y, 44, now, 0);
      house.cheese.forEach(([x, y], i) => sc.cheese[i] && glint(x, y, 13, now, i + 1.6));
    },
    shafts,
    paint(sc) {
      const white = st.white();
      if (!map || !white) return;
      [u, v] = white;
      const { view, now, house, wide } = sc;
      const { small, w, h } = sizeOf(sc);
      sizeTarget(gl, map, w, h);
      drawInto(gl, map);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const k = small * view.scale;
      st.batch.begin(clipTransform(k, (small * view.cw) / 2 - view.x * k, (small * view.ch) / 2 - view.y * k, w, h));
      st.batch.texture(st.atlas.texture());
      landing(sc);
      // by a bright light the eye sees less of the dark
      const lit = sc.landing.k * sc.landing.open;
      const night = wide ? NIGHT_WIDE : NIGHT;
      const dim = 1 - lit * 0.5;
      for (const [x, y] of [[-900, -900], [HOUSE_W + 900, -900], [HOUSE_W + 900, HOUSE_H + 900], [-900, HOUSE_H + 900]]) at(x, y, night, dim, 0);
      moon(sc, 1 - lit * 0.85);
      candlesOf(house).forEach(([x, y], i) => glow(x, y, 270, FLAME, flicker(now, i) * (i ? 0.7 : 1) * (1 - lit * 0.7)));
      for (const s of house.solids) {
        // embers, under the mantelpiece
        if (s.style === 'mantel') glow(s.x + s.w / 2, s.y + s.h, 240, FLAME, 0.7 * flicker(now / 3, 9) * dim);
        if (s.style === 'fridge' && sc.fridgeOpen) {
          glow(s.x + s.w / 2, s.y + s.h + 40, 330, COLD, 0.95 * dim);
          glow(s.x + s.w / 2, s.y + s.h, 130, COLD, 0.6);
        }
      }
      const near = 1 - lit * 0.85;
      for (const o of sc.mice) {
        if (o.self) glow(o.x, o.y, 250, POOL, near);
        else glow(o.x, o.y, wide ? 130 : 105, POOL, (wide ? 0.7 : 0.6) * near);
        if (o.cage > 0) glow(o.x, o.y, 120, LANDING, 0.5);
      }
      for (const p of sc.pets) glow(p.x, p.y, 190, POOL, 0.7 * near);
      if (sc.prize.state !== PRIZE_HOME) glow(sc.prize.x, sc.prize.y, 150, LANDING, 0.62 * near);
      // what is wanted shows itself
      for (const o of sc.items) if (!o.placed) glow(o.x, o.y, ITEMS[o.kind].r * 2.6, POOL, (o.near ? 1 : 0.68) * near);
      for (const s of sc.slots) glow(s.x, s.y, ITEMS[s.kind].r * 2.4, POOL, (s.now || s.mine ? 1 : 0.62) * near);
      for (const p of sc.pads) glow(p.x, p.y, p.r * 1.7, POOL, (p.now ? 1 : 0.5) * near);
      house.cheese.forEach(([x, y], i) => sc.cheese[i] && glow(x, y, 48, LANDING, 0.55 * near));
      if (house.clock) glow(house.clock.x, house.clock.y, 130, FLAME, (sc.chime?.on ? 1 : 0.55) * near);
      st.batch.flush();
      if (spare && !sc.trim) {
        soften(map, spare, w, h, 1.5);
        soften(spare, map, w, h, 0.75);
      }
      drawInto(gl, null);
    },
    lay(sc) {
      const { batch } = st;
      const { cw, ch } = sc.view;
      const { small, w, h } = sizeOf(sc);
      batch.begin(clipTransform(sc.dpr, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight));
      batch.multiply(true);
      if (map) {
        batch.texture(map.tex);
        const [x, y] = [w / small, h / small];
        batch.quad4(0, 0, x, 0, x, y, 0, y, 0, 1, 1, 0, 1, 1, 1, 1);
      } else {
        // (no lightmap to be had: one light for the whole house, off or on)
        batch.texture(st.atlas.texture());
        const k = sc.landing.k * sc.landing.open;
        const c = `rgb(${[0.55, 0.6, 0.85].map((n, i) => Math.round(255 * (n + (LANDING[i] - n) * k))).join()})`;
        st.flat([0, 0, cw, 0, cw, ch, 0, ch], c);
      }
      batch.multiply(false);
    },
  };
}
