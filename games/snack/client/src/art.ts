/**
 * How Midnight Snack looks: its colours, and the mice, the things they carry, the five prizes and
 * the rest of the house's small things, drawn in code. Each is painted about the origin, to be
 * baked once by the renderer. Jean Ralphio and Obie are base's (`@tggame/base/client/pals`).
 */
import { ITEMS, type ItemKind } from '../../shared/src/constants';
import type { Prize } from '../../shared/src/houses';

type Ctx = CanvasRenderingContext2D;

export const INK = '#22242e';
export const PAPER = '#fff6e8';
export const SUN = '#ffd23f';
export const HOT = '#ff5d4d';
export const GO = '#7be07b';
/** The night outside. */
export const DARK = '#0a0c1a';
/** Behind the mice on the join page: a floor by moonlight. */
export const FLOOR = '#8e96c9';
export const FLOOR_2 = '#858dc0';

const TAU = Math.PI * 2;

function ink(g: Ctx, fill: string | null, w = 3.5): void {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  g.strokeStyle = INK;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}
function oval(g: Ctx, x: number, y: number, rx: number, ry: number, turn = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, TAU);
}
function box(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}
function stroke(g: Ctx, color: string, w: number, ...pts: number[]): void {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) i ? g.lineTo(pts[i], pts[i + 1]) : g.moveTo(pts[i], pts[i + 1]);
  g.stroke();
}

// ---------------------------------------------------------------- a mouse

/** Room for a mouse, nose toward +x. The tail is the renderer's: it swings. */
export const MOUSE_BOX = { x0: -26, y0: -24, x1: 30, y1: 24 };

/** Bowled over, putting its back into something, or only blinking. */
export type MouseMood = 'awake' | 'dizzy' | 'strain' | 'blink';
/** From above, in its player's colour. */
export function mouse(g: Ctx, color: string, mood: MouseMood = 'awake'): void {
  oval(g, -3, 0, 18, 13.5);
  ink(g, color, 3);
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,.28)';
  oval(g, -4, -5, 13, 5);
  g.fill();
  g.restore();
  // the head, with great round ears
  for (const s of [-1, 1]) {
    oval(g, 7, s * 13, 8.5, 8.5);
    ink(g, color, 3);
    oval(g, 7.6, s * 13, 4.6, 4.6);
    g.fillStyle = '#ffb3c1';
    g.fill();
  }
  g.beginPath();
  g.moveTo(26, 0);
  g.quadraticCurveTo(18, -12, 6, -10.5);
  g.quadraticCurveTo(-1, 0, 6, 10.5);
  g.quadraticCurveTo(18, 12, 26, 0);
  g.closePath();
  ink(g, color, 3);
  for (const s of [-1, 1]) {
    if (mood === 'blink') stroke(g, INK, 2, 14.5, s * 5 - 2.6, 13.8, s * 5, 14.5, s * 5 + 2.6);
    else if (mood === 'strain') {
      stroke(g, INK, 2, 12, s * 7.6, 16, s * 5, 12, s * 2.4);
    } else if (mood === 'dizzy') {
      stroke(g, INK, 2, 12, s * 5 - 2.4, 16.5, s * 5 + 2.4);
      stroke(g, INK, 2, 16.5, s * 5 - 2.4, 12, s * 5 + 2.4);
    } else {
      oval(g, 14.5, s * 5, 3, 3);
      g.fillStyle = INK;
      g.fill();
      oval(g, 15.5, s * 5 - 0.8, 1, 1);
      g.fillStyle = '#fff';
      g.fill();
    }
    stroke(g, INK, 1.3, 21, s * 3.4, 24, s * 11);
    stroke(g, INK, 1.3, 19.5, s * 4.4, 19, s * 12);
  }
  oval(g, 25.5, 0, 3, 3);
  g.fillStyle = '#ff7f96';
  g.fill();
}

// ---------------------------------------------------------------- things to carry

export const itemBox = (kind: ItemKind) => {
  const r = ITEMS[kind].r + 8;
  return { x0: -r, y0: -r, x1: r, y1: r };
};

