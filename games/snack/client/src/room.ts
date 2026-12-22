/**
 * The room itself, painted once a night as one picture with no holes in it: floors, rugs, walls,
 * and the furniture with what lies about on it. It is painted as it looks with every lamp on; how
 * dark it is, and where the light falls, is `gl/light.ts`'s.
 *
 * What moves or changes (doors, boards, flames, an open fridge) is drawn over it by the renderer.
 * Nothing painted here is in anybody's way: only `solids` (`shared/src/houses.ts`) are.
 */
import { HOUSE_H, HOUSE_W } from '../../shared/src/constants';
import type { House, Prize, Solid } from '../../shared/src/houses';
import { INK, PAPER, SUN, plant } from './art';

type Ctx = CanvasRenderingContext2D;
type P = readonly [x: number, y: number];
type R = readonly [x: number, y: number, w: number, h: number];

/** How far past the walls the picture goes. */
export const RIM = 30;
/** The lip of a piece of furniture: the side of it that faces us. */
export const lipOf = (s: Solid): number => (s.style === 'wall' ? 10 : 24);
/** The foot of the stairs, in the right-hand wall: where the landing light comes in. */
export const STAIRS = { x: HOUSE_W, y: 480, half: 74 };

type Floor = 'tile' | 'slate' | 'oak' | 'pine' | 'carpet';
type Decor = {
  floors: readonly (readonly [...R, Floor])[];
  rugs: readonly (readonly [...R, main: string, trim: string, round?: boolean])[];
  /** The left side of each window in the top wall. */
  windows: readonly number[];
};
const ALL: R = [0, 0, HOUSE_W, HOUSE_H];
const DECOR: Record<Prize, Decor> = {
  chicken: {
    floors: [[...ALL, 'oak'], [0, 0, HOUSE_W, 630, 'tile']],
    rugs: [[566, 392, 438, 232, '#a8443f', '#f0c987'], [20, 652, 300, 300, '#47699c', '#e8d9b8', true]],
    windows: [90, 640, 1130],
  },
  salmon: {
    floors: [[...ALL, 'oak'], [820, 0, 780, HOUSE_H, 'tile']],
    rugs: [[130, 646, 450, 224, '#3f7f78', '#f0d9a0'], [1006, 596, 408, 262, '#b5653a', '#f3dfb8'], [20, 80, 300, 300, '#7a4f8c', '#e8d3ee', true]],
    windows: [150, 440, 1010],
  },
  sausages: {
    floors: [[...ALL, 'pine'], [1136, 0, 464, 560, 'slate']],
    rugs: [[414, 552, 422, 224, '#345f8f', '#f0c987'], [20, 50, 300, 300, '#a8443f', '#f3dfb8', true]],
    windows: [120, 560, 860],
  },
  cheeseboard: {
    floors: [[...ALL, 'oak'], [0, 0, 420, HOUSE_H, 'carpet']],
    rugs: [[730, 476, 500, 316, '#7b2f45', '#f0c987'], [35, 650, 310, 300, '#47699c', '#e8d9b8', true]],
    windows: [60, 480, 1290],
  },
  cake: {
    floors: [[...ALL, 'pine'], [0, 0, 500, HOUSE_H, 'carpet'], [540, 0, 500, HOUSE_H, 'tile']],
    rugs: [[1190, 590, 380, 236, '#3f7f78', '#f0d9a0'], [30, 510, 270, 260, '#a8443f', '#f3dfb8', true]],
    windows: [60, 610, 1090],
  },
};
export const windowsOf = (house: House): readonly number[] => DECOR[house.prize].windows;
/** A window, how far down the floor its light reaches, and how far that is slid along by then. */
export const WINDOW = { w: 170, y0: 130, y1: 590, slide: 190 };

const TAU = Math.PI * 2;
function dice(seed: number): () => number {
  let s = Math.floor(seed) % 2147483646 || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Every candle alight in this house: on the mantelpiece, and one on each table. */
export function candlesOf(house: House): P[] {
  const out: P[] = [];
  for (const s of house.solids) {
    if (s.style === 'table') out.push([s.x + s.w / 2, s.y + (s.h - 24) / 2]);
    if (s.style === 'mantel') for (const k of [0.035, 0.3, 0.77, 0.965]) if (Math.abs(s.x + s.w * k - house.at.x) > 95) out.push([s.x + s.w * k, s.y + 30]);
  }
  return out;
}

// ---------------------------------------------------------------- a brush or two

function fillRect(g: Ctx, [x, y, w, h]: R, color: string, alpha = 1): void {
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
  g.globalAlpha = 1;
}
function round(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function oval(g: Ctx, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, TAU);
}
function inked(g: Ctx, fill: string, w = 3): void {
  g.fillStyle = fill;
  g.fill();
  if (!w) return;
  g.strokeStyle = INK;
  g.lineWidth = w;
  g.lineJoin = g.lineCap = 'round';
  g.stroke();
}
function line(g: Ctx, color: string, w: number, ...p: number[]): void {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]);
  g.stroke();
}
function within(g: Ctx, [x, y, w, h]: R, fn: () => void): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  fn();
  g.restore();
}

