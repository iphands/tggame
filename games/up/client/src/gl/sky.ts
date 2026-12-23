/** Behind the tower: sunrise over the rooftops, broad daylight in Pigeon City, and space, one above the other. */
import type { Stage } from '@tggame/base/client/gl/stage';
import { TOWER_W } from '../../../shared/src/constants';
import type { Tower } from '../../../shared/src/tower';
import { INK, dark, mix, pale } from '../art/pen';
import type { ThingArt } from '../art/things';

type Eye = { x: number; y: number; x0: number; x1: number; y0: number; y1: number };
/** `k` sharp is more than enough for what is this far off. */
export type Put = (name: ThingArt, x: number, y: number, size: number, alpha?: number) => void;

const roll = (i: number, salt = 0): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const BLOCKS = ['#6f86c9', '#e58f7b', '#58a7a0', '#8b7cc8', '#e0b05c'] as const;
const LIT = BLOCKS.map((c) => pale(c, 0.55));

export function createSky(st: Stage, put: Put) {
  const q = [0, 0, 0, 0, 0, 0, 0, 0];
  function rect(x0: number, y0: number, x1: number, y1: number, color: string, alpha = 1): void {
    if (y1 <= y0 || x1 <= x0) return;
    q[0] = q[6] = x0;
    q[1] = q[3] = y0;
    q[2] = q[4] = x1;
    q[5] = q[7] = y1;
    st.flat(q, color, alpha);
  }
  /** The colours of the sky, by height, worked out once for a tower: it is a lot of string for every frame. */
  let bands: { h: number; color: string }[] = [];
  let of: Tower | null = null;
  function paintSky(t: Tower): void {
    of = t;
    const [, f1, f2] = t.floors;
    const keys: [number, string][] = [[0, '#ffe3ad'], [f1 * 0.25, '#ffd08f'], [f1 * 0.55, '#ffb67a'], [f1 * 0.85, '#ffb59a'], [f1 * 1.12, '#c9dcec'], [f1 + 700, '#8fd6f2'], [f2 - 1000, '#6fbdee'], [f2 - 500, '#5f86d6'], [f2, '#5b4fae'], [f2 + 600, '#4b3b8f'], [t.height, '#2a2060'], [t.height + 1500, '#1d1748']];
    bands = [];
    for (let i = 0; i + 1 < keys.length; i++) {
      const [h0, c0] = keys[i];
      const [h1, c1] = keys[i + 1];
      for (let j = 0; j < 14; j++) bands.push({ h: h0 + ((h1 - h0) * j) / 14, color: mix(c0, c1, j / 14) });
    }
    bands[0].h = -1e6;
  }

  return {
    rect,
    draw(t: Tower, eye: Eye, now: number): void {
      if (of !== t) paintSky(t);
      const [, f1, f2] = t.floors;
      const { x0, x1, y0, y1 } = eye;
      bands.forEach(({ h, color }, i) => {
        const top = i + 1 < bands.length ? -bands[i + 1].h : -1e6;
        if (top < y1 && -h > y0) rect(x0, Math.max(y0, top), x1, Math.min(y1, -h), color);
      });
      /** Where something far off is drawn: as far from the middle of the view as it is up the tower from us, times `k`. */
      const far = (h: number, k: number): number => eye.y + (-h - eye.y) * k;
      const camH = -eye.y;

      // ---- stars, more of them the higher it gets
      const dim = Math.max(0, Math.min(1, (camH - f2 + 700) / 900));
      if (dim > 0) for (let i = 0; i < 110; i++) {
        const span = y1 - y0 + 60;
        const y = y0 - 30 + ((((roll(i, 1) * 3000 - eye.y * 0.1) % span) + span) % span);
        const x = x0 + roll(i, 2) * (x1 - x0);
        st.disc(x, y, 1 + roll(i, 3) * 2, roll(i, 4) < 0.3 ? '#ffd9f0' : '#fff6c9', dim * (0.55 + 0.45 * Math.sin(now / 500 + i * 2)));
      }

      // ---- the sun, and a town waking up
      const sun = far(f1 * 0.42, 0.12);
      if (sun < y1 + 120 && camH < f1 + 900) {
        st.circle(640, sun, 96, '#fff0b8', 1);
        st.circle(640, sun, 78, '#fffbe0', 1);
      }
      if (camH < f1 + 900)
        for (const [k, base, color, wide] of [[0.16, 330, '#dba0a8', 200], [0.3, 150, '#a96f97', 250]] as const) {
          for (let i = Math.floor((x0 - wide) / wide); i * wide < x1; i++) {
            const x = i * wide;
            const y = far(base + ((((i * 7919) % 5) + 5) % 5) * 34, k);
            if (y > y1) continue;
            st.poly(null, [x, y + 46, x + wide / 2, y, x + wide, y + 46], color);
            rect(x, y + 45.5, x + wide, y1, color);
            rect(x + wide * 0.7, y - 6, x + wide * 0.7 + 18, y + 40, dark(color, 0.15));
            for (let n = 0; n < 2; n++) if (roll(i * 3 + n, k * 100) > 0.35) rect(x + wide * (0.24 + n * 0.32), y + 76, x + wide * (0.24 + n * 0.32) + 20, y + 104, '#ffdf7d', 0.9);
          }
        }
      for (let i = 0; i < 4; i++) {
        const y = far(500 + i * 560, 0.62);
        if (y > y0 - 100 && y < y1 + 60) put('washing', i % 2 ? 690 : 210, y, 0.9, 0.85);
      }

      // ---- Pigeon City
      for (const [k, tall, fade] of [[0.22, 0.75, 0.45], [0.42, 1, 0]] as const) {
        if (camH < f1 - 1500 || camH > f2 + 1700) break;
        const wide = k < 0.3 ? 170 : 230;
        for (let i = Math.floor((x0 - wide) / wide); i * wide < x1; i++) {
          const n = (((i * 3 + (k < 0.3 ? 1 : 0)) % 5) + 5) % 5;
          const x = i * wide + 6;
          const w = wide - 34;
          const top = far(f1 + (400 + roll(i, k * 10) * 1700) * tall, k);
          const bottom = far(f1 - 700, k);
          const color = fade ? mix(BLOCKS[n], '#9fd8f0', fade) : BLOCKS[n];
          rect(x, Math.max(y0, top), x + w, Math.min(y1, bottom), color);
          if (top > y0) rect(x + 10, top - 14, x + w - 10, top, dark(color, 0.2));
          const lit = fade ? mix(LIT[n], '#bfe6f5', 0.5) : LIT[n];
          for (let wy = top + 24 + Math.max(0, Math.ceil((y0 - top - 60) / 52)) * 52; wy < Math.min(y1, bottom - 30); wy += 52) {
            const row = Math.round((wy - top) / 52);
            for (let c = 0; c < 3; c++) rect(x + w * (0.12 + c * 0.29), wy, x + w * (0.12 + c * 0.29) + w * 0.2, wy + 26, roll(i * 31 + row * 3 + c, 5) > 0.78 ? '#ffe88f' : lit);
          }
        }
      }
      // (the city stands on a bank of cloud)
      if (camH > f1 - 1500 && camH < f2 + 1700) {
        const y = far(f1 - 700, 0.42);
        if (y - 90 < y1) {
          for (let i = Math.floor((x0 - 90) / 90); i * 90 < x1 + 90; i++) st.circle(i * 90, y + roll(i, 6) * 30, 74, i % 2 ? '#ffe9dc' : '#fff4ea', 1);
          rect(x0, y + 40, x1, Math.min(y1, y + 150), '#ffe9dc');
          for (let i = Math.floor((x0 - 90) / 90); i * 90 < x1 + 90; i++) st.circle(i * 90 + 40, y + 140 + roll(i, 7) * 30, 60, '#ffe9dc', 1);
        }
      }
      // the board is in a meeting; now and then all the way up
      for (let i = 0; i < 3; i++) {
        const y = far(f1 + 520 + i * 860, 0.8);
        if (y > y0 - 60 && y < y1 + 140) put('meeting', i % 2 ? 180 : 730, y, 0.72, 1);
      }
      for (let i = 0; i < 9; i++) {
        const y = far(f1 - 500 + i * 460, 0.55);
        if (y < y0 - 80 || y > y1 + 80) continue;
        const span = x1 - x0 + 500;
        put('cloud', x0 - 250 + ((roll(i, 8) * span + now * (0.006 + roll(i, 9) * 0.008)) % span), y, 0.8 + roll(i, 7) * 0.9, 0.92);
      }

      // ---- the Moon: a great ball of cheese with its zone's floor on top of it
      const moon = -f2 + 520;
      if (moon - 560 < y1 && moon + 560 > y0) {
        st.circle(TOWER_W / 2, moon, 548, '#dba331', 1);
        st.circle(TOWER_W / 2, moon - 8, 540, '#ffd45c', 1);
        for (const [x, y, r] of [[-250, -330, 60], [90, -400, 44], [300, -240, 70], [-60, -180, 80], [-350, -60, 52], [210, 20, 64], [-160, 140, 70], [60, 300, 58]] as const) {
          put('crater', TOWER_W / 2 + x, moon + y, r / 60);
        }
      }
      if (camH > f2 - 900) {
        put('earth', 200, far(f2 + 1100, 0.14), 1.15);
        put('saturn', 740, far(f2 + 2500, 0.2), 1.1);
        // the cow does what the rhyme says, over and over
        const t = (now / 9000) % 1;
        put('cow', x0 - 100 + t * (x1 - x0 + 200), far(f2 + 1050 + Math.sin(t * Math.PI) * 420, 0.5), 0.8);
        put('ufo', TOWER_W / 2 + Math.sin(now / 2300) * 330, far(f2 + 2300 + Math.sin(now / 900) * 40, 0.45), 0.85);
        for (let i = 0; i < 5; i++) put('crater', roll(i, 11) * TOWER_W, far(f2 + 900 + i * 620, 0.62), 0.35 + roll(i, 12) * 0.35, 0.8);
      }
    },
    /** What the tower itself is: a wall either side of it. */
    walls(t: Tower, eye: Eye): void {
      const [, f1, f2] = t.floors;
      const { x0, x1, y0, y1 } = eye;
      const parts = [[0, f1, '#a0604f', '#7d463a'], [f1, f2, '#9aa6bd', '#6d7892'], [f2, t.height + 4000, '#7768c4', '#5a4aa8']] as const;
      for (const [h0, h1, color, line] of parts) {
        const a = Math.max(y0, -h1);
        const b = Math.min(y1, h0 === 0 ? 1e6 : -h0);
        if (a >= b) continue;
        for (const [l, r, edge] of [[x0, 0, -1], [TOWER_W, x1, 1]] as const) {
          rect(l, a, r, b, INK, 0.2);
          const [p, s] = edge < 0 ? [-30, 0] : [TOWER_W, TOWER_W + 30];
          rect(p, a, s, b, INK);
          rect(p + 3, a, s - 3, b, color);
          for (let y = Math.ceil(a / 44) * 44; y < b; y += 44) rect(p + 3, y, s - 3, y + 3, line);
        }
      }
    },
  };
}
