/**
 * The house drawn by the GPU: the game's only drawing. A screen with no WebGL is told it cannot
 * show the game (`base/src/client/gl/guard.ts`).
 *
 * Jean Ralphio and Obie are base's `pals`, and the small things `art.ts`'s, each baked once into the
 * stage's atlas. The room is one picture (`room.ts`), painted once a night; the light is laid over
 * everything in the house (`light.ts`), and only what is a sign and not a thing is drawn after it.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { theStage, type Sprite, type Stage } from '@tggame/base/client/gl/stage';
import { Mat2d } from '@tggame/base/client/gl/mat';
import { textureFrom } from '@tggame/base/client/gl/texture';
import { bakeText } from '@tggame/base/client/label';
import { EAR_AT, HEAD_AT, PALS, PAWS, PET_BOX, TAIL_AT, petBody, petEar, petHead, petPaw, petTail, type Kind, type Mood } from '@tggame/base/client/pals';
import { CAGE_MS, CAT, DOG, HOUSE_H, HOUSE_W, ITEMS, PET_SCALE, type ItemKind } from '../../../shared/src/constants';
import type { House, Prize } from '../../../shared/src/houses';
import { ACT_HAPPY, ACT_HEAVE, ACT_NUDGE, ACT_SLEEP, ACT_TUG, PRIZE_CARRIED, PRIZE_HOME } from '../../../shared/src/types';
import {
  BED_BOX, BOARD_BOX, CAGE_BOX, CHEESE_BOX, CLOCK_BOX, DARK, GO, HOT, INK, MESS, MOUSE_BOX, PAPER, PAW_BOX, PRIZE_BOX, SPLAT_BOX, SUN, VAC_BOX, bed, board, cageBars, cageFloor, cheese, clockFace, item, itemBox, mouse, paw, prize, splat, vac, type MouseMood,
} from '../art';
import { FLOAT, FLOAT_MS, NAME, PUFF_MS, SHOUT, SIGN, type Puff, type Renderer, type Scene, type SceneItem, type SceneMouse } from '../scene';
import { RIM, candlesOf, roomPicture } from '../room';
import { createLights, flicker, type Lights } from './light';

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(): boolean {
  return !!theStage();
}

/** What of the house's own is on the GPU: kept from night to night, like the page's stage. */
type Own = { lights: Lights; room: { house: House; k: number; tex: WebGLTexture } | null };
let own: Own | null = null;
function theHouse(st: Stage): Own {
  if (own) return own;
  const made: Own = { lights: createLights(st), room: null };
  st.onRefill(() => (made.room = null));
  return (own = made);
}
/** The room's picture is never wider than this many pixels. */
const ROOM_MAX = 2048;

