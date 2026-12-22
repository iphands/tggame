/**
 * The fill bucket. A fill is a one-point stroke; what it covers depends on
 * everything drawn before it. To make that the same on a phone and on a 4K
 * monitor, the flood always runs on a "canon" copy of the page at one pixel
 * per page unit, and the result is stamped onto the real canvas at its scale.
 *
 * A shape that is not quite closed still holds its colour (see gap.ts). How wide a gap to close
 * is settled once, on the drawer's screen, and travels as the fill's width: two screens that
 * each decided for themselves could disagree about a borderline gap, and one of them would
 * flood the page.
 */
import { INK, NIBS, PAGE_H, PAGE_W, type Stroke } from './kit.js';
import { areaAt, gapAt } from './gap.js';

const W = PAGE_W;
const H = PAGE_H;
/** How far a pixel may be from the tapped one (per channel, 0..255) and still flood. */
const TOLERANCE = 96;

export type Canon = CanvasRenderingContext2D;

/** What a flood produced: the filled area in the fill colour, at canon size. */
export type Patch = {
  image: HTMLCanvasElement;
  /** The tapped spot was bare paper, so the colour belongs underneath the ink around it. */
  under: boolean;
};

export const isFill = (s: Stroke): boolean => s.f === 1;

export function newCanon(): Canon {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

/** The width of a fill that closes no gaps (every fill made before there were any others has it). */
export const EXACT = NIBS[0];

type Spot = { x: number; y: number; r: number; g: number; b: number; a: number; under: boolean };

function spotAt(d: Uint8ClampedArray, px: number, py: number): Spot {
  const x = Math.max(0, Math.min(W - 1, Math.round(px)));
  const y = Math.max(0, Math.min(H - 1, Math.round(py)));
  const i = (y * W + x) * 4;
  return { x, y, r: d[i], g: d[i + 1], b: d[i + 2], a: d[i + 3], under: d[i + 3] < TOLERANCE };
}

/** 1 for every pixel of the page a fill from `spot` may cover. */
function openTo(d: Uint8ClampedArray, { r, g, b, a, under }: Spot): Uint8Array {
  const open = new Uint8Array(W * H);
  for (let p = 0, i = 0; p < open.length; p++, i += 4) {
    // bare paper is "anything faint"; an inked spot is "this colour, give or take"
    const like = under
      ? d[i + 3] < TOLERANCE
      : Math.abs(d[i + 3] - a) <= TOLERANCE / 2 && Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) <= TOLERANCE;
    if (like) open[p] = 1;
  }
  return open;
}

/** The width to give a new fill at `x, y`: the gap it has to close so as not to leak, or `EXACT`. */
export function fillWidth(canon: Canon, x: number, y: number): number {
  const d = canon.getImageData(0, 0, W, H).data;
  const spot = spotAt(d, x, y);
  return gapAt(openTo(d, spot), W, H, spot.x, spot.y, spot.under) || EXACT;
}

/**
 * Flood `canon` from the stroke's point with its colour. Changes `canon` and
 * returns the patch to stamp on the visible canvas, or null when there is
 * nothing to do (the spot already has that colour).
 */
export function flood(canon: Canon, s: Stroke): Patch | null {
  const img = canon.getImageData(0, 0, W, H);
  const d = img.data;
  const hex = INK[s.c] ?? INK[0];
  const fr = parseInt(hex.slice(1, 3), 16);
  const fg = parseInt(hex.slice(3, 5), 16);
  const fb = parseInt(hex.slice(5, 7), 16);
  const spot = spotAt(d, s.p[0], s.p[1]);
  const { under } = spot;
  if (!under && spot.a === 255 && spot.r === fr && spot.g === fg && spot.b === fb) return null;

  // 1 = flooded, 2.. = the rim added afterwards
  const mask = areaAt(openTo(d, spot), W, H, spot.x, spot.y, s.w > EXACT ? s.w : 0);

  // Grow the area a little so no pale seam is left along the soft edge of the lines around it.
  const rim = under ? 2 : 1;
  for (let pass = 1; pass <= rim; pass++) {
    for (let p = 0; p < mask.length; p++) {
      if (mask[p]) continue;
      const x = p % W;
      const near = (q: number) => mask[q] > 0 && mask[q] <= pass;
      if ((x > 0 && near(p - 1)) || (x < W - 1 && near(p + 1)) || (p >= W && near(p - W)) || (p < W * (H - 1) && near(p + W))) mask[p] = pass + 1;
    }
  }

  const image = document.createElement('canvas');
  image.width = W;
  image.height = H;
  const patchCtx = image.getContext('2d')!;
  const patch = patchCtx.createImageData(W, H);
  const o = patch.data;
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) continue;
    const i = p * 4;
    o[i] = fr;
    o[i + 1] = fg;
    o[i + 2] = fb;
    o[i + 3] = 255;
    if (mask[p] > 1 && under) {
      // rim on paper: the colour slides under whatever ink is already there
      const a = d[i + 3] / 255;
      d[i] = d[i] * a + fr * (1 - a);
      d[i + 1] = d[i + 1] * a + fg * (1 - a);
      d[i + 2] = d[i + 2] * a + fb * (1 - a);
    } else {
      d[i] = fr;
      d[i + 1] = fg;
      d[i + 2] = fb;
    }
    d[i + 3] = 255;
  }
  canon.putImageData(img, 0, 0);
  patchCtx.putImageData(patch, 0, 0);
  return { image, under };
}

/** Put a flood's patch on a canvas that shows the page at `scale` px per page unit. */
export function stamp(ctx: CanvasRenderingContext2D, patch: Patch, scale: number): void {
  ctx.save();
  ctx.globalCompositeOperation = patch.under ? 'destination-over' : 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(patch.image, 0, 0, W * scale, H * scale);
  ctx.restore();
}
