/** The nail styles on offer, and each nail's own frame. Pure data only. */

export type ShapeId = 'almond' | 'square' | 'oval' | 'stiletto';
export type LengthId = 'short' | 'medium' | 'long';

export const SHAPES: { id: ShapeId; name: string }[] = [
  { id: 'almond', name: 'Almond' },
  { id: 'square', name: 'Square' },
  { id: 'oval', name: 'Oval' },
  { id: 'stiletto', name: 'Stiletto' },
];

export const LENGTHS: { id: LengthId; name: string }[] = [
  { id: 'short', name: 'Short' },
  { id: 'medium', name: 'Medium' },
  { id: 'long', name: 'Long' },
];

export const DEFAULT_SHAPE: ShapeId = 'almond';
export const DEFAULT_LENGTH: LengthId = 'medium';

export interface NailGeometry {
  /** The cuticle in plate pixels. Length changes keep this point fixed. */
  cuticle: [number, number];
  /** Direction from cuticle to tip, in degrees in plate coordinates. */
  angle: number;
  /** Width and length of the original (Almond / Medium) nail in plate pixels. */
  width: number;
  length: number;
  /** The right plate is a horizontal mirror; reverse local x as well as the plate position. */
  flipX: boolean;
}

/** Canvas transform for local nail coordinates, including the right-hand mirror. */
export function nailMatrix(geometry: NailGeometry): [number, number, number, number, number, number] {
  const a = (geometry.angle * Math.PI) / 180;
  const alongX = Math.cos(a), alongY = Math.sin(a);
  let acrossX = Math.sin(a), acrossY = -Math.cos(a);
  if (geometry.flipX) {
    acrossX = -acrossX;
    acrossY = -acrossY;
  }
  return [acrossX, acrossY, alongX, alongY, geometry.cuticle[0], geometry.cuticle[1]];
}

/** Transform a local nail point into plate coordinates. */
export function nailPoint(geometry: NailGeometry, x: number, y: number): [number, number] {
  const [a, b, c, d, e, f] = nailMatrix(geometry);
  return [a * x + c * y + e, b * x + d * y + f];
}
