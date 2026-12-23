/** Everything on the floor is drawn here, in code: lines, bikes, blocks, the grid. Units are cells. */
import type { Rect } from '../../shared/src/arenas';

export const FLOOR = '#0d0729';
export const VOID = '#07041a';
const GRID = 'rgba(124, 108, 255, 0.13)';
const GRID_BOLD = 'rgba(124, 108, 255, 0.3)';
const EDGE = '#7c6cff';
const DANGER = '#ff3d6e';

/** What of the floor never changes in a round: the floor itself, its grid and its blocks. */
function drawGround(c: CanvasRenderingContext2D, w: number, h: number, blocks: readonly Rect[], k: number, x0: number, y0: number, x1: number, y1: number): void {
  c.fillStyle = FLOOR;
  c.fillRect(0, 0, w, h);
  // lit a little from the middle, so that it is a floor and not a hole
  c.save();
  c.scale(w, h);
  const lit = c.createRadialGradient(0.5, 0.5, 0.05, 0.5, 0.5, 0.75);
  lit.addColorStop(0, 'rgba(78, 52, 190, 0.3)');
  lit.addColorStop(0.6, 'rgba(48, 28, 128, 0.14)');
  lit.addColorStop(1, 'rgba(7, 4, 26, 0.4)');
  c.fillStyle = lit;
  c.fillRect(0, 0, 1, 1);
  c.restore();
  // fewer grid lines when the cells are small
  const step = k >= 14 ? 1 : k >= 7 ? 2 : 4;
  const px = 1 / k;
  for (const bold of [false, true]) {
    c.beginPath();
    for (let x = Math.max(0, Math.ceil(x0 / step) * step); x <= Math.min(w, x1); x += step) {
      if ((x % 8 === 0) !== bold) continue;
      c.moveTo(x, Math.max(0, y0));
      c.lineTo(x, Math.min(h, y1));
    }
    for (let y = Math.max(0, Math.ceil(y0 / step) * step); y <= Math.min(h, y1); y += step) {
      if ((y % 8 === 0) !== bold) continue;
      c.moveTo(Math.max(0, x0), y);
      c.lineTo(Math.min(w, x1), y);
    }
    c.lineWidth = px;
    c.strokeStyle = bold ? GRID_BOLD : GRID;
    c.stroke();
  }
  // a point of light where the bold lines cross
  for (let x = 8; x < w; x += 8) {
    for (let y = 8; y < h; y += 8) {
      const dot = c.createRadialGradient(x, y, 0, x, y, 0.7);
      dot.addColorStop(0, 'rgba(190, 178, 255, 0.75)');
      dot.addColorStop(0.3, 'rgba(124, 108, 255, 0.28)');
      dot.addColorStop(1, 'rgba(124, 108, 255, 0)');
      c.fillStyle = dot;
      c.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
    }
  }
  for (const b of blocks) drawBlock(c, b, px);
}

/**
 * A block, standing up out of the floor: light spilt round its foot, four sloping sides and a top.
 * The floor may lie turned, so it is lit from straight above, the same from every side. Nothing of
 * it but its glow reaches past the squares it fills: what you see is what you hit.
 */