/** Long wavering lines of grain, and a knot here and there, over a rectangle. */
function grain(g: Ctx, [x, y, w, h]: R, seed: number, dark: string, every = 7): void {
  const r = dice(seed);
  g.strokeStyle = dark;
  g.lineWidth = 1.3;
  for (let v = y + 3; v < y + h; v += every * (0.6 + r() * 0.8)) {
    const x0 = x + r() * w * 0.4;
    const x1 = x0 + w * (0.25 + r() * 0.6);
    const bend = (r() - 0.5) * 5;
    g.globalAlpha = 0.14 + r() * 0.2;
    g.beginPath();
    g.moveTo(x0, v);
    g.bezierCurveTo(x0 + (x1 - x0) * 0.3, v + bend, x0 + (x1 - x0) * 0.7, v - bend, Math.min(x + w, x1), v);
    g.stroke();
  }
  if (r() < 0.35) {
    const [kx, ky] = [x + w * (0.2 + r() * 0.6), y + h * (0.3 + r() * 0.4)];
    for (const k of [1, 0.55]) {
      g.globalAlpha = 0.3;
      oval(g, kx, ky, 7 * k, 3.6 * k);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------- floors and rugs

function planks(g: Ctx, zone: R, tones: readonly string[], dark: string): void {
  const [x, y, w, h] = zone;
  const r = dice(x + y + w);
  within(g, zone, () => {
    const deep = 44;
    for (let v = y, row = 0; v < y + h; v += deep, row++) {
      for (let u = x - r() * 260; u < x + w; ) {
        const long = 190 + r() * 200;
        fillRect(g, [u, v, long, deep], tones[Math.floor(r() * tones.length)]);
        grain(g, [u + 4, v + 3, long - 8, deep - 6], u * 7 + row * 131 + 5, dark, 8);
        fillRect(g, [u, v, long, 1.6], '#fff', 0.13);
        fillRect(g, [u + long - 2, v, 2.4, deep], dark, 0.75);
        for (const [a, b] of [[8, 9], [8, deep - 9], [long - 11, 9], [long - 11, deep - 9]]) {
          oval(g, u + a, v + b, 1.7);
          g.fillStyle = dark;
          g.fill();
        }
        u += long;
      }
      fillRect(g, [x, v + deep - 2, w, 2.4], dark, 0.75);
    }
  });
}

function tiles(g: Ctx, zone: R, a: string, b: string, grout: string, side: number): void {
  const [x, y, w, h] = zone;
  const r = dice(x * 3 + y + w * 7);
  within(g, zone, () => {
    fillRect(g, zone, grout);
    for (let v = y, j = 0; v < y + h; v += side, j++) {
      for (let u = x, i = 0; u < x + w; u += side, i++) {
        const t: R = [u + 1.8, v + 1.8, side - 3.6, side - 3.6];
        fillRect(g, t, (i + j) % 2 ? a : b);
        fillRect(g, t, r() < 0.5 ? '#fff' : '#000', r() * 0.07);
        // a glaze that catches the light along two edges, and a wear mark now and then
        fillRect(g, [t[0], t[1], t[2], 2.4], '#fff', 0.35);
        fillRect(g, [t[0], t[1], 2.4, t[3]], '#fff', 0.22);
        fillRect(g, [t[0], t[1] + t[3] - 3, t[2], 3], '#000', 0.1);
        if (r() < 0.12) line(g, 'rgba(60,50,70,.22)', 1.4, u + side * 0.2, v + side * r(), u + side * 0.45, v + side * r(), u + side * 0.8, v + side * r());
      }
    }
  });
}

function carpet(g: Ctx, zone: R): void {
  const [x, y, w, h] = zone;
  const r = dice(w + 91);
  within(g, zone, () => {
    fillRect(g, zone, '#8c87b4');
    for (let i = 0; i < (w * h) / 90; i++) {
      g.globalAlpha = 0.16;
      g.fillStyle = i % 2 ? '#fff' : '#3c3560';
      g.fillRect(x + r() * w, y + r() * h, 3, 2);
    }
    g.globalAlpha = 0.28;
    g.fillStyle = '#d9d3f2';
    for (let v = y + 40, j = 0; v < y + h; v += 74, j++) {
      for (let u = x + (j % 2 ? 40 : 77); u < x + w; u += 74) {
        for (let k = 0; k < 4; k++) {
          oval(g, u + Math.cos((k * TAU) / 4) * 5.5, v + Math.sin((k * TAU) / 4) * 5.5, 3.6);
          g.fill();
        }
      }
    }
    g.globalAlpha = 1;
  });
}

function floor(g: Ctx, zone: R, kind: Floor): void {
  if (kind === 'tile') tiles(g, zone, '#e8dfcf', '#b3b9b8', '#8a8791', 80);
  else if (kind === 'slate') tiles(g, zone, '#a2a3ad', '#8f939f', '#62636e', 62);
  else if (kind === 'oak') planks(g, zone, ['#c08a55', '#b57e4b', '#c9945f', '#ad7745'], '#6b4122');
  else if (kind === 'pine') planks(g, zone, ['#d8ab6e', '#cf9f62', '#dfb57b', '#c99558'], '#83592b');
  else carpet(g, zone);
}

/** Where two floors meet: a strip of brass, or of wood. */
function threshold(g: Ctx, x: number, y: number, w: number, h: number): void {
  fillRect(g, [x, y, w, h], '#7a5230');
  if (w > h) fillRect(g, [x, y + 2, w, 2], '#fff', 0.25);
  else fillRect(g, [x + 2, y, 2, h], '#fff', 0.25);
}

function rug(g: Ctx, [x, y, w, h, main, trim, isRound]: Decor['rugs'][number], k: number): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  g.save();
  if (isRound) {
    const [rx, ry] = [w / 2, h / 2];
    g.shadowColor = 'rgba(20,16,34,.5)';
    g.shadowBlur = 14 * k;
    oval(g, cx, cy, rx, ry);
    g.fillStyle = main;
    g.fill();
    g.shadowColor = 'transparent';
    // braided, ring in ring
    const rings = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];
    rings.forEach((r, i) => {
      oval(g, cx, cy, rx * r, ry * r);
      g.fillStyle = i % 3 === 1 ? trim : main;
      g.fill();
      g.setLineDash([9, 5]);
      g.strokeStyle = i % 3 === 1 ? 'rgba(90,50,30,.35)' : 'rgba(255,255,255,.28)';
      g.lineWidth = 2.2;
      oval(g, cx, cy, rx * (r - 0.045), ry * (r - 0.045));
      g.stroke();
      g.setLineDash([]);
    });
  } else {
    for (let v = y + 5; v < y + h; v += 8) for (const [a, b] of [[x - 11, x + 4], [x + w - 4, x + w + 11]]) line(g, trim, 2.4, a, v + ((v * 7) % 3), b, v);
    g.shadowColor = 'rgba(20,16,34,.5)';
    g.shadowBlur = 14 * k;
    fillRect(g, [x, y, w, h], main);
    g.shadowColor = 'transparent';
    g.strokeStyle = trim;
    for (const [d, lw] of [[9, 4], [31, 2.6]]) {
      g.lineWidth = lw;
      g.strokeRect(x + d, y + d, w - d * 2, h - d * 2);
    }
    // a border of little diamonds, and three medallions down the middle
    g.fillStyle = trim;
    const gem = (u: number, v: number, r: number, color = trim): void => {
      g.beginPath();
      g.moveTo(u - r, v);
      g.lineTo(u, v - r);
      g.lineTo(u + r, v);
      g.lineTo(u, v + r);
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    for (let u = x + 34; u < x + w - 20; u += 21) for (const v of [y + 20, y + h - 20]) gem(u, v, 5);
    for (let v = y + 41; v < y + h - 30; v += 21) for (const u of [x + 20, x + w - 20]) gem(u, v, 5);
    for (const i of [-1, 0, 1]) {
      const r = (h / 2 - 44) * (i ? 0.72 : 1);
      const u = cx + i * w * 0.29;
      gem(u, cy, r);
      gem(u, cy, r - 7, main);
      gem(u, cy, r * 0.55);
      gem(u, cy, r * 0.28, '#2c3a55');
    }
    // the weave
    g.globalAlpha = 0.09;
    g.fillStyle = '#000';
    for (let v = y; v < y + h; v += 4) g.fillRect(x, v, w, 1.4);
    g.globalAlpha = 1;
  }
  g.restore();
}

// ---------------------------------------------------------------- what lies about

/** Each about its own middle, no more than 30 either way. */
const CLUTTER = {
  kettle(g: Ctx): void {
    line(g, INK, 9, 12, 6, 27, 0);
    line(g, '#b9c4d4', 4.5, 12, 6, 26, 0);
    oval(g, 0, 0, 19);
    inked(g, '#b9c4d4');
    oval(g, -5, -6, 6, 3.6, -0.6);
    inked(g, '#f4f8ff', 0);
    oval(g, 0, 0, 8);
    inked(g, '#8d99ad', 2);
    line(g, INK, 7, -12, -10, 0, -3, 12, -10);
    line(g, '#d6564a', 3.4, -12, -10, 0, -3, 12, -10);
  },
  fruit(g: Ctx): void {
    oval(g, 0, 0, 27, 24);
    inked(g, '#5f8fb8');
    oval(g, 0, 0, 21, 18);
    inked(g, '#477299', 2);
    for (const [x, y, c] of [[-9, -5, '#e8574a'], [7, -7, '#8fc24a'], [0, 8, '#f2993a'], [12, 5, '#e8574a']] as const) {
      oval(g, x, y, 8.5);
      inked(g, c, 2.4);
      oval(g, x - 2.5, y - 3, 2.4, 1.6);
      inked(g, 'rgba(255,255,255,.7)', 0);
    }
    line(g, '#6b4122', 2.4, 7, -13, 9, -17);
  },
  bread(g: Ctx): void {
    round(g, -29, -15, 58, 32, 4);
    inked(g, '#b97a42');
    round(g, -23, -10, 38, 21, 9);
    inked(g, '#dfa055', 2.6);
    for (const x of [-14, -5, 4]) line(g, '#f6d49a', 3, x, -5, x + 4, 5);
    round(g, 18, -8, 7, 18, 3);
    inked(g, '#f3dcae', 2.2);
  },
  jars(g: Ctx): void {
    for (const [x, y, c, l] of [[-17, 0, '#e58a3c', '#d6564a'], [2, -5, '#8fc24a', '#47699c'], [19, 3, '#b34a6a', '#d8b24a']] as const) {
      oval(g, x, y, 10.5);
      inked(g, c, 2.6);
      oval(g, x, y, 7);
      inked(g, l, 1.8);
      oval(g, x - 2.4, y - 2.6, 2, 1.4);
      inked(g, 'rgba(255,255,255,.75)', 0);
    }
  },
  mug(g: Ctx): void {
    g.beginPath();
    g.arc(13, 0, 7, -1.4, 1.4);
    g.strokeStyle = INK;
    g.lineWidth = 7;
    g.stroke();
    g.strokeStyle = '#f0c45a';
    g.lineWidth = 3;
    g.stroke();
    oval(g, 0, 0, 13);
    inked(g, '#f0c45a', 2.8);
    oval(g, 0, 0, 9);
    inked(g, '#5a3524', 1.6);
    oval(g, -2, -3, 3, 1.6);
    inked(g, 'rgba(255,255,255,.35)', 0);
  },
  pot(g: Ctx): void {
    for (const s of [-1, 1]) line(g, INK, 9, s * 18, 0, s * 27, 0);
    oval(g, 0, 0, 21);
    inked(g, '#c9553f');
    oval(g, 0, 0, 15);
    g.strokeStyle = 'rgba(0,0,0,.25)';
    g.lineWidth = 2;
    g.stroke();
    oval(g, 0, 0, 5);
    inked(g, INK, 0);
    oval(g, -7, -9, 6, 2.6, -0.7);
    inked(g, 'rgba(255,255,255,.55)', 0);
  },
  carrots(g: Ctx): void {
    round(g, -30, -18, 60, 36, 5);
    inked(g, '#d9a86c');
    line(g, 'rgba(110,65,30,.35)', 1.5, -24, -8, 22, -9);
    line(g, 'rgba(110,65,30,.35)', 1.5, -20, 9, 24, 8);
    line(g, INK, 11, -14, 5, 6, -2);
    line(g, '#f08a34', 6.5, -14, 5, 6, -2);
    line(g, '#6fae45', 3.4, -15, 5, -24, 3);
    line(g, '#6fae45', 3.4, -15, 6, -22, 11);
    for (const [x, y] of [[13, -8], [18, 1], [12, 8]]) {
      oval(g, x, y, 4);
      inked(g, '#f7a552', 1.8);
    }
  },
  cloth(g: Ctx): void {
    g.save();
    g.rotate(0.12);
    round(g, -26, -20, 52, 40, 2);
    inked(g, '#f3f1ea', 2.4);
    g.globalAlpha = 0.55;
    for (const x of [-18, -6, 6, 18]) line(g, '#d6564a', 3.4, x, -17, x, 17);
    for (const y of [-11, 0, 11]) line(g, '#d6564a', 3.4, -23, y, 23, y);
    g.globalAlpha = 1;
    g.restore();
  },
  crumbs(g: Ctx): void {
    const r = dice(41);
    for (let i = 0; i < 15; i++) {
      oval(g, (r() - 0.5) * 52, (r() - 0.5) * 34, 1.2 + r() * 1.8);
      inked(g, i % 2 ? '#9a6a34' : '#f3dcae', 0);
    }
  },
  photo(g: Ctx): void {
    round(g, -19, -15, 38, 30, 2);
    inked(g, '#c79a3e');
    fillRect(g, [-13, -9, 26, 18], '#bfe0ea');
    fillRect(g, [-13, 2, 26, 7], '#8fc24a');
    // the two of them, of course
    for (const [x, c] of [[-5, '#868b96'], [6, '#46474f']] as const) {
      oval(g, x, 2, 4.4);
      inked(g, c, 1.4);
    }
  },
  vase(g: Ctx): void {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      line(g, '#5f9a4a', 2.6, 0, 0, Math.cos(a) * 17, Math.sin(a) * 15);
      oval(g, Math.cos(a) * 18, Math.sin(a) * 16, 6.5);
      inked(g, ['#ff9bb0', '#fff6e8', '#f0c45a'][i % 3], 2);
      oval(g, Math.cos(a) * 18, Math.sin(a) * 16, 2);
      inked(g, '#c97a2c', 0);
    }
    oval(g, 0, 0, 8);
    inked(g, '#8fb8d8', 2.4);
  },
  novel(g: Ctx): void {
    g.save();
    g.rotate(-0.25);
    round(g, -21, -14, 42, 29, 2);
    inked(g, '#3f7f78', 2.8);
    fillRect(g, [-14, -8, 24, 4], '#f0d9a0');
    fillRect(g, [-14, -1, 16, 3], '#f0d9a0');
    g.restore();
  },
} satisfies Record<string, (g: Ctx) => void>;
type Thing = keyof typeof CLUTTER;
/** What lies flat enough for a cat to walk over, and what does not. */
const FLAT: readonly Thing[] = ['crumbs', 'cloth'];
const LIES: Partial<Record<Solid['style'], readonly Thing[]>> = {
  counter: ['carrots', 'kettle', 'fruit', 'jars', 'bread', 'mug'],
  shelf: ['jars', 'bread', 'jars', 'pot'],
  dresser: ['photo', 'vase', 'novel', 'mug'],
  mantel: ['photo', 'vase', 'novel'],
};

/** How much of this piece's top Jean Ralphio walks along tonight. */
function catwalk(house: House, s: Solid): [number, number] {
  const xs = [house.at.x];
  for (const b of house.plans[0]) if ((b.do === 'up' || b.do === 'along') && b.x > s.x && b.x < s.x + s.w && b.y > s.y && b.y < s.y + s.h) xs.push(b.x);
  return [Math.min(...xs) - 78, Math.max(...xs) + 82];
}

// ---------------------------------------------------------------- furniture

const TOPS: Record<Solid['style'], [top: string, side: string]> = {
  counter: ['#efe6d6', '#5f8a86'], stove: ['#4a4d5c', '#33353f'], fridge: ['#eef3f6', '#c9d5de'], table: ['#b06f3c', '#7a4722'], wall: ['#e7ddd0', '#b3a594'],
  sofa: ['#c9743f', '#93502a'], shelf: ['#a5683a', '#6e4120'], mantel: ['#ece6ee', '#8c4a3c'], dresser: ['#8a5133', '#5f3420'], plant: ['#b5673f', '#7d4326'],
};

function solid(g: Ctx, house: House, s: Solid, k: number): void {
  const [top, side] = TOPS[s.style];
  const lip = lipOf(s);
  const [x, y, w, h] = [s.x, s.y, s.w, s.h - lip];
  const x1 = x + w;
  const y1 = s.y + s.h;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = dice(x * 13 + y * 7 + w);
  const corner = s.style === 'sofa' ? 16 : s.style === 'wall' ? 0.1 : 5;
  g.save();
  g.shadowColor = 'rgba(16,12,30,.62)';
  g.shadowBlur = 30 * k;
  g.shadowOffsetX = 7 * k;
  g.shadowOffsetY = 12 * k;
  round(g, x - 3, y - 3, w + 6, s.h + 6, corner + 2);
  g.fillStyle = INK;
  g.fill();
  g.restore();
  round(g, x, y, w, s.h, corner);
  inked(g, side, 0);
  // the side: doors, drawers, whatever it has
  const side0 = y1 - lip;
  const every = s.style === 'dresser' ? 105 : 92;
  if (s.style === 'counter' || s.style === 'dresser') {
    const n = Math.max(1, Math.round(w / every));
    for (let i = 0; i < n; i++) {
      round(g, x + (i * w) / n + 5, side0 + 5, w / n - 10, lip - 9, 3);
      g.strokeStyle = 'rgba(0,0,0,.32)';
      g.lineWidth = 2;
      g.stroke();
      oval(g, x + ((i + 0.5) * w) / n, side0 + lip / 2 + 1, 3.4);
      inked(g, '#e8c25a', 1.8);
    }
  } else if (s.style === 'stove') {
    for (let i = 0; i < 5; i++) {
      oval(g, x + (w * (i + 0.5)) / 5, side0 + lip / 2, 6);
      inked(g, '#e6e8ee', 2);
      line(g, INK, 2, x + (w * (i + 0.5)) / 5, side0 + lip / 2, x + (w * (i + 0.5)) / 5, side0 + lip / 2 - 5);
    }
  } else if (s.style === 'mantel') {
    for (let u = x, i = 0; u < x1; u += 32, i++) for (const v of [0, 1]) {
      round(g, u + v * 16 + 1, side0 + v * 12 + 1, 30, 10, 2);
      inked(g, ['#a4584a', '#96503f', '#b06455'][(i + v) % 3], 0);
    }
    round(g, cx - 92, side0 + 4, 184, lip, 6);
    inked(g, '#1d151a', 3);
    for (let i = 0; i < 12; i++) {
      oval(g, cx - 72 + i * 13, side0 + 15 + r() * 5, 6, 4);
      inked(g, i % 3 ? '#ff7a35' : '#ffc04a', 0);
    }
  } else if (s.style === 'sofa') {
    for (let u = x + 14; u < x1 - 8; u += 12) line(g, 'rgba(0,0,0,.16)', 1.6, u, side0 + 3, u, y1 - 3);
  } else if (s.style !== 'fridge') grain(g, [x + 3, side0 + 2, w - 6, lip - 4], x + 5, '#2a1508', 5);

  // the top
  g.save();
  round(g, x, y, w, h, corner);
  g.clip();
  fillRect(g, [x, y, w, h], top);
  switch (s.style) {
    case 'counter':
      // flecked stone
      for (let i = 0; i < (w * h) / 60; i++) fillRect(g, [x + r() * w, y + r() * h, 1.5 + r() * 2.4, 1.4 + r()], ['#8a7f74', '#ffffff', '#b99a72'][i % 3], 0.45);
      break;
    case 'table':
    case 'shelf':
    case 'dresser':
      for (let v = y, i = 0; v < y + h; v += 34, i++) {
        fillRect(g, [x, v, w, 34], i % 2 ? '#fff' : '#000', 0.05);
        grain(g, [x + 6, v + 2, w - 12, 30], v * 11 + x + i, '#3f1f0a', 6);
        fillRect(g, [x, v + 32.6, w, 1.6], '#2e1607', 0.5);
      }
      break;
    case 'mantel':
      for (let i = 0; i < 12; i++) {
        const [u, v] = [x + r() * w, y + r() * h];
        g.globalAlpha = 0.35;
        line(g, '#a79bb4', 1.6, u, v, u + 30 + r() * 30, v + 10 - r() * 20, u + 70 + r() * 50, v + r() * 24);
        g.globalAlpha = 1;
      }
      break;
    case 'sofa': {
      // the back along the top, an arm at each end, two seats and a throw over one of them
      const arm = 26;
      const back = 34;
      const seat = (w - arm * 2) / 2;
      for (let i = 0; i < 2; i++) {
        round(g, x + arm + i * seat + 3, y + back + 2, seat - 6, h - back - 5, 12);
        inked(g, i ? '#d98650' : '#d58049', 2.6);
        oval(g, x + arm + (i + 0.5) * seat, y + back + (h - back) / 2, 3.4);
        inked(g, '#8a4722', 1.4);
      }
      for (const [a, b, c, d] of [[x + 3, y + 3, w - 6, back - 3], [x + 3, y + 3, arm - 4, h - 6], [x1 - arm + 1, y + 3, arm - 4, h - 6]]) {
        round(g, a, b, c, d, 10);
        inked(g, '#c46d39', 2.6);
      }
      g.save();
      round(g, x + arm + seat * 1.18, y + 5, seat * 0.56, h - 14, 4);
      inked(g, '#e8dcc0', 2.6);
      g.clip();
      for (let u = x; u < x1; u += 17) fillRect(g, [u, y, 5, h], '#3f7f78', 0.55);
      for (let v = y + 6; v < y + h; v += 17) fillRect(g, [x, v, w, 5], '#b5453f', 0.5);
      g.restore();
      // the cloth it is covered in
      for (let v = y; v < y + h; v += 4) for (let u = x + ((v / 4) % 2) * 3; u < x1; u += 6) fillRect(g, [u, v, 2.4, 1.4], v % 8 ? '#fff' : '#000', 0.09);
      break;
    }
    case 'fridge':
      fillRect(g, [x + 10, y + 10, w - 20, 7], '#fff', 0.8);
      for (let i = 0; i < 9; i++) line(g, 'rgba(60,80,100,.35)', 3, x + 24 + i * 11, y + 26, x + 24 + i * 11, y + 44);
      break;
    case 'stove':
      fillRect(g, [x + 8, y + 8, w - 16, 5], '#fff', 0.14);
      for (const [u, v] of [[0.28, 0.28], [0.72, 0.28], [0.28, 0.74], [0.72, 0.74]]) {
        const [a, b] = [x + w * u, y + h * v];
        oval(g, a, b, 17);
        inked(g, '#23252e', 2);
        for (let i = 0; i < 4; i++) line(g, '#777c8d', 3.4, a + Math.cos((i * TAU) / 4 + 0.78) * 6, b + Math.sin((i * TAU) / 4 + 0.78) * 6, a + Math.cos((i * TAU) / 4 + 0.78) * 17, b + Math.sin((i * TAU) / 4 + 0.78) * 17);
        oval(g, a, b, 4.5);
        inked(g, '#a9aebd', 1);
      }
      break;
    case 'wall':
      fillRect(g, w > h ? [x, y + 3, w, 3] : [x + 3, y, 3, h], '#fff', 0.55);
      break;
    default:
  }
  g.restore();
  g.lineWidth = 2.6;
  g.strokeStyle = 'rgba(34,36,46,.8)';
  g.beginPath();
  g.moveTo(x, side0);
  g.lineTo(x1, side0);
  g.stroke();
  if (s.style !== 'sofa' && s.style !== 'wall') fillRect(g, [x + 3, side0 - 4.5, w - 6, 2.4], '#fff', 0.35);

  // and what is on it
  const put = (what: Thing, u: number, v: number, turn = 0, size = 1): void => {
    g.save();
    g.translate(u, v);
    g.save();
    g.globalAlpha = 0.28;
    oval(g, 4, 6, 20 * size, 16 * size);
    if (!FLAT.includes(what)) inked(g, '#1a1020', 0);
    g.restore();
    g.rotate(turn);
    g.scale(size, size);
    CLUTTER[what](g);
    g.restore();
  };
  if (s.style === 'stove') put('pot', x + w * 0.28, y + h * 0.74, 0.5);
  if (s.style === 'counter') {
    // a sink, where he does not walk
    const [a, b] = catwalk(house, s);
    const at = x1 - 122 > b ? x1 - 122 : x + 16 + 106 < a ? x + 16 : NaN;
    if (!Number.isNaN(at)) {
      round(g, at, y + 16, 106, h - 30, 9);
      inked(g, '#8d9aa8');
      round(g, at + 6, y + 22, 94, h - 42, 7);
      inked(g, '#c3cfd9', 1.6);
      oval(g, at + 53, y + h / 2 + 4, 4.4);
      inked(g, '#4a5563', 1);
      line(g, INK, 11, at + 53, y + 10, at + 53, y + 34);
      line(g, '#e3eaf0', 6, at + 53, y + 10, at + 53, y + 34);
    }
  }
  const lies = LIES[s.style];
  if (lies) {
    const [a, b] = catwalk(house, s);
    const candles = candlesOf(house);
    const sink = s.style === 'counter' ? (x1 - 122 > b ? [x1 - 150, x1] : [x, x + 150]) : [0, -1];
    let i = Math.floor(r() * lies.length);
    for (let u = x + 40; u < x1 - 26; u += 70) {
      if ((u > sink[0] && u < sink[1]) || candles.some(([c]) => Math.abs(c - u) < 34)) continue;
      if (u > a && u < b) {
        if (Math.abs(u - house.at.x) > 80 && r() < 0.4) put(FLAT[i++ % 2], u, cy + 8, r() - 0.5);
      } else put(lies[i++ % lies.length], u, cy - 6 + r() * 14, (r() - 0.5) * 0.5);
    }
  }
  if (s.style === 'table') {
    // a runner down the middle, and supper for two not yet cleared away
    fillRect(g, [x + 14, cy - 21, w - 28, 42], '#e9dcc0');
    for (const v of [cy - 17, cy + 15]) fillRect(g, [x + 14, v, w - 28, 2.6], '#a8443f');
    for (const [q, plate, food] of [[-1, '#f7f3ea', '#d9a86c'], [1, '#8fb8d8', '#8fc24a']] as const) {
      const [a, b] = [cx + q * w * 0.3, cy + q * 6];
      oval(g, a + 3, b + 5, 29);
      inked(g, 'rgba(20,10,20,.3)', 0);
      oval(g, a, b, 27);
      inked(g, plate, 3);
      oval(g, a, b, 18);
      g.strokeStyle = 'rgba(40,40,70,.3)';
      g.lineWidth = 2;
      g.stroke();
      for (let i = 0; i < 6; i++) {
        oval(g, a + (r() - 0.5) * 20, b + (r() - 0.5) * 18, 1.8 + r() * 2);
        inked(g, food, 0);
      }
      line(g, INK, 5.5, a + q * 38, b - 16, a + q * 38, b + 17);
      line(g, '#dfe5ee', 2.8, a + q * 38, b - 16, a + q * 38, b + 17);
    }
    if (w > 220) put('mug', cx + w * 0.13, cy - h * 0.27, 0.6, 0.9);
    if (w > 220) put('crumbs', cx - w * 0.12, cy + h * 0.24);
  }
  if (s.style === 'fridge') {
    round(g, x + 16, side0 + 7, 74, 7, 3);
    inked(g, '#8a97a5', 2);
    for (const [u, c] of [[0.52, '#e8574a'], [0.62, SUN], [0.72, '#5ec8ff']] as const) {
      round(g, x + w * u, side0 + 5, 9, 9, 2);
      inked(g, c, 1.6);
    }
    round(g, x + w * 0.82, side0 + 3, 24, 17, 1);
    inked(g, PAPER, 1.6);
  }
  if (s.style === 'plant') {
    g.save();
    g.translate(cx, cy + 6);
    g.scale(Math.min(w, s.h) / 92, Math.min(w, s.h) / 92);
    plant(g);
    g.restore();
  }
  for (const [u, v] of candlesOf(house)) {
    if (u < x || u > x1 || v < y || v > y1) continue;
    oval(g, u, v, 15);
    inked(g, '#d8b24a', 2.6);
    oval(g, u, v, 8);
    inked(g, '#fff6e8', 2);
  }
}

// ---------------------------------------------------------------- all of it

/** The way home: gnawed through the floor, with the bits still lying about. */
function hole(g: Ctx, house: House): void {
  const { x, y } = house.hole;
  const r = dice(x + y);
  const edge = (grow: number): void => {
    const q = dice(x * 3 + 1);
    g.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU;
      const k = grow + (i % 2 ? 0 : 3 + q() * 5);
      g.lineTo(x + Math.cos(a) * (31 + k), y + Math.sin(a) * (22 + k));
    }
    g.closePath();
  };
  edge(5);
  inked(g, '#e3bd88', 2.6);
  edge(-2);
  inked(g, '#120d16', 2);
  for (let i = 0; i < 16; i++) {
    const a = r() * TAU;
    const d = 1.5 + r() * 0.7;
    line(g, '#e3bd88', 2 + r() * 1.6, x + Math.cos(a) * 34 * d, y + Math.sin(a) * 25 * d, x + Math.cos(a) * 34 * d + r() * 7 - 3, y + Math.sin(a) * 25 * d + r() * 5 - 2);
  }
}

