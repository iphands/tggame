/** The tower drawn by the GPU: the game's only drawing (`base/src/client/gl/guard.ts` says so where there is none). */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { Mat2d } from '@tggame/base/client/gl/mat';
import { theStage, type Sprite } from '@tggame/base/client/gl/stage';
import { bakeText, type Hand } from '@tggame/base/client/label';
import { TOWER_W, metres } from '../../../shared/src/constants';
import { TOWER, ledgeX } from '../../../shared/src/tower';
import { CAT_BOX, INK, LEDGE_LOOK, PAPER, SUN, cat, type Pose } from '../art';
import { NAME, PUFF_MS, SIGN, type Renderer, type Scene } from '../scene';

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export const glCan = (): boolean => !!theStage();

/** The sky, from the ground up: how high each band begins, as a part of the tower, and its colour. */
const SKY = [[0, '#ffe3ad'], [0.16, '#ffd08f'], [0.34, '#ffb67a'], [0.54, '#ff9f6e'], [0.76, '#e9807a'], [0.93, '#c26a86']] as const;
/** Two rows of far roofs, that go by more slowly than the tower does. */
const FAR = [{ k: 0.18, base: 420, color: '#c98a9e' }, { k: 0.34, base: 210, color: '#96638c' }] as const;

export function createGlRenderer(): Renderer | null {
  const got = theStage();
  if (!got) return null;
  const st = got;
  const { gl, canvas } = st;
  const m = new Mat2d();
  let calls = 0;
  const night = colorOf('#7a3f63');

  const word = (key: string, text: string, hand: Hand, dpr: number): Sprite | null => st.had(key) ?? st.word(key, () => bakeText(text, hand, dpr));
  const catOf = (color: string, pose: Pose, frame: number): Sprite | null => {
    const key = `cat|${color}|${pose}|${frame}`;
    return st.had(key) ?? st.sprite(key, CAT_BOX, (g) => cat(g, color, pose, frame));
  };
  const q = [0, 0, 0, 0, 0, 0, 0, 0];
  function rect(x0: number, y0: number, x1: number, y1: number, color: string, alpha = 1): void {
    q[0] = q[6] = x0;
    q[1] = q[3] = y0;
    q[2] = q[4] = x1;
    q[5] = q[7] = y1;
    st.flat(q, color, alpha);
  }

  return {
    canvas,
    alive: () => st.alive(),
    stale: () => st.stale(),
    info: () => `${calls} calls`,
    draw(sc: Scene) {
      if (st.lost()) return;
      const { view, dpr, now } = sc;
      const { cw, ch, scale } = view;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      st.frame(Math.min(3, Math.ceil(scale * dpr * 4) / 4), scale * dpr);
      gl.viewport(0, 0, w, h);
      gl.clearColor(night[0], night[1], night[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const { batch } = st;
      batch.begin(clipTransform(scale * dpr, dpr * (cw / 2 - view.x * scale), dpr * (ch / 2 - view.y * scale), w, h));
      batch.texture(st.atlas.texture());
      const hw = cw / 2 / scale;
      const hh = ch / 2 / scale;
      const [x0, x1, y0, y1] = [view.x - hw, view.x + hw, view.y - hh, view.y + hh];

      SKY.forEach(([from, color], i) => {
        const bottom = i ? -from * TOWER.height : y1;
        const top = i < SKY.length - 1 ? -SKY[i + 1][0] * TOWER.height : y0;
        if (top < y1 && bottom > y0) rect(x0, Math.max(y0, top), x1, Math.min(y1, bottom), color);
      });
      for (const { k, base, color } of FAR) {
        // (it moves by the part `k` of what the camera does, so it is anchored to where the camera is)
        const lift = view.y * (1 - k);
        for (let i = Math.floor((x0 - 200) / 190); i * 190 < x1; i++) {
          const x = i * 190;
          const y = lift - base - ((i * 7919) % 5) * 22;
          if (y > y1) continue;
          st.poly(null, [x, y + 60, x + 95, y, x + 190, y + 60], color);
          rect(x, y + 60, x + 190, Math.max(y1, y + 61), color);
        }
      }
      // either side of the tower: walls
      rect(x0, y0, 0, y1, INK, 0.26);
      rect(TOWER_W, y0, x1, y1, INK, 0.26);
      rect(-5, y0, 0, y1, INK, 0.6);
      rect(TOWER_W, y0, TOWER_W + 5, y1, INK, 0.6);

      TOWER.ledges.forEach((l, i) => {
        const y = -l.h;
        if (y > y1 + 10 || y < y0 - 90) return;
        const look = LEDGE_LOOK[l.kind];
        const x = l.kind === 'ground' ? x0 : ledgeX(l, sc.tick);
        const end = l.kind === 'ground' ? x1 : x + l.w;
        if (l.moves) for (const at of [x + 14, end - 14]) rect(at - 1.5, Math.max(y0, y - 190), at + 1.5, y, INK, 0.5);
        rect(x - 2.5, y - 2.5, end + 2.5, y + look.deep + 2.5, INK);
        rect(x, y, end, y + look.deep, look.body);
        rect(x, y, end, y + Math.min(11, look.deep), look.top);
        if (i === TOWER.goal) {
          // the top shelf, and what is on it
          rect(x + l.w / 2 - 15, y - 40, x + l.w / 2 + 15, y, INK);
          rect(x + l.w / 2 - 12, y - 37, x + l.w / 2 + 12, y - 2.5, '#e2f5ff');
          rect(x + l.w / 2 - 12, y - 25, x + l.w / 2 + 12, y - 2.5, '#5dbbff');
        }
      });

      for (const p of sc.puffs) {
        const t = (now - p.at) / PUFF_MS;
        if (t < 0 || t > 1) continue;
        const out = (p.wide ? 34 : 20) * Math.sqrt(t);
        for (const s of [-1, -0.45, 0.45, 1]) st.disc(p.x + s * out, p.y - 3 - Math.abs(s) * 4 * t, 6 * (1 - t) + 1, PAPER, 0.8 * (1 - t));
      }
      const inView = sc.cats.filter((c) => c.y > y0 - 10 && c.y < y1 + 80);
      for (const c of inView) st.putThrough(m.identity().translate(c.x, c.y).scale(c.left ? -1 : 1, 1), catOf(c.color, c.pose, c.frame), 0, 0, c.away ? 0.45 : 1);

      // words, at the size of the screen
      batch.begin(clipTransform(dpr, 0, 0, w, h));
      batch.texture(st.atlas.texture());
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      for (let mark = 500; mark < TOWER.height; mark += 500) if (-mark > y0 && -mark < y1) st.put(word(`m|${mark}`, `${metres(mark)} m`, SIGN, dpr), Math.max(34, sx(0) + 34), sy(-mark), 1, 0.65);
      for (const c of inView) if (!c.self && c.name) st.put(word(`name|${c.name}`, c.name, NAME, dpr), sx(c.x), sy(c.y) - 62 * scale - 3, 1, c.away ? 0.5 : 0.9);
      const own = inView.find((c) => c.self);
      if (own) {
        // which one is me, whatever else is going on
        const y = sy(own.y) - 70 * scale + Math.sin(now / 260) * 2;
        st.poly(null, [sx(own.x) - 10, y - 12, sx(own.x) + 10, y - 12, sx(own.x), y + 3], INK);
        st.poly(null, [sx(own.x) - 6.5, y - 10, sx(own.x) + 6.5, y - 10, sx(own.x), y - 0.5], SUN);
      }
      calls = st.end();
    },
  };
}