/** The renderer, or null where WebGL is not to be had. */
export function createGlRenderer(): Renderer | null {
  const got = theStage();
  if (!got) return null;
  const st = got;
  const { gl, canvas } = st;
  const mine = theHouse(st);
  const { lights } = mine;
  let roomMs = 0;
  let calls = 0;
  let sc: Scene;
  const beyond = colorOf(DARK);

  const word = (key: string, text: string, hand: typeof NAME): Sprite | null => st.had(key) ?? st.word(key, () => bakeText(text, hand, sc.dpr));
  const S = {
    body: (k: Kind) => st.had(`body|${k}`) ?? st.sprite(`body|${k}`, PET_BOX.body, (g) => petBody(g, k), st.k * PET_SCALE),
    head: (k: Kind, mood: Mood) => st.had(`head|${k}|${mood}`) ?? st.sprite(`head|${k}|${mood}`, PET_BOX.head, (g) => petHead(g, k, mood, false), st.k * PET_SCALE),
    ear: (k: Kind, s: -1 | 1) => st.had(`ear|${k}|${s}`) ?? st.sprite(`ear|${k}|${s}`, PET_BOX.head, (g) => petEar(g, k, s), st.k * PET_SCALE),
    tail: (k: Kind) => st.had(`tail|${k}`) ?? st.sprite(`tail|${k}`, PET_BOX.tail, (g) => petTail(g, k), st.k * PET_SCALE),
    paw: (k: Kind) => st.had(`paw|${k}`) ?? st.sprite(`paw|${k}`, PET_BOX.paw, (g) => petPaw(g, k), st.k * PET_SCALE),
    mouse: (color: string, mood: MouseMood) => st.had(`mouse|${color}|${mood}`) ?? st.sprite(`mouse|${color}|${mood}`, MOUSE_BOX, (g) => mouse(g, color, mood)),
    splat: (k: Prize) => st.had(`splat|${k}`) ?? st.sprite(`splat|${k}`, SPLAT_BOX, (g) => splat(g, k)),
    item: (k: ItemKind) => st.had(`item|${k}`) ?? st.sprite(`item|${k}`, itemBox(k), (g) => item(g, k)),
    prize: (k: Prize) => st.had(`prize|${k}`) ?? st.sprite(`prize|${k}`, PRIZE_BOX, (g) => prize(g, k)),
    bed: () => st.had('bed') ?? st.sprite('bed', BED_BOX, bed),
    cheese: () => st.had('cheese') ?? st.sprite('cheese', CHEESE_BOX, cheese),
    cageFloor: () => st.had('cage0') ?? st.sprite('cage0', CAGE_BOX, cageFloor),
    cageBars: () => st.had('cage1') ?? st.sprite('cage1', CAGE_BOX, cageBars),
    vac: () => st.had('vac') ?? st.sprite('vac', VAC_BOX, vac),
    pawprint: () => st.had('print') ?? st.sprite('print', PAW_BOX, paw),
    board: (bare: boolean) => st.had(`board|${bare}`) ?? st.sprite(`board|${bare}`, BOARD_BOX, (g) => board(g, bare)),
    clock: () => st.had('clock') ?? st.sprite('clock', CLOCK_BOX, clockFace),
  };

  const q = [0, 0, 0, 0, 0, 0, 0, 0];
  function rect(x0: number, y0: number, x1: number, y1: number, color: string, alpha = 1): void {
    q[0] = q[6] = x0;
    q[1] = q[3] = y0;
    q[2] = q[4] = x1;
    q[5] = q[7] = y1;
    st.flat(q, color, alpha);
  }

  /** The room of this night, painted the first time it is asked for. */
  function room(): WebGLTexture {
    const k = Math.min(Math.ceil(sc.view.sharp * sc.dpr * 4) / 4, Math.min(ROOM_MAX, st.longest) / (HOUSE_W + RIM * 2));
    const had = mine.room;
    // (sharp enough already: a screen that steps its picture down paints nothing again)
    if (had && had.house === sc.house && had.k >= k) return had.tex;
    const t0 = performance.now();
    if (had) gl.deleteTexture(had.tex);
    const tex = textureFrom(gl, roomPicture(sc.house, k));
    mine.room = { house: sc.house, k, tex };
    roomMs = performance.now() - t0;
    return tex;
  }
  function floor(): void {
    const { batch } = st;
    batch.texture(room());
    batch.blend(false);
    batch.quad4(-RIM, -RIM, HOUSE_W + RIM, -RIM, HOUSE_W + RIM, HOUSE_H + RIM, -RIM, HOUSE_H + RIM, 0, 0, 1, 1, 1, 1, 1, 1);
    batch.blend(true);
    batch.texture(st.atlas.texture());
  }

  function boards(): void {
    sc.house.boards.forEach((b, i) => st.put(S.board(sc.bare[i]), b.x + b.w / 2, b.y + b.h / 2, b.w / 120));
  }

  /** The fridge, open: what is in it, and its door. */
  function fridge(): void {
    if (!sc.fridgeOpen) return;
    for (const s of sc.house.solids) {
      if (s.style !== 'fridge') continue;
      const y1 = s.y + s.h;
      rect(s.x, y1 - 24, s.x + s.w, y1, '#fff6d0');
      for (const [x, c] of [[0.14, '#7bbf5a'], [0.26, '#fff'], [0.36, '#e8574a'], [0.66, '#f0c45a'], [0.8, '#5f8fb8'], [0.9, '#fff']] as const) rect(s.x + s.w * x - 8, y1 - 19, s.x + s.w * x + 8, y1 - 3, c);
      rect(s.x - 14, y1 - 6, s.x + 8, y1 + 100, INK);
      rect(s.x - 10, y1 - 2, s.x + 4, y1 + 96, '#eef3f6');
      rect(s.x + 1, y1 + 4, s.x + 4, y1 + 90, '#c9d5de');
    }
  }

  function thing(o: SceneItem): void {
    const { r } = ITEMS[o.kind];
    if (o.placed) return st.put(S.item(o.kind), o.x, o.y, 1);
    const lift = o.held === 'lift' ? 9 : 0;
    st.oval(o.x + 4, o.y + 7 + lift, r * 1.02, r * 0.95, INK, 0.25);
    if (o.near) st.ring(o.x, o.y, r + 8, 5, SUN, 0.75 + Math.sin(sc.now / 130) * 0.25);
    const shake = o.held === 'drag' ? Math.sin(sc.now / 28) * 0.04 : 0;
    st.putTurned(S.item(o.kind), o.x, o.y - lift, 1 + lift * 0.006, shake);
  }

  /** Caught: the mouse, behind bars, and how long it still has to sit there. */
  function caged(o: SceneMouse): void {
    rect(o.x - 24, o.y - 20, o.x + 34, o.y + 37, INK, 0.25);
    st.put(S.cageFloor(), o.x, o.y);
    st.putTurned(S.mouse(o.color, o.blink ? 'blink' : 'awake'), o.x, o.y - 1, 1.08, Math.PI / 2 + Math.sin(sc.now / 300) * 0.25);
    st.putTurned(S.cageBars(), o.x, o.y, 1, Math.sin(sc.now / 70) * 0.03);
    st.ring(o.x, o.y, 44, 7, INK, 0.5);
    st.ring(o.x, o.y, 44, 4.5, o.self ? SUN : HOT, 1, -Math.PI / 2, -Math.PI / 2 + Math.min(1, o.cage / CAGE_MS) * Math.PI * 2);
  }

  function runner(o: SceneMouse): void {
    if (o.cage > 0) return caged(o);
    const c = Math.cos(o.a);
    const s = Math.sin(o.a);
    const alpha = o.away ? 0.55 : 1;
    st.oval(o.x + 2, o.y + 5, 18, 13, INK, 0.25);
    if (o.self) {
      st.ring(o.x, o.y, 27, 5, INK, 0.45);
      st.ring(o.x, o.y, 27, 3, SUN, 1);
    }
    // a tail that swings as it runs
    let x = o.x - c * 17;
    let y = o.y - s * 17;
    for (let i = 1; i <= 6; i++) {
      const w = Math.sin(o.stride * 0.8 + sc.now / 260 - i * 0.7) * 5 * (0.4 + o.walk) * (i / 6);
      const nx = o.x - c * (17 + i * 4.6) - s * w;
      const ny = o.y - s * (17 + i * 4.6) + c * w;
      st.line(null, x, y, nx, ny, 5.4 - i * 0.4, INK, alpha);
      st.disc(nx, ny, 2.4 - i * 0.2, INK, alpha);
      x = nx;
      y = ny;
    }
    const mood = o.stun ? 'dizzy' : o.strain ? 'strain' : o.blink ? 'blink' : 'awake';
    // long as it leaps along, short as it lands; and shaking all over under a weight
    const shove = o.strain ? Math.sin(sc.now / 95 + o.x) * 0.06 : 0;
    const long = o.stretch + shove + Math.sin(o.stride * 2) * 0.075 * o.walk;
    const shake = o.strain ? Math.sin(sc.now / 21 + o.y) * 0.7 : 0;
    m.identity().translate(o.x + shake, o.y).rotate(o.stun ? sc.now / 90 : o.a + Math.sin(o.stride) * 0.09 * o.walk).scale(1.03 + long, 1.03 - long * 0.85);
    st.putThrough(m, S.mouse(o.color, mood), 0, 0, alpha);
    if (o.strain) for (let i = 0; i < 3; i++) {
      const t = (sc.now / 620 + i / 3 + o.x * 0.01) % 1;
      const a = o.a + Math.PI + (i - 1) * 0.95;
      st.disc(o.x + Math.cos(a) * (12 + t * 18), o.y - 8 + Math.sin(a) * (12 + t * 18) - Math.sin(t * Math.PI) * 9, 2.9 - t * 1.5, '#a8e4ff', 1 - t * t);
    }
    if (o.stun) for (let i = 0; i < 3; i++) st.disc(o.x + Math.cos(sc.now / 170 + i * 2.1) * 20, o.y - 22 + Math.sin(sc.now / 170 + i * 2.1) * 6, 4, SUN, 1);
  }

  /** A whole animal, and one part of it: the part is drawn through both. */
  const m = new Mat2d();
  const part = new Mat2d();
  /** A part `(u, v)` along the animal and across, turned by `turn` and a little bigger or smaller. */
  const limb = (s: Sprite | null, u: number, v: number, turn = 0, size = 1): void => st.putThrough(part.copy(m).translate(u, v).rotate(turn).scale(size, size), s, 0, 0);

  function pet(k: Kind): void {
    const o = sc.pets[k];
    const { now } = sc;
    const lift = Math.sin(Math.min(1, o.up) * Math.PI) * (o.up > 0 && o.up < 1 ? 60 : 0);
    const size = PET_SCALE * (1 + lift / 420 + o.up * 0.05);
    const long = PALS[k].a * PET_SCALE * 1.04;
    const wide = PALS[k].b * PET_SCALE * 1.15;
    const cc = Math.abs(Math.cos(o.a));
    const ss = Math.abs(Math.sin(o.a));
    st.oval(o.x + 5, o.y + 9 + lift * 0.4, long * cc + wide * ss, long * ss + wide * cc, INK, 0.24);
    const asleep = o.act === ACT_SLEEP;
    const strain = o.act === ACT_HEAVE || o.act === ACT_TUG;
    const pull = strain ? Math.sin(now / 150) * 0.045 : 0;
    m.identity().translate(o.x, o.y - lift).rotate(o.a).scale(size * (1 + o.stretch + pull), size * (1 - (o.stretch + pull) * 0.8));
    PAWS.forEach(([u, v], i) => {
      let step = Math.sin(o.stride + (i === 0 || i === 3 ? 0 : Math.PI)) * 13 * o.walk;
      // a paw out, tap, tap, at the prize
      if (o.act === ACT_NUDGE && i === 0) step = 46 + Math.sin(now / 160) * 16;
      if (strain) step += Math.sin(now / 45 + i * 2) * 5 - 8;
      // all four out, in the air
      if (lift) step += (i < 2 ? 1 : -1) * lift * 0.35;
      limb(S.paw(k), u + step, v);
    });
    const glad = o.act === ACT_HAPPY;
    const wag = asleep ? 0.5 : Math.sin(now / (glad ? 60 : k === DOG ? 110 : 420)) * (glad ? 0.55 : k === DOG ? 0.28 : 0.22);
    limb(S.tail(k), TAIL_AT[k], 0, wag);
    limb(S.body(k), 0, 0, strain ? Math.sin(now / 40) * 0.03 : Math.sin(o.stride) * 0.025 * o.walk, asleep ? 1 + Math.sin(now / 480) * 0.02 : 1);
    const nod = o.act === ACT_NUDGE ? 6 : strain ? -5 + Math.sin(now / 45) * 4 : Math.sin(o.stride * 2) * 2 * o.walk;
    const tilt = asleep ? 0.22 : glad ? Math.sin(now / 120) * 0.12 : 0;
    const head = (): void => limb(S.head(k, asleep || glad ? 'happy' : strain ? 'itchy' : o.blink ? 'blink' : 'calm'), HEAD_AT[k] + nod, 0, tilt);
    if (k === DOG) head();
    ([-1, 1] as const).forEach((s, i) => {
      const [u, v] = [EAR_AT[k][0], -s * EAR_AT[k][1]];
      st.putThrough(part.copy(m).translate(HEAD_AT[k] + nod, 0).rotate(tilt).translate(u, v).rotate(o.ears[i]).translate(-u, -v), S.ear(k, s), 0, 0);
    });
    if (k === CAT) head();
    if (asleep) for (let i = 0; i < 3; i++) {
      const t = (now / 1500 + i / 3) % 1;
      st.put(word('z', 'z', SIGN), m.x(HEAD_AT[k], 0) + 14 + t * 22, m.y(HEAD_AT[k], 0) - 20 - t * 34, 0.7 + t * 0.5, 1 - t);
    }
  }

  /** What has been dropped, lying on the floor. */
  function mess(): void {
    const { now, house } = sc;
    const [main, bits] = MESS[house.prize];
    for (const p of sc.puffs) {
      const t = now - p.at;
      if (t < 0 || (p.kind !== 'crumbs' && p.kind !== 'splat')) continue;
      const fade = Math.min(1, (PUFF_MS[p.kind] - t) / 1500);
      if (fade <= 0) continue;
      const size = p.size ?? 1;
      if (p.kind === 'splat') {
        const k = Math.min(1, t / 170);
        st.put(S.splat(house.prize), p.x, p.y, size * (k < 1 ? 0.25 + k * 0.9 : 1 + 0.15 * Math.max(0, 1 - (t - 170) / 160)), fade);
        continue;
      }
      const k = 1 - (1 - Math.min(1, t / 260)) ** 2;
      for (let i = 0; i < 8 * size; i++) {
        const a = i * 2.4 + p.x;
        const d = (5 + ((i * 7 + Math.floor(p.y)) % 5) * 4.4) * k * (0.6 + size * 0.4);
        st.disc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.8, 2.7, INK, 0.55 * fade);
        st.disc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.8, 1.9, p.size ? (i % 2 ? main : bits) : i % 2 ? '#ffd23f' : '#fff0b0', fade);
      }
    }
  }
  /** What flies up as it lands. */
  function drops(p: Puff, t: number): void {
    const size = p.size ?? 1;
    const [main, bits] = MESS[sc.house.prize];
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const k = Math.min(1, t / (380 + (i % 4) * 70));
      if (k >= 1) continue;
      const d = (60 + (i % 5) * 26) * size * k;
      const y = p.y + Math.sin(a) * d * 0.8 - Math.sin(k * Math.PI) * (46 + (i % 3) * 22) * size;
      st.disc(p.x + Math.cos(a) * d, y, 6.4 - k * 2, INK, 1);
      st.disc(p.x + Math.cos(a) * d, y, 4.6 - k * 2, i % 3 ? main : bits, 1);
    }
  }

  function snack(): void {
    const { prize: p, now, house } = sc;
    const lift = p.up > 0 && p.up < 1 ? Math.sin(p.up * Math.PI) * 22 : 0;
    st.oval(p.x + 4, p.y + 8 + lift, 54, 40, INK, 0.24);
    if (p.state === PRIZE_CARRIED) st.oval(p.x, p.y, 58, 43, SUN, 0.18);
    st.putTurned(S.prize(house.prize), p.x + (p.wobble ? Math.sin(now / 40) * 2.5 : 0), p.y - lift, p.state === PRIZE_HOME ? 1.15 : 1, p.wobble ? Math.sin(now / 90) * 0.07 : 0);
    if (p.state !== PRIZE_CARRIED && p.state !== PRIZE_HOME && !p.wobble) st.dashRing(p.x, p.y, 68 + Math.sin(now / 240) * 3, 4, SUN, 0.75, 13, 10, now / 40);
  }

  /** A bubble over a head: what they are waiting for. */
  function bubble(k: Kind, sx: (x: number) => number, sy: (y: number) => number, scale: number): void {
    const o = sc.pets[k];
    if (!o.wants) return;
    const x = Math.max(44, Math.min(sc.view.cw - 44, sx(o.x) + 34 * scale + 22));
    const y = Math.max(118, sy(o.y) - 62 * scale - 34 + Math.sin(sc.now / 260) * 3);
    const px = sx(o.x) + 16 * scale;
    const py = sy(o.y) - 34 * scale;
    st.disc(px + (x - px) * 0.35, py + (y + 18 - py) * 0.45, 7, INK, 1);
    st.disc(px + (x - px) * 0.35, py + (y + 18 - py) * 0.45, 4.5, PAPER, 1);
    st.circle(x, y, 31, INK, 1);
    st.circle(x, y, 27.5, PAPER, 1);
    if (o.wants === 'mice') st.put(S.pawprint(), x, y, 1);
    else st.put(S.item(o.wants), x, y, 21 / ITEMS[o.wants].r);
  }

  return {
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws, room ${Math.round(roomMs)} ms`,
    stale() {
      st.stale();
    },
    draw(scene) {
      if (st.lost()) return;
      sc = scene;
      const { now, view, dpr, house } = sc;
      const { cw, ch, scale } = view;
      const world = clipTransform(scale * dpr, dpr * (cw / 2 - view.x * scale), dpr * (ch / 2 - view.y * scale), gl.drawingBufferWidth, gl.drawingBufferHeight);
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const px = scale * dpr;
      const { batch } = st;
      // baked for the nearest this night's camera comes, so coming and going bakes nothing again
      st.frame(Math.min(3, Math.ceil(view.sharp * dpr * 4) / 4), px);

      // (the lightmap goes first: a phone's GPU, or a TV's, would have to put the screen's picture away for it)
      lights.paint(sc);
      gl.viewport(0, 0, w, h);
      gl.clearColor(beyond[0], beyond[1], beyond[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      batch.begin(world);

      floor();
      boards();
      st.put(S.bed(), house.bed.x, house.bed.y);
      for (const s of sc.slots) {
        const { r } = ITEMS[s.kind];
        const beat = s.now ? 0.5 + Math.sin(now / 150) * 0.5 : 0;
        const color = s.mine ? GO : s.now ? SUN : PAPER;
        st.circle(s.x, s.y, r + 9, color, s.now || s.mine ? 0.16 + beat * 0.18 : 0.1);
        st.dashRing(s.x, s.y, r + 9 + beat * 4, 5, INK, 0.5, 13, 9, now / 45);
        st.dashRing(s.x, s.y, r + 9 + beat * 4, 3.4, color, 1, 13, 9, now / 45);
        st.put(S.item(s.kind), s.x, s.y, 0.82, 0.42);
      }
      for (const p of sc.pads) {
        const full = p.on >= p.need;
        const color = p.good === false ? HOT : full ? GO : p.now ? SUN : PAPER;
        st.circle(p.x, p.y, p.r, color, p.now || full ? 0.24 : 0.1);
        st.dashRing(p.x, p.y, p.r, 5.5, INK, 0.5, 18, 12, -now / 40);
        st.dashRing(p.x, p.y, p.r, 3.6, color, 1, 18, 12, -now / 40);
        if (p.k >= 0) st.ring(p.x, p.y, p.r - 9, 8, GO, 1, -Math.PI / 2, -Math.PI / 2 + p.k * Math.PI * 2);
        if (p.k < 0) st.put(S.pawprint(), p.x, p.y - 8, 1.25, 0.5);
      }
      mess();
      // the books already stacked lie on top of one another
      const stack = new Map<string, number>();
      for (const o of sc.items) {
        if (!o.placed) continue;
        const key = `${o.x},${o.y}`;
        const n = stack.get(key) ?? 0;
        stack.set(key, n + 1);
        st.putTurned(S.item(o.kind), o.x + n * 2, o.y - n * 9, 1, n * 0.25);
      }
      house.cheese.forEach(([x, y], i) => sc.cheese[i] && st.put(S.cheese(), x, y + Math.sin(now / 420 + i) * 2));
      fridge();
      house.doors.forEach((d, i) => {
        const open = sc.doors[i];
        // it swings back against the wall
        const y1 = d.y + d.h * (1 - open * 0.86);
        rect(d.x - 4, d.y - 2, d.x + d.w + 4, y1 + 2, INK);
        rect(d.x, d.y + 2, d.x + d.w, y1 - 2, open > 0.5 ? '#8fe08f' : '#ff9478');
        if (open < 0.5) st.disc(d.x + d.w / 2, d.y + d.h * 0.8, 6, SUN, 1);
      });
      if (house.clock && sc.chime) {
        const { x, y } = house.clock;
        if (sc.chime.on) for (let i = 0; i < 3; i++) st.ring(x, y, 40 + ((now / 7 + i * 60) % 180), 6, SUN, 1 - ((now / 7 + i * 60) % 180) / 180);
        st.putTurned(S.clock(), x, y, 1, sc.chime.on ? Math.sin(now / 35) * 0.05 : 0);
        const a = -Math.PI / 2 + sc.chime.k * Math.PI * 2;
        st.ring(x, y, 20, 9, sc.chime.on ? GO : '#ffb26b', 0.85, -Math.PI / 2, a);
        st.line(null, x, y, x + Math.cos(a) * 27, y + Math.sin(a) * 27, 4.5, INK, 1);
        st.disc(x, y, 4.5, INK, 1);
      }

      const upHigh = sc.prize.up > 0;
      if (upHigh) snack();
      for (const o of sc.items) if (!o.placed && o.held === 'no') thing(o);
      for (const o of sc.mice) if (!o.self) runner(o);
      for (const o of sc.items) if (o.held !== 'no') thing(o);
      if (sc.vac) {
        st.oval(sc.vac.x + 3, sc.vac.y + 7, 36, 34, INK, 0.25);
        st.putTurned(S.vac(), sc.vac.x, sc.vac.y, 1, sc.vac.a + Math.sin(now / 300) * 0.06);
      }
      if (!upHigh && sc.prize.state !== PRIZE_CARRIED) snack();
      pet(CAT);
      if (sc.prize.state === PRIZE_CARRIED) snack();
      pet(DOG);
      for (const o of sc.mice) if (o.self) runner(o);

      lights.lay(sc);
      batch.begin(world);
      batch.texture(st.atlas.texture());
      lights.shafts(sc);
      lights.glints(sc);
      // flames are brighter than anything they light
      candlesOf(house).forEach(([x, y], i) => {
        const f = flicker(now, i);
        lights.glow(x, y, 74 * f, [1, 0.55, 0.18], 0.42);
        st.oval(x + Math.sin(now / 130 + i) * 0.8, y - 2, 4.6, 7.5 * f, '#ff9b3d', 1);
        st.oval(x + Math.sin(now / 130 + i) * 0.8, y - 1, 2.5, 4.6 * f, '#fff3b0', 1);
      });
      const { trail } = sc;
      if (trail) {
        let t = 40 + ((now / 12) % 26);
        for (let i = 1; i < trail.length; i++) {
          const p = trail[i - 1];
          const q1 = trail[i];
          const d = Math.hypot(q1.x - p.x, q1.y - p.y);
          for (; t < d; t += 26) st.disc(p.x + ((q1.x - p.x) * t) / d, p.y + ((q1.y - p.y) * t) / d, 4, GO, 0.85);
          t -= d;
        }
      }
      for (const p of sc.puffs) {
        const t = (now - p.at) / PUFF_MS[p.kind];
        if (t < 0 || t >= 1 || p.kind === 'crumbs') continue;
        if (p.kind === 'splat') {
          drops(p, now - p.at);
          continue;
        }
        if (p.kind === 'noise') {
          for (let i = 0; i < 3; i++) st.ring(p.x, p.y, 18 + t * 90 + i * 16, 5, PAPER, (1 - t) * 0.7);
          continue;
        }
        for (let i = 0; i < 9; i++) {
          const a = i * 0.7 + p.x;
          const d = (p.kind === 'star' ? 62 : 26) * Math.sqrt(t) * (0.7 + (i % 3) * 0.2);
          st.disc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, (p.kind === 'star' ? 7 : 5) * (1 - t) + 1, p.kind === 'star' ? SUN : PAPER, 1 - t);
        }
      }

      // everything below is drawn in screen pixels
      batch.begin(clipTransform(dpr, 0, 0, w, h));
      batch.texture(st.atlas.texture());
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      if (scale > 0.55) for (const o of sc.mice) if (!o.self && o.name) st.put(word(`name|${o.name}`, o.name, NAME), sx(o.x), sy(o.y) - 24 * scale - 5, 1, o.away ? 0.5 : 0.9);
      for (const o of sc.mice) {
        if (o.cage <= 0) continue;
        const text = o.self ? String(Math.ceil(Math.min(CAGE_MS, o.cage) / 1000)) : 'Free me!';
        st.put(word(`cage|${text}`, text, { ...SIGN, color: SUN }), sx(o.x), sy(o.y) + 46 * scale + 14 + Math.sin(now / 200) * 2);
      }
      for (const o of sc.items) {
        if (o.held === 'no' || !o.need || (o.need < 2 && o.on < 2)) continue;
        const text = o.on >= o.need ? `${o.on} lifting` : `${o.on} of ${o.need}`;
        st.put(word(`on|${text}|${o.on >= o.need}`, text, { ...SIGN, color: o.on >= o.need ? GO : '#ff9a8a' }), sx(o.x), sy(o.y) - (ITEMS[o.kind].r + 14) * scale - 6);
      }
      for (const p of sc.pads) {
        if (!p.now && p.on === 0) continue;
        const text = p.good === false ? 'Wait for the clock…' : p.on >= p.need ? (p.k >= 0 ? 'HEAVE!' : p.good ? 'Now!' : 'Open!') : `${p.good ? 'NOW! ' : ''}${p.on} of ${p.need} mice`;
        st.put(word(`pad|${text}|${p.on >= p.need}`, text, { ...SIGN, color: p.good === false ? '#ff9a8a' : p.on >= p.need ? GO : SUN }), sx(p.x), sy(p.y) + (p.k >= 0 ? p.r + 4 : 30) * scale + 14);
      }
      for (const k of [CAT, DOG] as const) bubble(k, sx, sy, scale);
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT_MS;
        if (t < 0 || t >= 1) continue;
        const key = `float|${f.big ? 1 : 0}|${f.color}|${f.text}`;
        const pop = f.big ? 1 + Math.max(0, 0.35 - t) : 1;
        st.put(st.had(key) ?? st.word(key, () => bakeText(f.text, { ...(f.big ? SHOUT : FLOAT), color: f.color }, sc.dpr)), Math.min(cw - 80, Math.max(80, sx(f.x))), Math.min(ch - 40, Math.max(120, sy(f.y))) - t * 40, pop, 1 - t * t);
      }
      // arrows to what is off the edge
      for (const p of sc.pointers) {
        const x = sx(p.x);
        const y = sy(p.y);
        const m = 34;
        const top = 104;
        if (x > 0 && x < cw && y > 60 && y < ch) continue;
        const px0 = Math.min(cw - m, Math.max(m, x));
        const py0 = Math.min(ch - m, Math.max(top, y));
        const a = Math.atan2(y - py0, x - px0);
        const tip = (r: number, da: number): [number, number] => [px0 + Math.cos(a + da) * r, py0 + Math.sin(a + da) * r];
        st.disc(px0, py0, 17, INK, 1);
        st.poly(null, [...tip(27, 0), ...tip(16, 0.75), ...tip(16, -0.75)], INK);
        st.disc(px0, py0, 13.5, p.color, 1);
        const half = p.text.length * 4.6 + 8;
        st.put(word(`point|${p.text}`, p.text, SIGN), Math.max(half, Math.min(cw - half, px0)), py0 + (py0 > ch - 70 ? -28 : 36), 1, 0.95);
      }
      calls = st.end();
    },
  };
}