export function item(g: Ctx, kind: ItemKind): void {
  const { r } = ITEMS[kind];
  switch (kind) {
    case 'stool':
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        oval(g, x * r * 0.68, y * r * 0.68, 7, 7);
        ink(g, '#8a5a3a');
      }
      oval(g, 0, 0, r * 0.88, r * 0.88);
      ink(g, '#d99a5b');
      for (const k of [0.62, 0.34]) {
        oval(g, 0, 0, r * k, r * k);
        g.strokeStyle = '#b97a42';
        g.lineWidth = 2.4;
        g.stroke();
      }
      break;
    case 'crate':
      box(g, -r * 0.9, -r * 0.9, r * 1.8, r * 1.8, 5);
      ink(g, '#c8935a', 4);
      for (let i = -1; i <= 1; i++) {
        box(g, -r * 0.72, i * r * 0.52 - r * 0.2, r * 1.44, r * 0.4, 3);
        ink(g, i ? '#dba76c' : '#e5b57c', 2.4);
      }
      stroke(g, INK, 11, -r * 0.6, r * 0.6, r * 0.6, -r * 0.6);
      stroke(g, '#c8935a', 6.5, -r * 0.6, r * 0.6, r * 0.6, -r * 0.6);
      break;
    case 'cushion':
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const [x, y] = [Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12];
        const b = a - Math.PI / 4;
        if (!i) g.moveTo(Math.cos(a - Math.PI / 2) * r * 1.12, Math.sin(a - Math.PI / 2) * r * 1.12);
        g.quadraticCurveTo(Math.cos(b) * r * 0.62, Math.sin(b) * r * 0.62, x, y);
      }
      g.closePath();
      ink(g, '#ff6f91', 4);
      stroke(g, '#ffa3b9', 5, -r * 0.42, -r * 0.42, r * 0.2, -r * 0.46);
      for (const [x, y] of [[0, 0], [-0.36, 0.3], [0.36, 0.3], [0.36, -0.2]]) {
        oval(g, x * r, y * r, 3.4, 3.4);
        g.fillStyle = '#c93f65';
        g.fill();
      }
      break;
    case 'mat':
      for (const s of [-1, 1]) for (let y = -0.55; y <= 0.56; y += 0.22) stroke(g, INK, 2.6, s * r * 0.95, y * r, s * r * 1.12, y * r);
      box(g, -r * 0.98, -r * 0.7, r * 1.96, r * 1.4, 6);
      ink(g, '#2fb3a3', 4);
      for (const [x, c] of [[-0.62, '#ffd23f'], [0, '#fff6e8'], [0.62, '#ffd23f']] as const) stroke(g, c, 7, x * r, -r * 0.5, x * r, r * 0.5);
      break;
    case 'books':
      box(g, -r * 0.92, -r * 0.72, r * 1.84, r * 1.44, 4);
      ink(g, '#fff6e8', 3.6);
      box(g, -r * 0.92, -r * 0.72, r * 1.68, r * 1.36, 4);
      ink(g, '#6a7ff0', 3.6);
      stroke(g, '#4455c4', 5, -r * 0.66, -r * 0.6, -r * 0.66, r * 0.5);
      box(g, -r * 0.34, -r * 0.42, r * 0.86, r * 0.5, 3);
      ink(g, SUN, 2.2);
      break;
  }
}

// ---------------------------------------------------------------- the prizes

export const PRIZE_BOX = { x0: -62, y0: -48, x1: 62, y1: 48 };

function platter(g: Ctx, color = '#dfe6f5'): void {
  oval(g, 0, 0, 57, 42);
  ink(g, color, 4);
  oval(g, 0, 0, 45, 32);
  g.strokeStyle = 'rgba(34,36,46,.25)';
  g.lineWidth = 2.5;
  g.stroke();
}