function drawBlock(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, px: number): void {
  for (let i = 5; i >= 1; i--) {
    const o = i * 0.26;
    c.fillStyle = 'rgba(124, 108, 255, 0.05)';
    c.beginPath();
    c.roundRect(x - o, y - o, w + o * 2, h + o * 2, o);
    c.fill();
  }
  const s = Math.min(0.55, w * 0.28, h * 0.28);
  const side = (color: string, ...p: number[]): void => {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  side('#33268a', x, y, x + w, y, x + w - s, y + s, x + s, y + s);
  side('#2a1f72', x, y, x + s, y + s, x + s, y + h - s, x, y + h);
  side('#21185c', x + w, y, x + w, y + h, x + w - s, y + h - s, x + w - s, y + s);
  side('#191148', x, y + h, x + s, y + h - s, x + w - s, y + h - s, x + w, y + h);
  const top = c.createLinearGradient(x, y, x + w, y + h);
  top.addColorStop(0, '#2c2170');
  top.addColorStop(1, '#1a1246');
  c.fillStyle = top;
  c.fillRect(x + s, y + s, w - s * 2, h - s * 2);
  // slats across the top
  c.save();
  c.beginPath();
  c.rect(x + s, y + s, w - s * 2, h - s * 2);
  c.clip();
  c.beginPath();
  for (let o = -h; o < w; o += 0.9) {
    c.moveTo(x + o, y + h);
    c.lineTo(x + o + h, y);
  }
  c.lineWidth = Math.max(px, 0.09);
  c.strokeStyle = 'rgba(124, 108, 255, 0.2)';
  c.stroke();
  c.restore();
  c.lineWidth = Math.max(px, 0.07);
  c.strokeStyle = 'rgba(174, 162, 255, 0.65)';
  c.strokeRect(x + s, y + s, w - s * 2, h - s * 2);
  c.lineWidth = Math.max(2 * px, 0.14);
  c.strokeStyle = EDGE;
  c.strokeRect(x, y, w, h);
}

/** The part of the floor the rim has swallowed, and the edge of what is left: its fill, its colour with `ring` cells swallowed, and how wide (cells, for `k` pixels to the cell). */
export const RIM_FILL = 'rgba(255, 61, 110, 0.2)';
export const rimColor = (ring: number): string => (ring > 0 ? DANGER : EDGE);
export const rimWidth = (k: number): number => Math.max(3 / k, 0.22);

/** Room round the floor in its picture, in cells: the light it spills into the dark. */
export const GROUND_MARGIN = 7;

/**
 * The ground as one picture with no holes in it, `k` pixels to the cell (which is also how fine
 * its grid is drawn), the floor's own corner `GROUND_MARGIN` cells in from the picture's. It
 * never changes in a round, so a drawing that keeps pictures draws it once.
 */
export function groundPicture(w: number, h: number, blocks: readonly Rect[], k: number, sharp: number): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  pic.width = Math.ceil((w + GROUND_MARGIN * 2) * k * sharp);
  pic.height = Math.ceil((h + GROUND_MARGIN * 2) * k * sharp);
  const c = pic.getContext('2d')!;
  c.fillStyle = VOID;
  c.fillRect(0, 0, pic.width, pic.height);
  c.setTransform(k * sharp, 0, 0, k * sharp, GROUND_MARGIN * k * sharp, GROUND_MARGIN * k * sharp);
  // the floor hangs in the dark: its light runs out round it, and falls away in lines
  const M = GROUND_MARGIN;
  const n = 16;
  for (let i = n; i >= 1; i--) {
    const o = (i / n) ** 1.4 * M * 0.96;
    c.beginPath();
    c.roundRect(-o, -o, w + o * 2, h + o * 2, o);
    c.fillStyle = 'rgba(98, 74, 255, 0.022)';
    c.fill();
  }
  c.lineWidth = 1 / k;
  for (const [i, a] of [[1, 0.3], [2.2, 0.17], [3.8, 0.09], [5.8, 0.045]] as const) {
    c.strokeStyle = `rgba(124, 108, 255, ${a})`;
    c.strokeRect(-i, -i, w + i * 2, h + i * 2);
  }
  drawGround(c, w, h, blocks, k, 0, 0, w, h);
  return pic;
}

