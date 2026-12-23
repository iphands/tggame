/** Every picture in the game is drawn here, in code: food sprites, holes, the blanket. */
import { EXTRAS, TIERS, itemRadius } from '../../shared/src/constants';

import { makeRng } from '@tggame/base/shared/rng';

const INK = '#1f2440';
/** Sprites are drawn this many pixels per world unit, enough for a zoomed-in phone screen. */
const RES = 3;
/** Room round the food for its outline and shadow, in world units. */
const PAD = 6;

type Ctx = CanvasRenderingContext2D;

function circle(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
}

function ink(c: Ctx, width = 2.2): void {
  c.lineWidth = width;
  c.strokeStyle = INK;
  c.lineJoin = c.lineCap = 'round';
  c.stroke();
}

function shine(c: Ctx, r: number): void {
  c.beginPath();
  c.arc(0, 0, r * 0.68, Math.PI * 1.08, Math.PI * 1.42);
  c.lineWidth = Math.max(1.6, r * 0.13);
  c.strokeStyle = 'rgba(255,255,255,.75)';
  c.lineCap = 'round';
  c.stroke();
}

/** Each drawn centred on the origin, to fit a circle of radius `r`. */
const DRAW: ((c: Ctx, r: number) => void)[] = [
  // strawberry
  (c, r) => {
    c.beginPath();
    c.moveTo(0, r);
    c.bezierCurveTo(-r * 0.5, r * 0.9, -r * 1.05, r * 0.1, -r * 0.92, -r * 0.35);
    c.bezierCurveTo(-r * 0.8, -r * 0.85, -r * 0.3, -r * 0.85, 0, -r * 0.65);
    c.bezierCurveTo(r * 0.3, -r * 0.85, r * 0.8, -r * 0.85, r * 0.92, -r * 0.35);
    c.bezierCurveTo(r * 1.05, r * 0.1, r * 0.5, r * 0.9, 0, r);
    c.closePath();
    c.fillStyle = '#ff5d73';
    c.fill();
    ink(c, 2);
    c.fillStyle = '#ffe3a6';
    for (const [x, y] of [[-0.35, 0.2], [0.35, 0.2], [0, 0.55], [-0.55, -0.2], [0.55, -0.2], [0, -0.05]]) {
      circle(c, x * r, y * r, r * 0.09);
      c.fill();
    }
    c.beginPath();
    c.moveTo(-r * 0.6, -r * 0.7);
    c.quadraticCurveTo(0, -r * 0.2, r * 0.6, -r * 0.7);
    c.quadraticCurveTo(0, -r * 1.25, -r * 0.6, -r * 0.7);
    c.fillStyle = '#3ddc97';
    c.fill();
    ink(c, 1.6);
  },
  // cookie
  (c, r) => {
    circle(c, 0, 0, r);
    c.fillStyle = '#e3aa62';
    c.fill();
    ink(c);
    c.fillStyle = '#5b3a24';
    for (const [x, y, s] of [[-0.4, -0.3, 0.17], [0.35, -0.4, 0.14], [0.05, 0.1, 0.18], [-0.45, 0.4, 0.13], [0.5, 0.35, 0.16], [-0.05, -0.65, 0.1]]) {
      circle(c, x * r, y * r, s * r);
      c.fill();
    }
    shine(c, r);
  },
  // sandwich
  (c, r) => {
    const s = r * 0.84;
    c.beginPath();
    c.roundRect(-s, -s, s * 2, s * 2, r * 0.3);
    c.fillStyle = '#c98b4a';
    c.fill();
    ink(c);
    c.beginPath();
    c.roundRect(-s * 0.8, -s * 0.8, s * 1.6, s * 1.6, r * 0.2);
    c.fillStyle = '#fbe8bd';
    c.fill();
    // lettuce and tomato peeking out along the cut
    c.beginPath();
    c.moveTo(-s * 0.8, s * 0.55);
    for (let i = 0; i <= 8; i++) c.lineTo(-s * 0.8 + (i / 8) * s * 1.6, -(-s * 0.55 + (i / 8) * s * 1.1) + (i % 2 ? -r * 0.12 : r * 0.12));
    c.lineWidth = r * 0.2;
    c.strokeStyle = '#3ddc97';
    c.lineJoin = 'round';
    c.stroke();
    c.beginPath();
    c.moveTo(-s * 0.72, s * 0.5);
    c.lineTo(s * 0.72, -s * 0.5);
    c.lineWidth = r * 0.08;
    c.strokeStyle = '#ff5d73';
    c.stroke();
    c.lineWidth = 1.6;
    c.strokeStyle = INK;
    c.stroke();
  },
  // burger: seen from the side, so its layers show
  (c, r) => {
    // the bottom bun
    c.beginPath();
    c.roundRect(-r * 0.84, r * 0.42, r * 1.68, r * 0.42, [r * 0.1, r * 0.1, r * 0.3, r * 0.3]);
    c.fillStyle = '#e3aa62';
    c.fill();
    ink(c, 2.4);
    // the patty
    c.beginPath();
    c.roundRect(-r * 0.93, r * 0.16, r * 1.86, r * 0.34, r * 0.16);
    c.fillStyle = '#6b3f26';
    c.fill();
    ink(c, 2.4);
    // cheese, its corners hanging over the patty
    c.beginPath();
    c.moveTo(-r * 0.88, r * 0.08);
    c.lineTo(r * 0.88, r * 0.08);
    c.lineTo(r * 0.5, r * 0.36);
    c.lineTo(r * 0.16, r * 0.17);
    c.lineTo(-r * 0.3, r * 0.4);
    c.lineTo(-r * 0.62, r * 0.17);
    c.closePath();
    c.fillStyle = '#ffd23f';
    c.fill();
    ink(c, 1.8);
    // tomato
    c.beginPath();
    c.roundRect(-r * 0.8, -r * 0.1, r * 1.6, r * 0.18, r * 0.08);
    c.fillStyle = '#ff5d73';
    c.fill();
    ink(c, 1.8);
    // a frill of lettuce
    c.beginPath();
    c.moveTo(-r * 0.95, -r * 0.2);
    for (let i = 0; i < 6; i++) {
      const x = -r * 0.95 + (i / 6) * r * 1.9;
      c.quadraticCurveTo(x + r * 0.16, r * 0.12, x + (r * 1.9) / 6, -r * 0.1);
    }
    c.lineTo(r * 0.95, -r * 0.2);
    c.closePath();
    c.fillStyle = '#3ddc97';
    c.fill();
    ink(c, 1.8);
    // the top bun and its seeds
    c.beginPath();
    c.moveTo(-r * 0.9, -r * 0.14);
    c.bezierCurveTo(-r * 0.95, -r * 1.2, r * 0.95, -r * 1.2, r * 0.9, -r * 0.14);
    c.closePath();
    c.fillStyle = '#e3aa62';
    c.fill();
    ink(c, 2.6);
    c.fillStyle = '#fff3d6';
    for (const [x, y, turn] of [[-0.1, -0.76, 0.2], [0.28, -0.68, 0.5], [-0.42, -0.4, -0.5], [0.06, -0.46, -0.1], [0.52, -0.38, 0.6]]) {
      c.beginPath();
      c.ellipse(x * r, y * r, r * 0.075, r * 0.045, turn, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath();
    c.arc(0, -r * 0.1, r * 0.66, Math.PI * 1.12, Math.PI * 1.36);
    c.lineWidth = r * 0.08;
    c.strokeStyle = 'rgba(255,255,255,.7)';
    c.stroke();
  },
  // pizza: whole, cut in eight
  (c, r) => {
    circle(c, 0, 0, r);
    c.fillStyle = '#d9964a';
    c.fill();
    ink(c, 2.8);
    circle(c, 0, 0, r * 0.84);
    c.fillStyle = '#d63d3d';
    c.fill();
    circle(c, 0, 0, r * 0.78);
    c.fillStyle = '#ffd56b';
    c.fill();
    // the cuts, under the toppings
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      c.moveTo(Math.cos(a) * r * 0.96, Math.sin(a) * r * 0.96);
      c.lineTo(-Math.cos(a) * r * 0.96, -Math.sin(a) * r * 0.96);
    }
    c.lineWidth = r * 0.035;
    c.strokeStyle = '#a8641f';
    c.stroke();
    // a slice of pepperoni on each piece, near in and far out by turns
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      const d = r * (i % 2 ? 0.58 : 0.44);
      circle(c, Math.cos(a) * d, Math.sin(a) * d, r * 0.13);
      c.fillStyle = '#c0304a';
      c.fill();
      ink(c, 1.8);
    }
    // basil
    for (const [x, y, turn] of [[0.12, 0.1, 0.6], [-0.3, 0.62, -0.4], [0.66, -0.08, 1.2], [-0.68, 0.06, 0.3], [0.1, -0.68, -0.8]]) {
      c.beginPath();
      c.ellipse(x * r, y * r, r * 0.1, r * 0.05, turn, 0, Math.PI * 2);
      c.fillStyle = '#3f9d4c';
      c.fill();
    }
    shine(c, r * 1.32);
  },
  // lasagna: a thick slab, its layers showing along the front
  (c, r) => {
    const w = r * 0.88;
    const top = -r * 0.68;
    const lip = r * 0.02;
    const foot = r * 0.7;
    const slab = (): void => {
      c.beginPath();
      c.roundRect(-w, top, w * 2, foot - top, r * 0.16);
    };
    slab();
    c.fillStyle = '#c0304a';
    c.fill();
    c.save();
    c.clip();
    // sheets of pasta with white sauce under them, and the red between
    const deep = (foot - lip) / 3;
    for (let i = 0; i < 3; i++) {
      const y = lip + (i + 0.62) * deep;
      for (const [dy, width, color] of [[deep * 0.2, 0.09, '#fff3d6'], [0, 0.1, '#f2c46b']] as const) {
        c.beginPath();
        c.moveTo(-w, y + dy);
        for (let k = 0; k < 6; k++) {
          const x = -w + (k / 6) * w * 2;
          c.quadraticCurveTo(x + w / 6, y + dy + (k % 2 ? -1 : 1) * r * 0.06, x + w / 3, y + dy);
        }
        c.lineWidth = r * width;
        c.strokeStyle = color;
        c.stroke();
      }
    }
    c.restore();
    // the baked cheese on top, running down the front
    c.beginPath();
    c.moveTo(-w, lip);
    c.lineTo(-w, top + r * 0.16);
    c.quadraticCurveTo(-w, top, -w + r * 0.16, top);
    c.lineTo(w - r * 0.16, top);
    c.quadraticCurveTo(w, top, w, top + r * 0.16);
    c.lineTo(w, lip);
    const drips = [0.1, 0.26, 0.06, 0.2, 0.08];
    drips.forEach((d, i) => {
      const x = w - (i / drips.length) * w * 2;
      const next = w - ((i + 1) / drips.length) * w * 2;
      c.bezierCurveTo(x - r * 0.04, lip + d * r * 1.3, next + r * 0.04, lip + d * r * 1.3, next, lip);
    });
    c.closePath();
    c.fillStyle = '#ffc94d';
    c.fill();
    ink(c, 2);
    // browned patches, sauce coming through, and a sprig of basil
    for (const [x, y, rx, ry, color] of [
      [-0.55, -0.45, 0.16, 0.08, '#d9862f'], [0.5, -0.5, 0.18, 0.07, '#d9862f'], [0.6, -0.16, 0.12, 0.07, '#d9862f'], [-0.24, -0.12, 0.14, 0.06, '#d9862f'],
      [-0.62, -0.16, 0.1, 0.06, '#d63d3d'], [0.24, -0.14, 0.09, 0.05, '#d63d3d'], [-0.12, -0.56, 0.11, 0.05, '#d63d3d'],
    ] as const) {
      c.beginPath();
      c.ellipse(x * r, y * r, rx * r, ry * r, 0, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
    }
    for (const side of [-1, 1]) {
      c.beginPath();
      c.ellipse(side * r * 0.12, -r * 0.35, r * 0.16, r * 0.08, side * -0.45, 0, Math.PI * 2);
      c.fillStyle = '#3f9d4c';
      c.fill();
      ink(c, 1.8);
    }
    slab();
    ink(c, 3);
  },
  // turkey: a whole roast bird seen from above, drumsticks towards the bottom
  (c, r) => {
    const SKIN = '#c97a2b';
    const GLAZE = '#e6a04a';
    const BONE = '#fff3d6';
    const oval = (x: number, y: number, rx: number, ry: number, turn: number): void => {
      c.beginPath();
      c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    };
    // a ring of greens under the bird, peeking out round the edge
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      oval(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, r * 0.2, r * 0.12, a + Math.PI / 2);
      c.fillStyle = i % 2 ? '#5fbf5a' : '#3f9d4c';
      c.fill();
      ink(c, 1.6);
    }
    // wings, tucked in at the sides
    for (const side of [-1, 1]) {
      oval(side * r * 0.62, -r * 0.12, r * 0.2, r * 0.36, side * 0.35);
      c.fillStyle = SKIN;
      c.fill();
      ink(c, 2.4);
    }
    // drumsticks, bone ends first so the meat overlaps them
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side * r * 0.36, r * 0.44);
      c.rotate(side * -0.55);
      c.fillStyle = BONE;
      c.beginPath();
      c.roundRect(-r * 0.055, r * 0.2, r * 0.11, r * 0.26, r * 0.05);
      c.fill();
      ink(c, 2);
      for (const dx of [-0.07, 0.07]) {
        circle(c, dx * r, r * 0.47, r * 0.075);
        c.fill();
        ink(c, 2);
      }
      oval(0, 0, r * 0.2, r * 0.32, 0);
      c.fillStyle = SKIN;
      c.fill();
      ink(c, 2.4);
      c.restore();
    }
    // the breast
    oval(0, -r * 0.14, r * 0.56, r * 0.62, 0);
    c.fillStyle = SKIN;
    c.fill();
    ink(c, 3);
    oval(0, -r * 0.2, r * 0.42, r * 0.46, 0);
    c.fillStyle = GLAZE;
    c.fill();
    // the seam down the middle and a few roasting marks
    c.strokeStyle = '#9a5416';
    c.lineWidth = r * 0.045;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, -r * 0.58);
    c.quadraticCurveTo(r * 0.05, -r * 0.15, 0, r * 0.3);
    for (const side of [-1, 1]) {
      c.moveTo(side * r * 0.18, -r * 0.42);
      c.quadraticCurveTo(side * r * 0.3, -r * 0.2, side * r * 0.2, r * 0.02);
    }
    c.stroke();
    // a glint on the glaze
    c.beginPath();
    c.arc(-r * 0.05, -r * 0.2, r * 0.36, Math.PI * 1.1, Math.PI * 1.4);
    c.lineWidth = r * 0.07;
    c.strokeStyle = 'rgba(255,255,255,.7)';
    c.stroke();
  },
  // prize box: a wrapped present with a question mark
  (c, r) => {
    const half = r * 0.8;
    c.beginPath();
    c.roundRect(-half, -half, half * 2, half * 2, r * 0.2);
    c.fillStyle = '#ffd23f';
    c.fill();
    ink(c, 2.4);
    c.fillStyle = '#ff5d73';
    c.fillRect(-r * 0.16, -half, r * 0.32, half * 2);
    c.fillRect(-half, -r * 0.16, half * 2, r * 0.32);
    c.beginPath();
    c.roundRect(-half, -half, half * 2, half * 2, r * 0.2);
    ink(c, 2.4);
    // the bow
    for (const side of [-1, 1]) {
      c.beginPath();
      c.ellipse(side * r * 0.3, -half - r * 0.04, r * 0.26, r * 0.17, side * -0.5, 0, Math.PI * 2);
      c.fillStyle = '#ff5d73';
      c.fill();
      ink(c, 1.8);
    }
    circle(c, 0, -half, r * 0.13);
    c.fillStyle = '#fff';
    c.fill();
    ink(c, 1.6);
    c.font = `${r * 1.05}px 'Chewy', sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.strokeText('?', 0, r * 0.12);
    c.fillStyle = '#fff';
    c.fillText('?', 0, r * 0.12);
  },
  // rotten fish: green, cross-eyed, and it stinks
  (c, r) => {
    // the stink
    c.strokeStyle = '#8e44d9';
    c.lineWidth = r * 0.13;
    c.lineCap = 'round';
    for (const x of [-0.45, 0.05, 0.5]) {
      c.beginPath();
      c.moveTo(x * r, -r * 0.5);
      c.bezierCurveTo(x * r - r * 0.2, -r * 0.7, x * r + r * 0.2, -r * 0.82, x * r, -r * 1.02);
      c.stroke();
    }
    // tail
    c.beginPath();
    c.moveTo(r * 0.45, r * 0.12);
    c.lineTo(r * 0.98, -r * 0.28);
    c.lineTo(r * 0.98, r * 0.52);
    c.closePath();
    c.fillStyle = '#7a9a3a';
    c.fill();
    ink(c, 2);
    // body
    c.beginPath();
    c.ellipse(-r * 0.12, r * 0.12, r * 0.72, r * 0.44, 0, 0, Math.PI * 2);
    c.fillStyle = '#a3c14a';
    c.fill();
    ink(c, 2.4);
    // mouldy spots
    c.fillStyle = '#5c7d2a';
    for (const [x, y, k] of [[0.1, 0.2, 0.1], [-0.2, 0.32, 0.07], [0.3, 0.02, 0.07]]) {
      circle(c, x * r, y * r, k * r);
      c.fill();
    }
    // a crossed-out eye
    c.strokeStyle = INK;
    c.lineWidth = r * 0.1;
    c.beginPath();
    c.moveTo(-r * 0.62, -r * 0.08);
    c.lineTo(-r * 0.4, r * 0.14);
    c.moveTo(-r * 0.4, -r * 0.08);
    c.lineTo(-r * 0.62, r * 0.14);
    c.stroke();
  },
];

export type Sprite = { img: HTMLCanvasElement; /** Half the sprite's size in world units. */ half: number };

/** Half the size of a piece of food's picture, in world units: the food and the room round it. */
export const foodHalf = (tier: number): number => itemRadius(tier) + PAD;

/**
 * One piece of food of `tier`, about the origin, with its shadow: what a sprite of it is a picture
 * of. `c` must be empty there: the light is laid only over what the food has painted, and the
 * shadow goes in behind it.
 */
export function paintFood(c: Ctx, tier: number): void {
  const r = itemRadius(tier);
  DRAW[tier](c, r);
  c.save();
  // the sun is up and to the left of every blanket
  c.globalCompositeOperation = 'source-atop';
  const lit = c.createRadialGradient(-r * 0.45, -r * 0.55, r * 0.05, -r * 0.1, -r * 0.1, r * 1.25);
  lit.addColorStop(0, 'rgba(255,255,255,.38)');
  lit.addColorStop(0.4, 'rgba(255,255,255,0)');
  lit.addColorStop(0.7, 'rgba(60,24,40,0)');
  lit.addColorStop(1, 'rgba(60,24,40,.36)');
  c.fillStyle = lit;
  c.fillRect(-r - PAD, -r - PAD, (r + PAD) * 2, (r + PAD) * 2);
  // a soft shadow, so food sits on the blanket rather than in it
  c.globalCompositeOperation = 'destination-over';
  const reach = r * 0.98 + PAD * 0.6;
  const dark = c.createRadialGradient(r * 0.1, r * 0.18, r * 0.62, r * 0.1, r * 0.18, reach);
  dark.addColorStop(0, 'rgba(31,36,64,.42)');
  dark.addColorStop(1, 'rgba(31,36,64,0)');
  c.fillStyle = dark;
  circle(c, r * 0.1, r * 0.18, reach);
  c.fill();
  c.restore();
}

/** What is left in the air of a bite: two colours for each tier, then the prize box's and the fish's. */
export const CRUMBS: readonly (readonly [string, string])[] = [
  ['#ff5d73', '#ffe3a6'],
  ['#e3aa62', '#5b3a24'],
  ['#fbe8bd', '#3ddc97'],
  ['#e3aa62', '#6b3f26'],
  ['#ffd23f', '#e2483d'],
  ['#ffd98a', '#d9472f'],
  ['#c9782f', '#f3c07a'],
  ['#ffd23f', '#fffaf0'],
  ['#9bbf4d', '#5c7d2a'],
];
/** The food that comes out of an oven, and steams. */
export const HOT_FROM = 3;

function makeSprite(tier: number): Sprite {
  const half = foodHalf(tier);
  const img = document.createElement('canvas');
  img.width = img.height = Math.ceil(half * 2 * RES);
  const c = img.getContext('2d')!;
  c.scale(RES, RES);
  c.translate(half, half);
  paintFood(c, tier);
  return { img, half };
}

let sprites: Sprite[] | null = null;
/** One sprite per tier: the food, then the prize box and the rotten fish. */
export const foodSprites = (): Sprite[] => (sprites ??= [...TIERS, ...EXTRAS].map((_, tier) => makeSprite(tier)));
/** A font arrived late (the prize box has a letter on it): the sprites are drawn again when next wanted. */
export const foodStale = (): void => {
  sprites = null;
};

/** Draw a food sprite centred at (x, y) in the current transform, `scale` times its natural size. */
export function drawFood(c: Ctx, tier: number, x: number, y: number, scale = 1, turn = 0): void {
  const s = foodSprites()[tier];
  const half = s.half * scale;
  if (turn) {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.drawImage(s.img, -half, -half, half * 2, half * 2);
    c.restore();
  } else c.drawImage(s.img, x - half, y - half, half * 2, half * 2);
}

/** A hole in the blanket with a rim in its player's colour. `pulse` (0..1) fattens the rim after a bite. */
export function drawHole(c: Ctx, x: number, y: number, r: number, color: string, pulse = 0): void {
  const rim = holeRim(r, pulse);
  circle(c, x, y, r + rim * 0.5);
  c.fillStyle = INK;
  c.fill();
  circle(c, x, y, r + rim * 0.5 - HOLE_LINE);
  c.fillStyle = color;
  c.fill();
  circle(c, x, y, r - rim * 0.5);
  c.fillStyle = INK;
  c.fill();
  c.save();
  c.translate(x, y);
  circle(c, 0, 0, holePit(r, rim));
  c.fillStyle = pitFill(c, r);
  c.fill();
  c.restore();
}

/** How wide a hole's rim is: fatter for a moment after a bite (`pulse`, 0 to 1). */
export const holeRim = (r: number, pulse: number): number => Math.max(3, r * 0.16) * (1 + pulse * 0.6);
/** The ink line either side of the rim's colour. */
export const HOLE_LINE = 1.5;
/** How far out the dark of the hole itself goes, inside a rim `rim` wide. */
export const holePit = (r: number, rim: number): number => Math.max(1, r - rim * 0.5 - HOLE_LINE);
/** The dark down a hole of radius `r` about the origin: deepest a little below the middle. */
export function pitFill(c: Ctx, r: number): CanvasGradient {
  const g = c.createRadialGradient(0, r * 0.25, r * 0.1, 0, 0, r);
  // black at the bottom, and the wall of it catching the light toward the lip
  g.addColorStop(0, '#05040c');
  g.addColorStop(0.5, '#0f0b22');
  g.addColorStop(0.8, '#2b2350');
  g.addColorStop(1, '#5a4d96');
  return g;
}

/** The ink every outline here is drawn in. */
export const INK_COLOR = INK;

const BAND = 80;

/** The gingham blanket, drawing only the bands between (x0, y0) and (x1, y1). */
export function drawBlanket(c: Ctx, w: number, h: number, x0: number, y0: number, x1: number, y1: number): void {
  c.fillStyle = 'rgba(20,50,24,.3)';
  c.beginPath();
  c.roundRect(8, 12, w, h, 18);
  c.fill();
  c.beginPath();
  c.roundRect(0, 0, w, h, 18);
  c.fillStyle = '#fff7ea';
  c.fill();
  c.save();
  c.clip();
  c.fillStyle = 'rgba(255,93,115,.2)';
  const ax = Math.max(0, x0);
  const ay = Math.max(0, y0);
  const bx = Math.min(w, x1);
  const by = Math.min(h, y1);
  for (let x = Math.floor(ax / (BAND * 2)) * BAND * 2; x < bx; x += BAND * 2) c.fillRect(x, ay, BAND, by - ay);
  for (let y = Math.floor(ay / (BAND * 2)) * BAND * 2; y < by; y += BAND * 2) c.fillRect(ax, y, bx - ax, BAND);
  c.restore();
  c.beginPath();
  c.roundRect(0, 0, w, h, 18);
  c.lineWidth = 4;
  c.strokeStyle = INK;
  c.stroke();
  // stitching just inside the hem
  c.beginPath();
  c.roundRect(9, 9, w - 18, h - 18, 12);
  c.lineWidth = 2;
  c.setLineDash([10, 8]);
  c.strokeStyle = 'rgba(31,36,64,.35)';
  c.stroke();
  c.setLineDash([]);
}

export const GRASS = '#5fae57';

/** Room round the blanket in its picture, in world units: the grass it lies on. */
export const BLANKET_MARGIN = 230;

/** The grass a blanket lies on, `m` past it on every side: mown a little unevenly, with blades, clover and daisies, thinning out to the plain colour the canvas is cleared to. */
function drawGrass(c: Ctx, w: number, h: number, m: number): void {
  const rnd = makeRng(w + h);
  const spot = (): [number, number, number] => {
    // somewhere off the blanket, and how close to it (1) or to the picture's edge (0)
    for (;;) {
      const x = -m + rnd() * (w + m * 2);
      const y = -m + rnd() * (h + m * 2);
      const out = Math.max(-x, x - w, -y, y - h);
      if (out > 4) return [x, y, 1 - out / m];
    }
  };
  const area = ((w + m * 2) * (h + m * 2) - w * h) / 1e6;
  for (let i = 0; i < 90 * area; i++) {
    const [x, y, near] = spot();
    const r = 40 + rnd() * 80;
    const patch = c.createRadialGradient(x, y, 0, x, y, r);
    const tone = i % 2 ? '44,110,58' : '128,196,104';
    patch.addColorStop(0, `rgba(${tone},${0.3 * near})`);
    patch.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = patch;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.lineCap = 'round';
  for (let i = 0; i < 3600 * area; i++) {
    const [x, y, near] = spot();
    if (rnd() > near * 1.3) continue;
    const s = 6 + rnd() * 9;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x, y - s * 0.6, x + (rnd() - 0.4) * s * 0.9, y - s);
    c.lineWidth = 1.4 + rnd() * 1.2;
    c.strokeStyle = ['rgba(47,116,60,.75)', 'rgba(126,196,100,.8)', 'rgba(74,150,74,.9)'][i % 3];
    c.stroke();
  }
  for (let i = 0; i < 70 * area; i++) {
    const [x, y, near] = spot();
    if (rnd() > near * 1.5) continue;
    if (i % 3) {
      // clover
      c.fillStyle = '#3f9150';
      for (let a = 0; a < 3; a++) {
        circle(c, x + Math.cos(a * 2.1) * 3.4, y + Math.sin(a * 2.1) * 3.4, 3.2);
        c.fill();
      }
      continue;
    }
    c.fillStyle = 'rgba(28,70,36,.35)';
    circle(c, x + 2, y + 3, 7);
    c.fill();
    c.fillStyle = '#fffaf0';
    for (let a = 0; a < 7; a++) {
      circle(c, x + Math.cos((a / 7) * 6.283) * 5, y + Math.sin((a / 7) * 6.283) * 5, 2.6);
      c.fill();
    }
    c.fillStyle = '#ffc93c';
    circle(c, x, y, 3);
    c.fill();
  }
}

/** What makes the gingham cloth: its weave, the creases it was folded along, and the light over it. Laid over the blanket. */
function drawCloth(c: Ctx, w: number, h: number): void {
  c.save();
  c.beginPath();
  c.roundRect(2, 2, w - 4, h - 4, 16);
  c.clip();
  // the weave: threads over and under, from one small square of it
  const n = 8;
  const bit = document.createElement('canvas');
  bit.width = bit.height = n;
  const b = bit.getContext('2d')!;
  b.fillStyle = 'rgba(120,40,60,.085)';
  b.fillRect(0, 0, n / 2, 1.4);
  b.fillRect(n / 2, n / 2, n / 2, 1.4);
  b.fillStyle = 'rgba(255,255,255,.3)';
  b.fillRect(0, n / 2, 1.4, n / 2);
  b.fillRect(n / 2, 0, 1.4, n / 2);
  c.fillStyle = c.createPattern(bit, 'repeat')!;
  c.fillRect(0, 0, w, h);
  // folded in three one way and in two the other: a lit side and a dark side to each crease
  const crease = (x0: number, y0: number, x1: number, y1: number): void => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(90,30,56,0)');
    g.addColorStop(0.46, 'rgba(90,30,56,.13)');
    g.addColorStop(0.5, 'rgba(255,255,255,.5)');
    g.addColorStop(0.56, 'rgba(255,255,255,.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
  };
  for (const k of [1 / 3, 2 / 3]) {
    crease(w * k - 34, 0, w * k + 34, 0);
    c.fillRect(w * k - 34, 0, 68, h);
  }
  crease(0, h / 2 - 34, 0, h / 2 + 34);
  c.fillRect(0, h / 2 - 34, w, 68);
  // it does not lie quite flat
  const rnd = makeRng(w * 3 + h);
  for (let i = 0; i < (w * h) / 42000; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 60 + rnd() * 110;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const tone = i % 2 ? '120,40,70' : '255,255,255';
    g.addColorStop(0, `rgba(${tone},${i % 2 ? 0.07 : 0.2})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // a few old crumbs, far too small to be food
  for (let i = 0; i < (w * h) / 26000; i++) {
    circle(c, rnd() * w, rnd() * h, 0.9 + rnd());
    c.fillStyle = i % 2 ? 'rgba(160,104,56,.5)' : 'rgba(110,64,40,.35)';
    c.fill();
  }
  c.restore();
}

