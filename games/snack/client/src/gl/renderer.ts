/**
 * The house drawn by the GPU: the game's only drawing. A screen with no WebGL is told it cannot
 * show the game (`base/src/client/gl/guard.ts`).
 *
 * Jean Ralphio and Obie are base's `pals`, and the small things `art.ts`'s, each baked once into the
 * stage's atlas. The floor, the furniture, the light and the markers are drawn flat from base's
 * `gl/stage.ts`.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { theStage, type Sprite } from '@tggame/base/client/gl/stage';
import { bakeText } from '@tggame/base/client/label';
import { HEAD_AT, PALS, PAWS, PET_BOX, TAIL_AT, petBody, petHead, petPaw, petTail, type Kind } from '@tggame/base/client/pals';
import { CAGE_MS, CAT, DOG, HOUSE_H, HOUSE_W, ITEMS, PET_SCALE, type ItemKind } from '../../../shared/src/constants';
import type { Prize, Solid } from '../../../shared/src/houses';
import { ACT_HAPPY, ACT_HEAVE, ACT_NUDGE, ACT_SLEEP, ACT_TUG, PRIZE_CARRIED, PRIZE_HOME } from '../../../shared/src/types';
import {
  BED_BOX, BOARD, BOARD_2, CAGE_BOX, CHEESE_BOX, CLOCK_BOX, DARK, FLOOR, FLOOR_2, GO, HOT, INK, LAMP, MOUSE_BOX, PAPER, PAW_BOX, PLANT_BOX, PRIZE_BOX, SUN, VAC_BOX, WALL, bed, cageBars, cageFloor, cheese, clockFace, item, itemBox, mouse, paw, plant, prize, vac,
} from '../art';
import { FLOAT, FLOAT_MS, NAME, PUFF_MS, SHOUT, SIGN, type Renderer, type Scene, type SceneItem, type SceneMouse } from '../scene';

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(): boolean {
  return !!theStage();
}

/** How each piece of furniture is painted: its top, and the darker side of it that faces us. */
const WOOD: Record<Solid['style'], [top: string, side: string]> = {
  counter: ['#d8c9b4', '#8d6f5b'], stove: ['#565b78', '#3a3e57'], fridge: ['#dfe8f2', '#9fb0c4'], table: ['#b97a4b', '#84502f'], wall: [WALL, '#33365f'],
  sofa: ['#4f8f8b', '#356462'], shelf: ['#a86f48', '#754628'], mantel: ['#c9bfd4', '#8b7fa0'], dresser: ['#9a6a8d', '#69445f'], plant: ['#b5673f', '#7d4326'],
};