export function prize(g: Ctx, kind: Prize): void {
  switch (kind) {
    case 'chicken':
      platter(g);
      for (const [x, y] of [[-34, 14], [-30, -16], [34, 16], [38, -8]]) {
        oval(g, x, y, 8, 6, 0.4);
        ink(g, '#8fd05f', 2.4);
      }
      for (const s of [-1, 1]) {
        stroke(g, INK, 14, 16, s * 13, 40, s * 20);
        stroke(g, '#fff6e8', 8, 24, s * 15, 40, s * 20);
        oval(g, 42, s * 20, 5.5, 5.5);
        ink(g, '#fff6e8', 2.6);
        oval(g, 16, s * 14, 15, 10, s * 0.35);
        ink(g, '#d5803a', 3.4);
      }
      oval(g, -5, 0, 27, 22);
      ink(g, '#e2934a', 4);
      stroke(g, '#ffc98a', 6, -18, -9, 0, -13);
      for (const s of [-1, 1]) {
        oval(g, -12, s * 18, 11, 6.5, s * -0.5);
        ink(g, '#d5803a', 3);
      }
      break;
    case 'salmon':
      platter(g);
      g.beginPath();
      g.moveTo(-54, -16);
      g.quadraticCurveTo(-40, 0, -54, 16);
      g.quadraticCurveTo(-34, 12, -26, 6);
      g.quadraticCurveTo(10, 26, 48, 2);
      g.quadraticCurveTo(12, -26, -26, -6);
      g.quadraticCurveTo(-34, -12, -54, -16);
      g.closePath();
      ink(g, '#ff9478', 4);
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(-24 + i * 13, 0, 11, -0.9, 0.9);
        g.strokeStyle = '#ffd0c2';
        g.lineWidth = 3.4;
        g.stroke();
      }
      oval(g, 35, -2, 3.4, 3.4);
      g.fillStyle = INK;
      g.fill();
      for (const x of [-8, 12]) {
        oval(g, x, 22, 9, 9);
        ink(g, SUN, 2.6);
        oval(g, x, 22, 5, 5);
        g.strokeStyle = '#fff6e8';
        g.lineWidth = 2;
        g.stroke();
      }
      break;
    case 'sausages': {
      const at: [number, number, number][] = [[-42, 14, 0.7], [-22, -14, -0.8], [4, 10, 0.8], [26, -14, -0.8], [46, 12, 0.7]];
      for (let i = 0; i < 4; i++) stroke(g, INK, 5, (at[i][0] + at[i + 1][0]) / 2 - 3, (at[i][1] + at[i + 1][1]) / 2 - 3, (at[i][0] + at[i + 1][0]) / 2 + 3, (at[i][1] + at[i + 1][1]) / 2 + 3);
      for (const [x, y, a] of at) {
        oval(g, x, y, 18, 10, a);
        ink(g, '#d6564a', 3.8);
        g.save();
        g.translate(x, y);
        g.rotate(a);
        stroke(g, '#ff9b85', 4, -9, -3.5, 6, -3.5);
        g.restore();
      }
      break;
    }
    case 'cheeseboard':
      box(g, -56, -36, 112, 72, 10);
      ink(g, '#b97a42', 4);
      g.beginPath();
      g.moveTo(-44, 22);
      g.lineTo(4, 24);
      g.lineTo(-28, -26);
      g.closePath();
      ink(g, SUN, 4);
      for (const [x, y, r] of [[-26, 8, 6], [-12, 14, 4], [-28, -8, 3.6]]) {
        oval(g, x, y, r, r);
        g.fillStyle = '#d9a520';
        g.fill();
      }
      oval(g, 28, -13, 18, 15);
      ink(g, '#fff6e8', 3.6);
      stroke(g, '#ffe9a8', 4, 18, -16, 34, -19);
      for (const [x, y] of [[22, 18], [32, 14], [42, 19], [28, 26], [38, 27]]) {
        oval(g, x, y, 5.6, 5.6);
        ink(g, '#8e5bd0', 2.2);
      }
      break;
    case 'cake':
      platter(g, '#fff6e8');
      oval(g, 0, 0, 42, 31);
      ink(g, '#ff9bd2', 4);
      oval(g, 0, -2, 33, 23);
      ink(g, '#fff6e8', 3);
      for (let i = 0; i < 10; i++) {
        oval(g, Math.cos(i * 0.628) * 37, Math.sin(i * 0.628) * 26, 4.4, 4.4);
        ink(g, i % 2 ? HOT : '#fff6e8', 1.8);
      }
      for (const [x, y, c] of [[-15, -4, '#5ec8ff'], [0, 6, SUN], [15, -4, '#7be07b'], [0, -13, HOT]] as const) {
        oval(g, x, y, 4.6, 4.6);
        ink(g, c, 2.2);
        oval(g, x + 1, y - 1, 1.8, 1.8);
        g.fillStyle = '#fff3b0';
        g.fill();
      }
      break;
  }
}