/** The three strokes of a line of light, widest first: how wide (cells, for `k` pixels to the cell), which colour (null: the rider's), how strong. */
export const lineStrokes = (k: number): { w: number; color: string | null; alpha: number }[] => [
  { w: Math.max(0.95, 5 / k), color: null, alpha: 0.22 },
  { w: Math.max(0.4, 2.4 / k), color: null, alpha: 1 },
  { w: Math.max(0.1, 0.8 / k), color: '#fff', alpha: 0.75 },
];
/** And the two of the way ahead of a rival. */
export const aheadStrokes = (k: number): { w: number; alpha: number }[] => [
  { w: Math.max(0.95, 5 / k), alpha: 0.14 },
  { w: Math.max(0.3, 1.6 / k), alpha: 0.45 },
];
/** Is there any way ahead worth drawing, from a bike at (x, y) through `corners` to (tx, ty)? */
export const aheadShown = (x: number, y: number, corners: readonly number[], tx: number, ty: number): boolean => !(Math.abs(tx - x) + Math.abs(ty - y) < 0.05 && !corners.length);

/** A bike is drawn in units of this many cells: never smaller than a thumb can follow. */
export const bikeSize = (k: number): number => Math.max(1, 12 / k);
/** The parts of a bike, in those units, facing right. */
export const BIKE = {
  body: [0.85, 0, 0.15, -0.44, -0.75, -0.44, -0.75, 0.44, 0.15, 0.44],
  line: 0.2,
  /** The headlight: a wedge of white fading out ahead. */
  beam: { x0: 0.4, x1: 5, half: 1.5, alpha: 0.22 },
  /** The buster's ring of dashes, and the ring that marks our own bike while the count runs. */
  bust: { r: 1.25, w: 0.12, dash: 0.35, gap: 0.25 },
  mine: { r: 1.7, swell: 0.25, w: 0.1 },
  /** The streaks either side of a bike that is slipping along a wall. */
  slip: { side: 0.62, from: -0.2, to: -0.9, w: 0.08, color: 'rgba(255,255,255,0.6)' },
  /** The brake lights: a red bar across the tail, and the glow it throws behind. */
  brake: { x: -0.82, side: 0.5, w: 0.3, r: 1.8, color: '#ff2d4f' },
};
/** The light under a bike, in its own units, and how strong; and the haze a line of light throws on the floor (cells wide). */
export const POOL = { r: 3.4, alpha: 0.55 };
export const HAZE = { w: 3.4, alpha: 0.2 };
export const flameLength = (t: number): number => 1.1 + 0.5 * Math.sin(t / 28);
export const bustAlpha = (t: number): number => 0.45 + 0.25 * Math.sin(t / 40);
/** The buster's dashes creep round: how far, in cells. */
export const bustOffset = (t: number): number => -t / 90;
export const mineAlpha = (t: number): number => 0.5 + 0.4 * Math.sin(t / 160);
export const mineR = (t: number): number => BIKE.mine.r + BIKE.mine.swell * Math.sin(t / 160);
export const slipSlide = (t: number): number => ((t / 60) % 1) * 0.5;

/** The body of a bike about the origin, facing right, in its own units: white, edged in its rider's colour. */
export function bikeBody(c: CanvasRenderingContext2D, color: string): void {
  const b = BIKE.body;
  const outline = (): void => {
    c.beginPath();
    c.moveTo(b[0], b[1]);
    for (let i = 2; i < b.length; i += 2) c.lineTo(b[i], b[i + 1]);
    c.closePath();
  };
  outline();
  c.fillStyle = '#fff';
  c.fill();
  c.save();
  c.clip();
  // the tail takes its rider's colour, and the flanks fall away from the light
  const run = c.createLinearGradient(-0.8, 0, 0.7, 0);
  run.addColorStop(0, color);
  run.addColorStop(0.75, 'rgba(255,255,255,0)');
  c.globalAlpha = 0.75;
  c.fillStyle = run;
  c.fillRect(-1, -1, 2, 2);
  c.globalAlpha = 1;
  const round = c.createLinearGradient(0, -0.44, 0, 0.44);
  round.addColorStop(0, 'rgba(13,7,41,.5)');
  round.addColorStop(0.35, 'rgba(13,7,41,0)');
  round.addColorStop(0.65, 'rgba(13,7,41,0)');
  round.addColorStop(1, 'rgba(13,7,41,.5)');
  c.fillStyle = round;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
  // the canopy, and the light on it
  c.beginPath();
  c.ellipse(0.02, 0, 0.34, 0.17, 0, 0, Math.PI * 2);
  c.fillStyle = '#140b38';
  c.fill();
  c.beginPath();
  c.ellipse(0.12, -0.05, 0.15, 0.05, 0, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255,255,255,.7)';
  c.fill();
  outline();
  c.lineJoin = 'round';
  c.lineWidth = BIKE.line;
  c.strokeStyle = color;
  c.stroke();
}