/** The fringe at the two short ends of the blanket. */
function drawFringe(c: Ctx, w: number, h: number): void {
  const rnd = makeRng(9);
  c.lineCap = 'round';
  for (const [x, way] of [[0, -1], [w, 1]] as const) {
    for (let y = 16; y < h - 12; y += 9) {
      const tip = x + way * (15 + rnd() * 5);
      const dy = (rnd() - 0.5) * 6;
      for (const [lw, color] of [[5.4, INK], [2.8, '#fff1dc']] as const) {
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + way * 8, y + dy * 0.2, tip, y + dy);
        c.lineWidth = lw;
        c.strokeStyle = color;
        c.stroke();
      }
    }
  }
}

/**
 * The whole blanket on the grass as one picture with no holes in it, `k` pixels to the world unit,
 * the blanket's own corner `BLANKET_MARGIN` in from the picture's. A blanket never changes, so a
 * drawing that keeps pictures draws it once.
 */
export function blanketPicture(w: number, h: number, k: number): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  pic.width = Math.ceil((w + BLANKET_MARGIN * 2) * k);
  pic.height = Math.ceil((h + BLANKET_MARGIN * 2) * k);
  const c = pic.getContext('2d')!;
  c.fillStyle = GRASS;
  c.fillRect(0, 0, pic.width, pic.height);
  c.setTransform(k, 0, 0, k, BLANKET_MARGIN * k, BLANKET_MARGIN * k);
  drawGrass(c, w, h, BLANKET_MARGIN);
  // the shade it throws on the grass
  c.save();
  for (let i = 7; i >= 1; i--) {
    c.beginPath();
    c.roundRect(4 - i * 2.4, 9 - i * 2, w + i * 5, h + i * 5, 18 + i * 3);
    c.fillStyle = 'rgba(16,48,24,.075)';
    c.fill();
  }
  c.restore();
  drawFringe(c, w, h);
  drawBlanket(c, w, h, 0, 0, w, h);
  drawCloth(c, w, h);
  return pic;
}
export const TIER_NAMES = ['strawberries', 'cookies', 'sandwiches', 'burgers', 'pizzas', 'lasagnas', 'turkeys'] as const;

/** What the Use button and the banners call each power, in `POWERS` order. */
export const POWER_NAMES = ['🧲 Super Gravity', '⚡ Turbo', '🍗 Feast'] as const;
