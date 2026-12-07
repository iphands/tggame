/** Every picture in the game is drawn here, in code: food sprites, holes, the blanket. */
import { EXTRAS, TIERS, itemRadius } from '../../shared/src/constants';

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
  // berry
  (c, r) => {
    circle(c, 0, 0, r);
    c.fillStyle = '#ff5d73';
    c.fill();
    ink(c, 2);
    c.fillStyle = '#ffe3a6';
    for (const [x, y] of [[-0.3, 0.25], [0.3, 0.1], [0, 0.55], [-0.45, -0.2]]) {
      circle(c, x * r, y * r, r * 0.09);
      c.fill();
    }
    c.beginPath();
    c.moveTo(-r * 0.55, -r * 0.75);
    c.quadraticCurveTo(0, -r * 0.2, r * 0.55, -r * 0.75);
    c.quadraticCurveTo(0, -r * 1.25, -r * 0.55, -r * 0.75);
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
  // pie
  (c, r) => {
    circle(c, 0, 0, r);
    c.fillStyle = '#e2a868';
    c.fill();
    ink(c, 2.6);
    circle(c, 0, 0, r * 0.78);
    c.fillStyle = '#c0304a';
    c.fill();
    ink(c, 1.8);
    c.save();
    circle(c, 0, 0, r * 0.78);
    c.clip();
    c.lineWidth = r * 0.14;
    c.strokeStyle = '#f0c486';
    for (let i = -2; i <= 2; i++) {
      c.beginPath();
      c.moveTo(i * r * 0.36 - r, -r);
      c.lineTo(i * r * 0.36 + r, r);
      c.moveTo(i * r * 0.36 + r, -r);
      c.lineTo(i * r * 0.36 - r, r);
      c.stroke();
    }
    c.restore();
    c.lineWidth = r * 0.07;
    c.strokeStyle = '#c98b4a';
    c.setLineDash([r * 0.16, r * 0.14]);
    circle(c, 0, 0, r * 0.89);
    c.stroke();
    c.setLineDash([]);
  },
  // melon
  (c, r) => {
    circle(c, 0, 0, r);
    c.fillStyle = '#46b356';
    c.fill();
    c.save();
    c.clip();
    c.strokeStyle = '#237a3a';
    c.lineWidth = r * 0.13;
    c.lineCap = 'round';
    for (let i = -3; i <= 3; i++) {
      c.beginPath();
      c.moveTo(i * r * 0.33, -r);
      c.bezierCurveTo(i * r * 0.5, -r * 0.3, i * r * 0.5, r * 0.3, i * r * 0.33, r);
      c.stroke();
    }
    c.restore();
    circle(c, 0, 0, r);
    ink(c, 3);
    shine(c, r);
    circle(c, 0, -r * 0.93, r * 0.07);
    c.fillStyle = '#5b3a24';
    c.fill();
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

/** One piece of food of `tier`, about the origin, with its shadow: what a sprite of it is a picture of. */
export function paintFood(c: Ctx, tier: number): void {
  const r = itemRadius(tier);
  // a soft shadow, so food sits on the blanket rather than in it
  circle(c, r * 0.1, r * 0.16, r * 0.98);
  c.fillStyle = 'rgba(31,36,64,.2)';
  c.fill();
  DRAW[tier](c, r);
}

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
  g.addColorStop(0, '#05040c');
  g.addColorStop(1, '#2b2350');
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

/** Room round the blanket in its picture, in world units: its shadow falls down and to the right, and its hem is inked. */
export const BLANKET_MARGIN = 16;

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
  drawBlanket(c, w, h, 0, 0, w, h);
  return pic;
}
export const TIER_NAMES = ['berries', 'cookies', 'sandwiches', 'pies', 'melons', 'turkeys'] as const;

/** What the Use button and the banners call each power, in `POWERS` order. */
export const POWER_NAMES = ['🧲 Super Gravity', '⚡ Turbo', '🍗 Feast'] as const;