/** What each leaves on the floor: the most of it, and the bits in it. */
export const MESS: Record<Prize, [string, string]> = {
  chicken: ['#a8602a', '#f0b05a'], salmon: ['#f0c45a', '#ff9478'], sausages: ['#e0ac34', '#d6564a'], cheeseboard: ['#f3cf5a', '#8e5bd0'], cake: ['#ff9bd2', '#fff6e8'],
};
export const SPLAT_BOX = { x0: -112, y0: -88, x1: 112, y1: 88 };
/** How it looks when it lands. */
export function splat(g: Ctx, kind: Prize): void {
  const [main, bits] = MESS[kind];
  let seed = 5;
  const r = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = 17;
  const out = Array.from({ length: n }, (_, i) => (i % 2 ? 0.62 + r() * 0.12 : 0.82 + r() * 0.36));
  const at = (i: number): [number, number] => [Math.cos((i / n) * TAU) * 82 * out[i % n], Math.sin((i / n) * TAU) * 60 * out[i % n]];
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const [x, y] = at(i);
    const [x1, y1] = at(i + 1);
    i ? g.quadraticCurveTo(x, y, (x + x1) / 2, (y + y1) / 2) : g.moveTo((x + x1) / 2, (y + y1) / 2);
  }
  g.closePath();
  ink(g, main, 3.4);
  for (let i = 0; i < 11; i++) {
    const a = r() * TAU;
    const d = 0.98 + r() * 0.24;
    oval(g, Math.cos(a) * 88 * d, Math.sin(a) * 66 * d, 3 + r() * 5, 2.6 + r() * 3.6, a);
    ink(g, main, 2.6);
  }
  for (let i = 0; i < 16; i++) {
    const a = r() * TAU;
    const d = Math.sqrt(r()) * 0.8;
    oval(g, Math.cos(a) * 62 * d, Math.sin(a) * 45 * d, 2.4 + r() * 3.4, 2 + r() * 2.6, a);
    ink(g, bits, 1.4);
  }
  g.globalAlpha = 0.5;
  for (const [x, y, w] of [[-38, -26, 12], [18, -34, 8], [44, 14, 6]]) {
    oval(g, x, y, w, w * 0.34, -0.4);
    g.fillStyle = '#fff';
    g.fill();
  }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------- the rest of the house

export const BOARD_BOX = { x0: -64, y0: -64, x1: 64, y1: 64 };
/** A patch of old floorboards, 120 across: loose, and cracked, until a rug is over it (`bare`). */
export function board(g: Ctx, bare: boolean): void {
  box(g, -61, -61, 122, 122, 3);
  g.fillStyle = INK;
  g.fill();
  const tones = ['#b98a5c', '#a5774a', '#c0935f', '#ab7d50'];
  for (let i = 0; i < 4; i++) {
    const y = -60 + i * 30;
    // each lies a little crooked
    g.save();
    g.translate(0, y + 15);
    g.rotate(bare ? [0.012, -0.016, 0.02, -0.01][i] : 0);
    g.fillStyle = tones[i];
    g.fillRect(-59, -13.4, 118, 26.8);
    g.fillStyle = 'rgba(255,255,255,.22)';
    g.fillRect(-59, -13.4, 118, 2);
    for (let k = 0; k < 5; k++) {
      g.globalAlpha = 0.3;
      stroke(g, '#5c3a1c', 1.3, -54 + ((k * 37 + i * 23) % 40), -9 + k * 4.6, 4 + ((k * 29 + i * 11) % 50), -8 + k * 4.4);
    }
    g.globalAlpha = 1;
    for (const x of [-52, 52]) for (const v of [-7, 7]) {
      oval(g, x, v, 2.1, 2.1);
      g.fillStyle = INK;
      g.fill();
    }
    g.restore();
  }
  if (!bare) return;
  g.globalAlpha = 0.85;
  stroke(g, INK, 2.6, -40, -46, -20, -42, -6, -48, 12, -43);
  stroke(g, INK, 2.6, 4, -12, 20, -17, 32, -11, 48, -15);
  stroke(g, INK, 2.6, -38, 14, -22, 19, -8, 13);
  stroke(g, INK, 2.6, 12, 44, 26, 48, 44, 43);
  g.globalAlpha = 1;
}

