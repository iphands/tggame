/**
 * The yard drawn by the GPU: the game's only drawing. A screen with no WebGL is told it cannot
 * show the game (`base/src/client/gl/guard.ts`).
 *
 * The animals and the fleas are `art.ts`'s parts, each baked once into the stage's atlas; an
 * animal's are turned to the way it faces. The lawn and the fence are one picture painted once
 * (`yard.ts`); the hose, the water, dry fur and markers are drawn flat from base's `gl/stage.ts`.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { drawMotes } from '@tggame/base/client/gl/motes';
import { createGround, type Ground } from '@tggame/base/client/gl/picture';
import { about, theStage, type Sprite } from '@tggame/base/client/gl/stage';
import { bakeText } from '@tggame/base/client/label';
import { CAT, DOG, FLEA_R, PETS, REEL, SPRAY_R, TAP, YARD_H, YARD_W, type Kind } from '../../../shared/src/constants';
import { ACT_GROOM, ACT_SCRATCH, frameOf, patchMid, patchOnFur, toWorld } from '../../../shared/src/sim';
import {
  BEYOND, COATS, FLEA_BOX, HEAD_AT, HOLD, HOSE, INK, PAPER, PAWS, PET_BOX, RUN, SUN, TAIL_AT, WET, flea, petBody, petHead, petPaw, petTail,
} from '../art';
import { FLOAT, FLOAT_MS, NAME, PET_NAME, PUFF_MS, type Renderer, type Scene, type SceneFlea } from '../scene';
import { YARD_PAST, yardPicture } from '../yard';

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(): boolean {
  return !!theStage();
}

/** The colours of the bow in the hose's water, outermost first. */
const BOW = ['#ff7a7a', '#ffb35c', '#ffe66b', '#7fe08a', '#6cc6ff', '#b79bff'];

/** Daisies and tufts, the same on every screen. */
const LAWN_BITS: readonly [number, number, number][] = (() => {
  let s = 41;
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 70 }, (_, i): [number, number, number] => [(rnd() - 0.5) * (YARD_W - 60), (rnd() - 0.5) * (YARD_H - 60), i % 3]);
})();

/** The yard last painted: kept from round to round, like the page's stage. */
let ground: Ground | null = null;