/**
 * A line of light through `pts` (x, y pairs of cells), then `more` of them, and on to (hx, hy): a
 * wide soft stroke under a bright one, which reads as a glow without the cost of a blur.
 */
export function drawLine(c: CanvasRenderingContext2D, pts: readonly number[], hx: number, hy: number, color: string, k: number, alpha: number, more: readonly number[] = []): void {
  c.beginPath();
  c.moveTo(pts[0] + 0.5, pts[1] + 0.5);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i] + 0.5, pts[i + 1] + 0.5);
  for (let i = 0; i < more.length; i += 2) c.lineTo(more[i] + 0.5, more[i + 1] + 0.5);
  c.lineTo(hx, hy);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (const stroke of lineStrokes(k)) {
    c.strokeStyle = stroke.color ?? color;
    c.globalAlpha = alpha * stroke.alpha;
    c.lineWidth = stroke.w;
    c.stroke();
  }
  c.globalAlpha = 1;
}

export type BikeLook = { boost?: boolean; bust?: boolean; slip?: boolean; mine?: boolean; t?: number };

/** A bike at (x, y) facing `dir`, never smaller than a thumb can follow. */
export function drawBike(c: CanvasRenderingContext2D, x: number, y: number, dir: number, color: string, k: number, look: BikeLook = {}): void {
  const s = bikeSize(k);
  const t = look.t ?? 0;
  c.save();
  c.translate(x, y);
  c.rotate((dir * Math.PI) / 2);
  // (from here on, in the bike's own units)
  c.scale(s, s);
  // headlight
  const { beam, bust, mine, slip } = BIKE;
  const light = c.createLinearGradient(0, 0, beam.x1, 0);
  light.addColorStop(0, `rgba(255,255,255,${beam.alpha})`);
  light.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = light;
  c.beginPath();
  c.moveTo(beam.x0, 0);
  c.lineTo(beam.x1, -beam.half);
  c.lineTo(beam.x1, beam.half);
  c.fill();
  if (look.boost) {
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(-0.7, -0.3);
    c.lineTo(-0.7 - flameLength(t), 0);
    c.lineTo(-0.7, 0.3);
    c.fill();
  }
  if (look.slip) {
    c.strokeStyle = slip.color;
    c.lineWidth = slip.w;
    c.beginPath();
    for (const side of [-slip.side, slip.side]) {
      const o = slipSlide(t);
      c.moveTo(slip.from - o, side);
      c.lineTo(slip.to - o, side);
    }
    c.stroke();
  }
  if (look.bust) c.globalAlpha = bustAlpha(t);
  bikeBody(c, color);
  c.globalAlpha = 1;
  if (look.bust) {
    c.setLineDash([bust.dash, bust.gap]);
    c.lineDashOffset = bustOffset(t) / s;
    c.lineWidth = bust.w;
    c.strokeStyle = '#fff';
    c.beginPath();
    c.arc(0, 0, bust.r, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
  }
  if (look.mine) {
    c.lineWidth = mine.w;
    c.strokeStyle = color;
    c.globalAlpha = mineAlpha(t);
    c.beginPath();
    c.arc(0, 0, mineR(t), 0, Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;
  }
  c.restore();
}