export const BED_BOX = { x0: -118, y0: -92, x1: 118, y1: 92 };
/** The dog bed: where everything they want is going. */
export function bed(g: Ctx): void {
  oval(g, 0, 0, 112, 86);
  ink(g, '#d9534f', 5);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    stroke(g, 'rgba(34,36,46,.28)', 3, Math.cos(a) * 82, Math.sin(a) * 60, Math.cos(a) * 106, Math.sin(a) * 80);
  }
  oval(g, 0, 4, 80, 58);
  ink(g, '#ffd9a8', 4);
  // a bone, stitched in the middle
  g.globalAlpha = 0.5;
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    oval(g, s * 24, 6 + t * 7, 8, 8);
    g.fillStyle = '#e8a868';
    g.fill();
  }
  g.fillStyle = '#e8a868';
  g.fillRect(-24, -1, 48, 14);
  g.globalAlpha = 1;
}

export const CHEESE_BOX = { x0: -15, y0: -14, x1: 15, y1: 14 };
export function cheese(g: Ctx): void {
  g.beginPath();
  g.moveTo(-11, 8);
  g.lineTo(11, 8);
  g.lineTo(9, -3);
  g.quadraticCurveTo(-2, -12, -11, 0);
  g.closePath();
  ink(g, SUN, 2.8);
  for (const [x, y, r] of [[-4, 3, 2.4], [4, 1, 1.9]]) {
    oval(g, x, y, r, r);
    g.fillStyle = '#d9a520';
    g.fill();
  }
}

export const VAC_BOX = { x0: -40, y0: -40, x1: 40, y1: 40 };
export function vac(g: Ctx): void {
  for (const s of [-1, 1]) stroke(g, INK, 3, 20, s * 22, 36, s * 30);
  oval(g, 0, 0, 34, 34);
  ink(g, '#e6ebf7', 4);
  g.beginPath();
  g.arc(0, 0, 28, -1.1, 1.1);
  g.strokeStyle = '#5b6488';
  g.lineWidth = 6;
  g.stroke();
  oval(g, -5, 0, 12, 12);
  ink(g, '#aab4d6', 3);
  for (const s of [-1, 1]) {
    oval(g, 15, s * 8, 3.6, 3.6);
    g.fillStyle = HOT;
    g.fill();
  }
}

export const CAGE_BOX = { x0: -32, y0: -36, x1: 32, y1: 32 };
/** What it stands on, under the mouse; and the bars, over it. */
export function cageFloor(g: Ctx): void {
  box(g, -27, -27, 54, 54, 7);
  ink(g, '#5b5f96', 4);
}
export function cageBars(g: Ctx): void {
  for (const x of [-14, 0, 14]) {
    stroke(g, INK, 5, x, -26, x, 26);
    stroke(g, '#e6ebf7', 2.2, x, -26, x, 26);
  }
  box(g, -27, -27, 54, 54, 7);
  ink(g, null, 8);
  g.strokeStyle = '#e6ebf7';
  g.lineWidth = 4;
  g.stroke();
  // a big brass padlock
  box(g, -8, 19, 16, 13, 3);
  ink(g, SUN, 3);
}

export const PAW_BOX = { x0: -20, y0: -20, x1: 20, y1: 20 };
/** A paw print: "mice, stand here". */
export function paw(g: Ctx): void {
  g.fillStyle = INK;
  oval(g, 0, 6, 9, 7.5);
  g.fill();
  for (const [x, y] of [[-10, -3], [-4, -10], [4, -10], [10, -3]]) {
    oval(g, x, y, 3.8, 4.8);
    g.fill();
  }
}

export const PLANT_BOX = { x0: -48, y0: -48, x1: 48, y1: 48 };
export function plant(g: Ctx): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    oval(g, Math.cos(a) * 25, Math.sin(a) * 25, 19, 9, a);
    ink(g, i % 2 ? '#3f9a6b' : '#57b37f', 3);
  }
  oval(g, 0, 0, 9, 9);
  ink(g, '#2f7a53', 2.6);
}

export const CLOCK_BOX = { x0: -46, y0: -46, x1: 46, y1: 46 };
export function clockFace(g: Ctx): void {
  box(g, -42, -42, 84, 84, 9);
  ink(g, '#7a4a2f', 4);
  oval(g, 0, 0, 33, 33);
  ink(g, PAPER, 3.6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    stroke(g, INK, i % 3 ? 2 : 3.6, Math.cos(a) * 25, Math.sin(a) * 25, Math.cos(a) * 29, Math.sin(a) * 29);
  }
}