function walls(g: Ctx, house: House): void {
  const W = HOUSE_W;
  const H = HOUSE_H;
  for (const [x, y, w, h] of [[-26, -26, W + 52, 26], [-26, H, W + 52, 26], [-26, 0, 26, H], [W, 0, 26, H]] as R[]) fillRect(g, [x, y, w, h], INK);
  for (const [x, y, w, h] of [[-21, -21, W + 42, 17], [-21, H + 4, W + 42, 17], [-21, -21, 17, H + 42], [W + 4, -21, 17, H + 42]] as R[]) {
    fillRect(g, [x, y, w, h], '#d9cdbd');
    fillRect(g, w > h ? [x, y + h - 5, w, 5] : [x + 2, y, 3, h], '#fff', 0.4);
  }
  for (const x of windowsOf(house)) {
    round(g, x, -23, WINDOW.w, 21, 3);
    inked(g, '#f7f3ea', 2.6);
    fillRect(g, [x + 7, -18, WINDOW.w / 2 - 10, 12], '#dcecff');
    fillRect(g, [x + WINDOW.w / 2 + 3, -18, WINDOW.w / 2 - 10, 12], '#dcecff');
  }
  // the foot of the stairs
  const { y, half } = STAIRS;
  fillRect(g, [W - 2, y - half, 30, half * 2], '#8a5a34');
  for (let i = 0; i < 4; i++) {
    fillRect(g, [W - 2 + i * 8, y - half, 2.6, half * 2], '#4a2c14');
    fillRect(g, [W + 1 + i * 8, y - half * 0.55, 5.4, half * 1.1], '#a8443f');
  }
  for (const s of [-1, 1]) {
    round(g, W - 6, y + s * half - 6, 34, 12, 3);
    inked(g, '#c08a55', 2.6);
  }
}