/** The renderer, or null where WebGL is not to be had. */
export function createGlRenderer(): Renderer | null {
  const got = theStage();
  if (!got) return null;
  const st = got;
  const { gl, canvas } = st;
  const land = (ground ??= createGround(st));
  let calls = 0;
  let sc: Scene;
  const beyond = colorOf(BEYOND);
  const HW = YARD_W / 2;
  const HH = YARD_H / 2;

  const word = (key: string, text: string, hand: typeof NAME): Sprite | null => st.had(key) ?? st.word(key, () => bakeText(text, hand, sc.dpr));
  const S = {
    body: (k: Kind) => st.had(`body|${k}`) ?? st.sprite(`body|${k}`, PET_BOX.body, (g) => petBody(g, k)),
    head: (k: Kind) => st.had(`head|${k}`) ?? st.sprite(`head|${k}`, PET_BOX.head, (g) => petHead(g, k)),
    tail: (k: Kind) => st.had(`tail|${k}`) ?? st.sprite(`tail|${k}`, PET_BOX.tail, (g) => petTail(g, k)),
    paw: (k: Kind) => st.had(`paw|${k}`) ?? st.sprite(`paw|${k}`, PET_BOX.paw, (g) => petPaw(g, k)),
    flea: (color: string, sip: boolean) => {
      const key = `flea|${color}|${sip ? 1 : 0}`;
      const r = FLEA_R;
      return st.had(key) ?? st.sprite(key, { x0: FLEA_BOX.x0 * r, y0: FLEA_BOX.y0 * r, x1: FLEA_BOX.x1 * r, y1: FLEA_BOX.y1 * r }, (g) => flea(g, r, color, sip), st.k * 1.5);
    },
    daisy: () =>
      st.had('daisy') ??
      st.sprite('daisy', about(8), (g) => {
        g.fillStyle = '#ffffff';
        for (let i = 0; i < 6; i++) {
          g.beginPath();
          g.ellipse(Math.cos(i * 1.047) * 4, Math.sin(i * 1.047) * 4, 3, 2.2, i * 1.047, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = SUN;
        g.beginPath();
        g.arc(0, 0, 2.4, 0, Math.PI * 2);
        g.fill();
      }),
  };

  function yard(px: number): void {
    const { batch } = st;
    const X = HW + YARD_PAST;
    const Y = HH + YARD_PAST;
    batch.blend(false);
    batch.texture(land.texture('yard', px, X * 2, yardPicture));
    batch.quad4(-X, -Y, X, -Y, X, Y, -X, Y, 0, 0, 1, 1, 1, 1, 1, 1);
    batch.blend(true);
    batch.texture(st.atlas.texture());
    for (const [x, y, kind] of LAWN_BITS) {
      if (kind === 0) st.put(S.daisy(), x, y);
      else {
        for (const d of [-4, 0, 4]) st.line(null, x + d * 0.5, y, x + d, y - 8 + Math.abs(d), 2, BEYOND, 0.45);
      }
    }
  }

  /** The tap on the fence, the hose from it to its end in the grass, and the ring it will soak. */
  function plumbing(): void {
    const { hose, now } = sc;
    const wiggle = hose.sputter >= 0 ? Math.sin(now / 35) * 3 : 0;
    const pts: [number, number][] = [];
    const n = 22;
    // it lies in a lazy S from the tap
    const dx = hose.x - TAP.x;
    const dy = hose.y - (TAP.y - 25);
    const d = Math.hypot(dx, dy) || 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const bow = Math.sin(t * Math.PI * 2) * 38 * Math.min(1, d / 300) + Math.sin(t * Math.PI) * wiggle;
      pts.push([TAP.x + dx * t - (dy / d) * bow, TAP.y - 25 + dy * t + (dx / d) * bow]);
    }
    for (let i = 0; i < n; i++) st.line(null, pts[i][0] + 4, pts[i][1] + 6, pts[i + 1][0] + 4, pts[i + 1][1] + 6, 11, INK, 0.16);
    for (const [w, color] of [[12, INK], [7, HOSE]] as const) for (let i = 0; i < n; i++) st.line(null, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, color, 1);
    for (let i = 0; i <= n; i++) st.disc(pts[i][0], pts[i][1], 3.5, HOSE, 1);
    for (let i = 0; i < n; i++) st.line(null, pts[i][0] - 1, pts[i][1] - 1.6, pts[i + 1][0] - 1, pts[i + 1][1] - 1.6, 1.8, '#c6f5dc', 0.6);
    st.disc(hose.x, hose.y, 11, INK, 1);
    st.disc(hose.x, hose.y, 7.5, SUN, 1);
    // the tap: a post, and a wheel that shows how full the tank is
    st.disc(TAP.x, TAP.y - 30, 21, INK, 1);
    st.disc(TAP.x, TAP.y - 30, 17, hose.tapReady ? WET : '#8a94a6', 1);
    if (!hose.tapReady && hose.tank > 0) st.ring(TAP.x, TAP.y - 30, 14, 6, WET, 1, -Math.PI / 2, -Math.PI / 2 + hose.tank * Math.PI * 2);
    for (let i = 0; i < 2; i++) {
      const a = i * (Math.PI / 2) + (hose.sputter >= 0 || hose.spray ? now / 120 : 0.4);
      st.line(null, TAP.x - Math.cos(a) * 12, TAP.y - 30 - Math.sin(a) * 12, TAP.x + Math.cos(a) * 12, TAP.y - 30 + Math.sin(a) * 12, 4.5, PAPER, 1);
    }
    if (hose.tapReady) st.dashRing(TAP.x, TAP.y - 30, 28 + Math.sin(now / 180) * 3, 4, PAPER, 0.9, 10, 8, now / 30);
    if (hose.sputter >= 0) {
      st.circle(hose.x, hose.y, SPRAY_R, WET, 0.12 + 0.16 * hose.sputter);
      st.dashRing(hose.x, hose.y, SPRAY_R, 5, PAPER, 0.9, 18, 12, now / 20);
      st.ring(hose.x, hose.y, SPRAY_R - 9, 6, WET, 0.95, -Math.PI / 2, -Math.PI / 2 + hose.sputter * Math.PI * 2);
    }
    if (hose.x === REEL.x && hose.y === REEL.y) st.dashRing(hose.x, hose.y, 22, 3, PAPER, 0.6, 7, 6, now / 60);
  }

  function pet(k: Kind): void {
    const o = sc.pets[k];
    const { now } = sc;
    const c = Math.cos(o.a);
    const s = Math.sin(o.a);
    const X = (u: number, v: number): number => o.x + u * c - v * s;
    const Y = (u: number, v: number): number => o.y + u * s + v * c;
    const alpha = 1;
    // (a round shade under each end of it and one in the middle: together they lie the way it does)
    for (const u of [-0.55, 0, 0.55]) st.soft(X(u * PETS[k].a, 0) + 8, Y(u * PETS[k].a, 0) + 16, PETS[k].b * 1.75, PETS[k].b * 1.6, '#15301c', 0.42);
    if (o.self) st.dashRing(o.x, o.y, PETS[k].a + 34, 4, SUN, 0.8, 16, 12, now / 40);
    const paw = S.paw(k);
    const scratching = o.act === ACT_SCRATCH;
    PAWS.forEach(([u, v], i) => {
      let step = Math.sin(o.stride + (i === 0 || i === 3 ? 0 : Math.PI)) * 13 * o.walk;
      let out = 0;
      // scratching: a back leg comes up to the neck and goes like a sewing machine
      if (scratching && i === 3) [step, out] = [104 + Math.sin(now / 22) * 13, 14];
      st.putTurned(paw, X(u + step, v + out), Y(u + step, v + out), 1, o.a, alpha);
    });
    const wag = Math.sin(now / (k === DOG ? 90 : 420)) * (k === DOG ? 0.3 : 0.22);
    st.putTurned(S.tail(k), X(TAIL_AT[k], 0), Y(TAIL_AT[k], 0), 1, o.a + wag, alpha);
    const shake = scratching ? Math.sin(now / 24) * 0.035 : 0;
    st.putTurned(S.body(k), o.x, o.y, 1, o.a + shake, alpha);
    // where the fur has been drunk dry
    const places = [sc.pets[0], sc.pets[1]] as const;
    const { a, b } = PETS[k];
    for (let i = 0; i < o.fur.length; i++) {
      const left = o.fur.charCodeAt(i) - 48;
      if (left > 6 || !patchOnFur(k, i)) continue;
      const p = patchMid(k, i);
      const w = toWorld(frameOf(k), p.u, p.v, places);
      st.disc(w.x, w.y, Math.min(a / 8, b / 4) * 1.02, COATS[k].dry, 0.62 * (1 - left / 7));
    }
    // nodding as it licks or nuzzles
    const busy = o.act === ACT_GROOM;
    const nod = busy ? Math.sin(now / 45) * (k === CAT ? 5 : 9) + 6 : 0;
    const roll = scratching ? 0.32 + Math.sin(now / 30) * 0.08 : busy && k === DOG ? Math.sin(now / 38) * 0.2 : 0;
    const hu = HEAD_AT[k] + nod;
    if (busy && k === CAT) {
      const l = 40 + Math.sin(now / 45) * 9;
      st.line(null, X(hu + 14, 0), Y(hu + 14, 0), X(hu + l, 0), Y(hu + l, 0), 15, INK, 1);
      st.disc(X(hu + l, 0), Y(hu + l, 0), 7.5, INK, 1);
      st.line(null, X(hu + 14, 0), Y(hu + 14, 0), X(hu + l, 0), Y(hu + l, 0), 10, '#ff8fa3', 1);
      st.disc(X(hu + l, 0), Y(hu + l, 0), 5, '#ff8fa3', 1);
    }
    st.putTurned(S.head(k), X(hu, 0), Y(hu, 0), 1, o.a + roll, alpha);
    if (o.wet > 0) {
      for (let i = 0; i < 9; i++) {
        const t = (now / 500 + i * 0.37) % 1;
        const u = -80 + i * 20;
        const v = (i % 2 ? 1 : -1) * (24 + t * 40);
        st.disc(X(u, v), Y(u, v), 4.5 * (1 - t * 0.5), WET, o.wet * (1 - t));
        // and the wet coat shines
        if (i % 3 === 0) st.glow(X(u * 0.8, v * 0.3), Y(u * 0.8, v * 0.3) - 8, 26, '#bfe9ff', o.wet * (0.2 + 0.12 * Math.sin(now / 160 + i)));
      }
    }
  }

  function bug(o: SceneFlea): void {
    const { now } = sc;
    const lift = o.h * 46;
    const size = 1 + o.h * 0.55;
    const alpha = o.away ? 0.55 : 1;
    if (o.h > 0) st.oval(o.x, o.y, 8 * (1 - o.h * 0.3), 5 * (1 - o.h * 0.3), INK, 0.3);
    else if (o.self) {
      st.ring(o.x, o.y, FLEA_R + 7, 2.6, INK, 0.55);
      st.ring(o.x, o.y, FLEA_R + 7, 1.6, SUN, 1);
    }
    if (o.grip && o.h === 0) st.dashRing(o.x, o.y, FLEA_R + 3.4, 1.6, PAPER, 0.85, 4, 3.5, 0);
    const bob = o.sip ? Math.abs(Math.sin(now / 130)) * 1.6 : 0;
    const spin = o.knocked && o.h > 0 ? now / 70 : 0;
    st.putTurned(S.flea(o.color, o.sip || o.knocked), o.x, o.y - lift + bob, size, spin, alpha);
    if (o.sip) {
      const t = (now / 700 + o.x) % 1;
      st.disc(o.x + 9, o.y - 7 - t * 11, 3.4 - t * 1.4, INK, 1 - t);
      st.disc(o.x + 9, o.y - 7 - t * 11, 2.4 - t, '#ff4d5e', 1 - t);
    }
  }

  function water(): void {
    const { hose, now } = sc;
    if (hose.sputter < 0 && !hose.spray) return;
    if (hose.spray) {
      st.glow(hose.x, hose.y - 20, SPRAY_R * 1.1, '#bfeaff', 0.3);
      // the sun through it
      if (sc.lively) BOW.forEach((color, i) => st.ring(hose.x, hose.y + 30, SPRAY_R * 0.86 - i * 7, 7.5, color, 0.32, -2.75, -0.4));
      for (let i = 0; i < 10; i++) {
        const t = (now / 520 + i * 0.31) % 1;
        const a = i * 2.399 + Math.floor(now / 520 + i * 0.31);
        const d = SPRAY_R * (0.35 + ((i * 53) % 60) / 100);
        st.ring(hose.x + Math.cos(a) * d, hose.y + Math.sin(a) * d * 0.9, 4 + t * 15, 2.4 * (1 - t) + 0.6, '#e6f8ff', 0.75 * (1 - t));
      }
    }
    const n = hose.spray ? 90 : 12;
    for (let i = 0; i < n; i++) {
      const a = i * 2.399 + (hose.spray ? now / 900 : 0);
      const t = (now / (hose.spray ? 420 : 300) + i * 0.618) % 1;
      const far = (hose.spray ? SPRAY_R * 1.05 : 45) * (0.35 + ((i * 37) % 65) / 100) * t;
      const up = Math.sin(t * Math.PI) * (hose.spray ? 70 : 22);
      st.disc(hose.x + Math.cos(a) * far, hose.y + Math.sin(a) * far * 0.9 - up, 6.5 - t * 3, i % 3 ? WET : '#d8f3ff', 0.85 * (1 - t * 0.5));
    }
  }

  /** Two butterflies about their own business, over everything. Worked out from the time alone. */
  function butterflies(): void {
    const { now } = sc;
    for (let i = 0; i < 2; i++) {
      const t = now / 1000 + i * 47;
      const x = Math.sin(t * 0.13 + i * 2) * HW * 0.8 + Math.sin(t * 0.9) * 40;
      const y = Math.cos(t * 0.17 + i) * HH * 0.75 + Math.sin(t * 1.7) * 26;
      const flap = 0.25 + 0.75 * Math.abs(Math.sin(now / 85 + i));
      st.oval(x + 5, y + 34, 7 * flap + 2, 4, INK, 0.16);
      for (const s of [-1, 1]) {
        st.oval(x + s * 6.5 * flap, y - 3, 7.5 * flap, 7.5, INK, 1);
        st.oval(x + s * 5 * flap, y + 5, 5.5 * flap, 5.5, INK, 1);
        st.oval(x + s * 6.5 * flap, y - 3, 5.7 * flap, 5.7, i ? '#ffd23f' : '#9fd8ff', 1);
        st.oval(x + s * 5 * flap, y + 5, 3.8 * flap, 3.8, i ? '#ff9a4d' : '#d9f0ff', 1);
      }
      st.oval(x, y, 1.9, 8, INK, 1);
    }
  }

  return {
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws · yard ${land.ms().toFixed(0)} ms`,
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
      const { batch } = st;
      // baked for the nearest this round's camera comes, so coming and going bakes nothing again
      st.frame(Math.min(3, Math.ceil(view.sharp * dpr * 4) / 4), px);

      gl.viewport(0, 0, w, h);
      gl.clearColor(beyond[0], beyond[1], beyond[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      batch.begin(clipTransform(px, dpr * (cw / 2 - view.x * scale), dpr * (ch / 2 - view.y * scale), w, h));
      batch.texture(st.atlas.texture());

      yard(px);
      plumbing();
      for (const o of sc.fleas) if (o.on === 0 && o.h === 0) bug(o);
      // an animal, then the fleas on it, then the other on top of both
      for (const k of [sc.top === CAT ? DOG : CAT, sc.top] as Kind[]) {
        pet(k);
        for (const t of sc.tells) {
          if (t.k < 0) continue;
          const color = t.how === 'run' ? RUN : HOLD;
          st.circle(t.x, t.y, t.r, color, 0.12 + 0.22 * t.k);
        }
        for (const o of sc.fleas) if (o.on === k + 1 && o.h === 0) bug(o);
      }
      for (const t of sc.tells) {
        const color = t.how === 'run' ? RUN : HOLD;
        if (t.k < 0) {
          st.dashRing(t.x, t.y, t.r, 3.5, PAPER, 0.85, 9, 7, now / 40);
          continue;
        }
        st.ring(t.x, t.y, t.r, 7, INK, 0.6);
        st.ring(t.x, t.y, t.r, 4, color, 0.45);
        st.ring(t.x, t.y, t.r, 4, color, 1, -Math.PI / 2, -Math.PI / 2 + t.k * Math.PI * 2);
      }
      const { aim } = sc;
      if (aim) {
        const n = 7;
        for (let i = 1; i < n; i++) {
          const t = i / n;
          st.disc(aim.x0 + (aim.x1 - aim.x0) * t, aim.y0 + (aim.y1 - aim.y0) * t - 4 * t * (1 - t) * 40, 2.6, aim.good ? SUN : PAPER, 0.85);
        }
        st.ring(aim.x1, aim.y1, 11, 4.5, INK, 0.6);
        st.ring(aim.x1, aim.y1, 11, 2.6, aim.good ? SUN : PAPER, 0.95);
      }
      for (const o of sc.fleas) if (o.h > 0) bug(o);
      water();
      drawMotes(st, sc.motes, INK, 0.9);
      for (const p of sc.puffs) {
        const t = (now - p.at) / PUFF_MS;
        if (t < 0 || t >= 1) continue;
        const color = p.kind === 'lick' ? WET : p.kind === 'dust' ? '#e8dfb8' : PAPER;
        for (let i = 0; i < 9; i++) {
          const a = i * 0.7 + p.x;
          const d = (p.kind === 'nuzzle' ? 62 : p.kind === 'dust' ? 16 : 34) * Math.sqrt(t) * (0.7 + (i % 3) * 0.2);
          st.disc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, (p.kind === 'dust' ? 4 : 6.5) * (1 - t) + 1, color, 1 - t);
        }
      }

      if (sc.lively) butterflies();

      // everything below is drawn in screen pixels
      batch.begin(clipTransform(dpr, 0, 0, w, h));
      batch.texture(st.atlas.texture());
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      if (scale > 1) {
        for (const o of sc.fleas) if (!o.self && o.name) st.put(word(`name|${o.name}`, o.name, NAME), sx(o.x), sy(o.y - o.h * 46) - FLEA_R * scale * 1.5 - 4, 1, 0.9);
      }
      for (const o of sc.pets) {
        const y = sy(o.y) - (PETS[0].a * 0.55 + 14) * scale - 8;
        if (o.name) st.put(word(`pet|${o.name}`, o.name, PET_NAME), sx(o.x), y, 1, o.away ? 0.6 : 1);
      }
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT_MS;
        if (t < 0 || t >= 1) continue;
        const key = `float|${f.color}|${f.text}`;
        st.put(st.had(key) ?? st.word(key, () => bakeText(f.text, { ...FLOAT, color: f.color }, sc.dpr)), Math.min(cw - 70, Math.max(70, sx(f.x))), Math.min(ch - 40, Math.max(90, sy(f.y))) - t * 44, 1, 1 - t * t);
      }
      // arrows to what is off the edge
      for (const p of sc.pointers) {
        const x = sx(p.x);
        const y = sy(p.y);
        const m = 34;
        const top = 92;
        if (x > 0 && x < cw && y > 24 && y < ch) continue; // (seen well enough under the meter)
        const px0 = Math.min(cw - m, Math.max(m, x));
        const py0 = Math.min(ch - m, Math.max(top, y));
        const a = Math.atan2(y - py0, x - px0);
        const tip = (r: number, da: number): [number, number] => [px0 + Math.cos(a + da) * r, py0 + Math.sin(a + da) * r];
        st.disc(px0, py0, 17, INK, 1);
        st.poly(null, [...tip(27, 0), ...tip(16, 0.75), ...tip(16, -0.75)], INK);
        st.disc(px0, py0, 13.5, p.color, 1);
        st.put(word(`point|${p.text}`, p.text, PET_NAME), px0 - Math.cos(a) * 24, py0 + (Math.abs(Math.cos(a)) > 0.7 ? 34 : -Math.sin(a) * 30), 1, 0.95);
      }
      calls = st.end();
    },
  };
}