/** The renderer, or null where WebGL is not to be had. */
export function createGlRenderer(): Renderer | null {
  const got = theStage();
  if (!got) return null;
  const st = got;
  const { gl, canvas } = st;
  let calls = 0;
  let sc: Scene;
  const beyond = colorOf(DARK);

  const word = (key: string, text: string, hand: typeof NAME): Sprite | null => st.had(key) ?? st.word(key, () => bakeText(text, hand, sc.dpr));
  const S = {
    body: (k: Kind) => st.had(`body|${k}`) ?? st.sprite(`body|${k}`, PET_BOX.body, (g) => petBody(g, k), st.k * PET_SCALE),
    head: (k: Kind, shut: boolean) => st.had(`head|${k}|${shut}`) ?? st.sprite(`head|${k}|${shut}`, PET_BOX.head, (g) => petHead(g, k, shut ? 'happy' : 'calm'), st.k * PET_SCALE),
    tail: (k: Kind) => st.had(`tail|${k}`) ?? st.sprite(`tail|${k}`, PET_BOX.tail, (g) => petTail(g, k), st.k * PET_SCALE),
    paw: (k: Kind) => st.had(`paw|${k}`) ?? st.sprite(`paw|${k}`, PET_BOX.paw, (g) => petPaw(g, k), st.k * PET_SCALE),
    mouse: (color: string, dizzy: boolean) => st.had(`mouse|${color}|${dizzy}`) ?? st.sprite(`mouse|${color}|${dizzy}`, MOUSE_BOX, (g) => mouse(g, color, dizzy)),
    item: (k: ItemKind) => st.had(`item|${k}`) ?? st.sprite(`item|${k}`, itemBox(k), (g) => item(g, k)),
    prize: (k: Prize) => st.had(`prize|${k}`) ?? st.sprite(`prize|${k}`, PRIZE_BOX, (g) => prize(g, k)),
    bed: () => st.had('bed') ?? st.sprite('bed', BED_BOX, bed),
    cheese: () => st.had('cheese') ?? st.sprite('cheese', CHEESE_BOX, cheese),
    cageFloor: () => st.had('cage0') ?? st.sprite('cage0', CAGE_BOX, cageFloor),
    cageBars: () => st.had('cage1') ?? st.sprite('cage1', CAGE_BOX, cageBars),
    vac: () => st.had('vac') ?? st.sprite('vac', VAC_BOX, vac),
    pawprint: () => st.had('print') ?? st.sprite('print', PAW_BOX, paw),
    plant: () => st.had('plant') ?? st.sprite('plant', PLANT_BOX, plant),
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

  function floor(): void {
    rect(-26, -26, HOUSE_W + 26, HOUSE_H + 26, INK);
    rect(-20, -20, HOUSE_W + 20, HOUSE_H + 20, WALL);
    rect(-5, -5, HOUSE_W + 5, HOUSE_H + 5, INK);
    rect(0, 0, HOUSE_W, HOUSE_H, FLOOR);
    for (let y = 0; y < HOUSE_H; y += 100) for (let x = (y / 100) % 2 ? 100 : 0; x < HOUSE_W; x += 200) rect(x, y, Math.min(HOUSE_W, x + 100), y + 100, FLOOR_2);
    // the moon, through three windows
    for (const x of [140, 720, 1300]) {
      q[0] = x;
      q[1] = 180;
      q[2] = x + 150;
      q[3] = 180;
      q[4] = x + 300;
      q[5] = 620;
      q[6] = x + 150;
      q[7] = 620;
      st.flat(q, '#dfe6ff', 0.13);
    }
  }

  function boards(): void {
    sc.house.boards.forEach((b, i) => {
      rect(b.x - 4, b.y - 4, b.x + b.w + 4, b.y + b.h + 4, INK, 0.75);
      const n = 4;
      const h = b.h / n;
      for (let j = 0; j < n; j++) rect(b.x, b.y + j * h + 1.5, b.x + b.w, b.y + (j + 1) * h - 1.5, j % 2 ? BOARD : BOARD_2);
      if (!sc.bare[i]) return;
      for (const [x, y, l] of [[0.16, 0.12, 0.3], [0.55, 0.4, 0.34], [0.2, 0.64, 0.26], [0.6, 0.88, 0.24]]) st.line(null, b.x + x * b.w, b.y + y * b.h, b.x + (x + l) * b.w, b.y + (y + 0.02) * b.h, 3, INK, 0.7);
    });
  }

  function solid(s: Solid): void {
    const [top, face] = WOOD[s.style];
    const x1 = s.x + s.w;
    const y1 = s.y + s.h;
    const lip = s.style === 'wall' ? 10 : 24;
    rect(s.x + 8, s.y + 12, x1 + 12, y1 + 14, INK, 0.22);
    rect(s.x - 4, s.y - 4, x1 + 4, y1 + 4, INK);
    rect(s.x, s.y, x1, y1, face);
    rect(s.x, s.y, x1, y1 - lip, top);
    rect(s.x, y1 - lip - 3, x1, y1 - lip, INK, 0.7);
    const cx = (s.x + x1) / 2;
    const cy = (s.y + y1 - lip) / 2;
    switch (s.style) {
      case 'counter':
        for (let x = s.x + 60; x < x1 - 20; x += 110) st.disc(x, y1 - lip / 2, 4, SUN, 0.9);
        // the sink
        rect(x1 - 150, s.y + 18, x1 - 50, y1 - lip - 18, INK, 0.8);
        rect(x1 - 146, s.y + 22, x1 - 54, y1 - lip - 22, '#9db4cc');
        st.disc(x1 - 100, cy, 5, INK, 0.6);
        break;
      case 'stove':
        for (const [x, y] of [[0.28, 0.3], [0.72, 0.3], [0.28, 0.74], [0.72, 0.74]]) {
          st.ring(s.x + s.w * x, s.y + (s.h - lip) * y, 15, 5, INK, 1);
          st.disc(s.x + s.w * x, s.y + (s.h - lip) * y, 6, '#7a80a0', 1);
        }
        break;
      case 'fridge':
        rect(s.x, y1 - lip, x1, y1, sc.fridgeOpen ? '#ffe9a8' : face);
        if (sc.fridgeOpen) {
          // its light spills out over the floor
          q[0] = s.x + 10;
          q[1] = q[3] = y1 + 4;
          q[2] = x1 - 10;
          q[4] = x1 + 20;
          q[5] = q[7] = y1 + 150;
          q[6] = s.x - 60;
          st.flat(q, '#fff0b8', 0.3);
          rect(s.x - 14, y1 - 6, s.x + 6, y1 + 96, INK);
          rect(s.x - 10, y1 - 2, s.x + 2, y1 + 92, top);
        } else rect(s.x + 14, y1 - lip + 7, s.x + 80, y1 - lip + 14, INK, 0.7);
        break;
      case 'table':
        st.circle(cx - s.w * 0.24, cy, 27, INK, 1);
        st.circle(cx - s.w * 0.24, cy, 23.5, PAPER, 1);
        st.ring(cx - s.w * 0.24, cy, 15, 2.5, '#9db4cc', 1);
        st.circle(cx + s.w * 0.24, cy - 6, 19, INK, 1);
        st.circle(cx + s.w * 0.24, cy - 6, 15.5, '#ff9478', 1);
        break;
      case 'sofa':
        for (let i = 0; i < 2; i++) {
          rect(s.x + 16 + (i * (s.w - 24)) / 2, s.y + 14, s.x + 8 + ((i + 1) * (s.w - 24)) / 2, y1 - lip - 12, INK, 0.8);
          rect(s.x + 19 + (i * (s.w - 24)) / 2, s.y + 17, s.x + 5 + ((i + 1) * (s.w - 24)) / 2, y1 - lip - 15, '#6db3ae');
        }
        break;
      case 'shelf':
      case 'dresser':
        for (let x = s.x + 22, i = 0; x < x1 - 30; x += 34, i++) {
          if (Math.abs(x - sc.house.at.x) < 95) continue;
          st.disc(x, cy, 15, INK, 1);
          st.disc(x, cy, 11.5, ['#ff9478', '#8fd05f', '#ffd23f', '#7bdff2'][i % 4], 1);
        }
        break;
      case 'mantel':
        for (let x = s.x + 40, i = 0; x < x1 - 30; x += 130, i++) {
          if (Math.abs(x - sc.house.at.x) < 95) continue;
          st.disc(x, cy, 10, INK, 1);
          st.disc(x, cy, 7, PAPER, 1);
          st.circle(x, cy, 26 + Math.sin(sc.now / 140 + i) * 3, SUN, 0.16);
          st.disc(x, cy, 3, HOT, 1);
        }
        break;
      case 'plant':
        st.put(S.plant(), cx, cy + 6, Math.min(s.w, s.h) / 92);
        break;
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
    st.putTurned(S.mouse(o.color, false), o.x, o.y - 1, 1.08, Math.PI / 2 + Math.sin(sc.now / 300) * 0.25);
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
    const bob = 1 + Math.abs(Math.sin(o.stride)) * 0.07 * o.walk;
    st.putTurned(S.mouse(o.color, o.stun), o.x, o.y, bob, o.stun ? sc.now / 90 : o.a + Math.sin(o.stride) * 0.09 * o.walk, alpha);
    if (o.stun) for (let i = 0; i < 3; i++) st.disc(o.x + Math.cos(sc.now / 170 + i * 2.1) * 20, o.y - 22 + Math.sin(sc.now / 170 + i * 2.1) * 6, 4, SUN, 1);
  }

  function pet(k: Kind): void {
    const o = sc.pets[k];
    const { now } = sc;
    const lift = Math.sin(Math.min(1, o.up) * Math.PI) * (o.up > 0 && o.up < 1 ? 60 : 0);
    const size = PET_SCALE * (1 + lift / 420 + o.up * 0.05);
    const c = Math.cos(o.a) * size;
    const s = Math.sin(o.a) * size;
    const ox = o.x;
    const oy = o.y - lift;
    const X = (u: number, v: number): number => ox + u * c - v * s;
    const Y = (u: number, v: number): number => oy + u * s + v * c;
    const long = PALS[k].a * PET_SCALE * 1.04;
    const wide = PALS[k].b * PET_SCALE * 1.15;
    const cc = Math.abs(Math.cos(o.a));
    const ss = Math.abs(Math.sin(o.a));
    st.oval(o.x + 5, o.y + 9 + lift * 0.4, long * cc + wide * ss, long * ss + wide * cc, INK, 0.24);
    const asleep = o.act === ACT_SLEEP;
    const strain = o.act === ACT_HEAVE || o.act === ACT_TUG;
    const paw = S.paw(k);
    PAWS.forEach(([u, v], i) => {
      let step = Math.sin(o.stride + (i === 0 || i === 3 ? 0 : Math.PI)) * 13 * o.walk;
      // a paw out, tap, tap, at the prize
      if (o.act === ACT_NUDGE && i === 0) step = 46 + Math.sin(now / 160) * 16;
      if (strain) step += Math.sin(now / 45 + i * 2) * 5 - 8;
      st.putTurned(paw, X(u + step, v), Y(u + step, v), size, o.a);
    });
    const glad = o.act === ACT_HAPPY;
    const wag = asleep ? 0.5 : Math.sin(now / (glad ? 60 : k === DOG ? 110 : 420)) * (glad ? 0.55 : k === DOG ? 0.28 : 0.22);
    st.putTurned(S.tail(k), X(TAIL_AT[k], 0), Y(TAIL_AT[k], 0), size, o.a + wag);
    const breath = asleep ? 1 + Math.sin(now / 480) * 0.02 : 1;
    st.putTurned(S.body(k), ox, oy, size * breath, o.a + (strain ? Math.sin(now / 40) * 0.03 : 0));
    const nod = o.act === ACT_NUDGE ? 6 : strain ? -5 + Math.sin(now / 45) * 4 : 0;
    st.putTurned(S.head(k, asleep || glad), X(HEAD_AT[k] + nod, 0), Y(HEAD_AT[k] + nod, 0), size, o.a + (asleep ? 0.22 : glad ? Math.sin(now / 120) * 0.12 : 0));
    if (asleep) for (let i = 0; i < 3; i++) {
      const t = (now / 1500 + i / 3) % 1;
      st.put(word('z', 'z', SIGN), X(HEAD_AT[k], 0) + 14 + t * 22, Y(HEAD_AT[k], 0) - 20 - t * 34, (0.7 + t * 0.5) / 1, 1 - t);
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
    info: () => `gl max${st.longest} ${calls} draws`,
    stale() {
      st.stale();
    },
    draw(scene) {
      if (st.lost()) return;
      sc = scene;
      const { now, view, dpr, house } = sc;
      const { cw, ch, scale } = view;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const px = scale * dpr;
      const { batch } = st;
      // baked for the nearest this night's camera comes, so coming and going bakes nothing again
      st.frame(Math.min(3, Math.ceil(view.sharp * dpr * 4) / 4), px);

      gl.viewport(0, 0, w, h);
      gl.clearColor(beyond[0], beyond[1], beyond[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      batch.begin(clipTransform(px, dpr * (cw / 2 - view.x * scale), dpr * (ch / 2 - view.y * scale), w, h));
      batch.texture(st.atlas.texture());

      floor();
      boards();
      // the mouse hole
      st.oval(house.hole.x, house.hole.y, 34, 24, INK, 0.55);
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
      for (const s of house.solids) solid(s);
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

      if (sc.warn || sc.light > 0) {
        // from the stairs, at the right: a crack, and then all of it
        const k = sc.warn ? 0.1 + Math.abs(Math.sin(now / 90)) * 0.08 : 0.34 * sc.light;
        rect(-20, -20, HOUSE_W + 20, HOUSE_H + 20, LAMP, k);
      }
      for (const p of sc.puffs) {
        const t = (now - p.at) / PUFF_MS;
        if (t < 0 || t >= 1) continue;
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