/** The whole room as one picture, `k` pixels to the world unit. Its top left is `RIM` out from the corner of the house. */
export function roomPicture(house: House, k: number): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  pic.width = Math.round((HOUSE_W + RIM * 2) * k);
  pic.height = Math.round((HOUSE_H + RIM * 2) * k);
  const g = pic.getContext('2d', { alpha: false })!;
  g.setTransform(k, 0, 0, k, RIM * k, RIM * k);
  fillRect(g, [-RIM, -RIM, HOUSE_W + RIM * 2, HOUSE_H + RIM * 2], '#0a0c1a');
  const d = DECOR[house.prize];
  for (const [x, y, w, h, kind] of d.floors) {
    floor(g, [x, y, w, h], kind);
    if (y + h < HOUSE_H) threshold(g, x, y + h - 4, w, 8);
  }
  for (const r of d.rugs) rug(g, r, k);
  // the corners of a room are darker than the middle of it
  const ao = (x0: number, y0: number, x1: number, y1: number, r: R): void => {
    const f = g.createLinearGradient(x0, y0, x1, y1);
    f.addColorStop(0, 'rgba(16,12,34,.5)');
    f.addColorStop(1, 'rgba(16,12,34,0)');
    g.fillStyle = f;
    g.fillRect(...r);
  };
  ao(0, 0, 0, 70, [0, 0, HOUSE_W, 70]);
  ao(0, 0, 60, 0, [0, 0, 60, HOUSE_H]);
  ao(HOUSE_W, 0, HOUSE_W - 60, 0, [HOUSE_W - 60, 0, 60, HOUSE_H]);
  ao(0, HOUSE_H, 0, HOUSE_H - 60, [0, HOUSE_H - 60, HOUSE_W, 60]);
  hole(g, house);
  walls(g, house);
  for (const s of house.solids) solid(g, house, s, k);
  return pic;
}
