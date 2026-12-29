/**
 * What each nail looks like in each style: which pictures show it, its exact outline for the
 * paint clip, and where its tip and smile line are. Every style is painted art with an outline
 * traced from that art, so paint always ends at the line that was drawn. Pure data.
 */
import { DEFAULT_LENGTH, DEFAULT_SHAPE, type LengthId, type ShapeId } from './nails.js';
import { NAIL_STYLES } from './nailStyles.js';
import type { Nail, Plate } from './surfaces.js';
import { TIP_PROFILE } from './tipProfile.js';

export interface NailArt {
  /** Exact SVG path of the painted outline, in plate pixels. */
  contour: string;
  /** Distance from the cuticle to the tip, in the nail's own frame. */
  tip: number;
  /** The smile line y = a + b*x + c*x*x in the nail's own frame. */
  smile: [number, number, number];
}

/** The square of the left plate that the style pictures cover: x, y, side. */
export const STYLE_PATCH = { x: 192, y: 336, side: 480 } as const;

export const isOriginal = (shape: ShapeId, length: LengthId): boolean =>
  shape === DEFAULT_SHAPE && length === DEFAULT_LENGTH;

/** The painted nails and their shine for a style, or null for the original plate. */
export const stylePictures = (shape: ShapeId, length: LengthId): { nails: string; gloss: string } | null =>
  isOriginal(shape, length) ? null : {
    nails: `./plates/nails/${shape}-${length}.webp`,
    gloss: `./plates/nails/${shape}-${length}-gloss.webp`,
  };

/** Flip a path of absolute M, L and C commands left to right across a plate. */
export const mirrorPath = (path: string, plateWidth: number): string =>
  path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) =>
    `${Number((plateWidth - Number(x)).toFixed(1))} ${y}`);

export function nailArt(plate: Plate, nail: Nail, shape: ShapeId, length: LengthId): NailArt {
  const painted = isOriginal(shape, length) ? undefined : NAIL_STYLES[`${shape}-${length}`]?.[nail.id];
  if (painted) {
    // The nail's own frame is mirrored with the hand, so only the outline needs flipping.
    return plate.mirrored ? { ...painted, contour: mirrorPath(painted.contour, plate.w) } : painted;
  }
  const { width: w, length: h } = nail.geometry;
  return {
    contour: nail.contour,
    tip: h,
    smile: [TIP_PROFILE.a * h, (TIP_PROFILE.b * h) / w, (TIP_PROFILE.c * h) / (w * w)],
  };
}

/** Middle of an outline's bounding box: what a close-up looks at. */
export function pathCentre(path: string): [number, number] {
  const n = (path.match(/-?[\d.]+/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}
