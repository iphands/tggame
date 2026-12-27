/** Nail geometry shared by the visible nail beds and their paint masks. Pure data only. */

export type ShapeId = 'almond' | 'square' | 'oval' | 'stiletto';
export type LengthId = 'short' | 'medium' | 'long';

export const SHAPES: { id: ShapeId; name: string }[] = [
  { id: 'almond', name: 'Almond' },
  { id: 'square', name: 'Square' },
  { id: 'oval', name: 'Oval' },
  { id: 'stiletto', name: 'Stiletto' },
];

export const LENGTHS: { id: LengthId; name: string; scale: number }[] = [
  { id: 'short', name: 'Short', scale: 0.72 },
  { id: 'medium', name: 'Medium', scale: 1 },
  { id: 'long', name: 'Long', scale: 1.35 },
];

export const DEFAULT_SHAPE: ShapeId = 'almond';
export const DEFAULT_LENGTH: LengthId = 'medium';

export interface NailGeometry {
  /** The cuticle in plate pixels. Length changes keep this point fixed. */
  cuticle: [number, number];
  /** Direction from cuticle to tip, in degrees in plate coordinates. */
  angle: number;
  /** Medium-length nail width and length in plate pixels. */
  width: number;
  length: number;
  /** Local colours used by the client renderer to draw the new nail. */
  nail: string;
  nailShade: string;
  /** The right plate is a horizontal mirror; reverse local x as well as the plate position. */
  flipX: boolean;
}

export type NailPathCommand =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'line'; x: number; y: number }
  | { kind: 'curve'; c1x: number; c1y: number; c2x: number; c2y: number; x: number; y: number }
  | { kind: 'close' };

export const lengthScale = (length: LengthId): number =>
  LENGTHS.find((l) => l.id === length)?.scale ?? 1;

/**
 * Local nail coordinates: x across the nail, y from the cuticle (0) to the tip.
 * The path is deliberately expressed as data so the server never needs DOM types.
 */
export function nailPath(geometry: NailGeometry, shape: ShapeId, length: LengthId): NailPathCommand[] {
  const w = geometry.width;
  const h = geometry.length * lengthScale(length);
  const left = -w / 2, right = w / 2;
  const move = (x: number, y: number): NailPathCommand => ({ kind: 'move', x, y });
  const line = (x: number, y: number): NailPathCommand => ({ kind: 'line', x, y });
  const curve = (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): NailPathCommand =>
    ({ kind: 'curve', c1x, c1y, c2x, c2y, x, y });
  const close = (): NailPathCommand => ({ kind: 'close' });

  // A rounded cuticle is a cubic arch, not a point at (0, 0). Its highest
  // point is y=0 and its sides meet the nail walls vertically, so there is no
  // cusp where the arch joins either side. Only stiletto has a pointed tip.
  const r = Math.min(w * 0.22, h * 0.16);
  const roundedCuticle = (): NailPathCommand[] => [
    move(left, r),
    curve(left, -r / 3, right, -r / 3, right, r),
  ];

  switch (shape) {
    case 'square': {
      const corner = Math.min(w, h) * 0.1;
      return [
        move(left + corner, 0), line(right - corner, 0),
        curve(right, 0, right, 0, right, corner),
        line(right, h - corner), curve(right, h, right, h, right - corner, h),
        line(left + corner, h), curve(left, h, left, h, left, h - corner),
        line(left, corner), curve(left, 0, left, 0, left + corner, 0), close(),
      ];
    }
    case 'oval': {
      return [
        ...roundedCuticle(),
        curve(right, h * 0.16, right, h * 0.32, right, h * 0.48),
        curve(right, h * 0.8, w * 0.34, h, 0, h),
        curve(-w * 0.34, h, left, h * 0.8, left, h * 0.48),
        curve(left, h * 0.32, left, h * 0.16, left, r), close(),
      ];
    }
    case 'stiletto': {
      return [
        ...roundedCuticle(),
        curve(right, h * 0.12, right, h * 0.22, right, h * 0.3),
        curve(w * 0.46, h * 0.52, w * 0.14, h * 0.82, 0, h),
        curve(-w * 0.14, h * 0.82, -w * 0.46, h * 0.52, left, h * 0.3),
        curve(left, h * 0.22, left, h * 0.12, left, r), close(),
      ];
    }
    case 'almond':
    default: {
      return [
        ...roundedCuticle(),
        curve(right, h * 0.12, right, h * 0.32, right, h * 0.42),
        curve(right, h * 0.74, w * 0.18, h, 0, h),
        curve(-w * 0.18, h, left, h * 0.74, left, h * 0.42),
        curve(left, h * 0.32, left, h * 0.12, left, r), close(),
      ];
    }
  }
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

/** Conservative bounding box of a nail path's control points, in plate coordinates. */
export function nailBounds(geometry: NailGeometry, shape: ShapeId, length: LengthId): [number, number, number, number] {
  const points: [number, number][] = [];
  for (const command of nailPath(geometry, shape, length)) {
    if (command.kind === 'move' || command.kind === 'line') points.push([command.x, command.y]);
    if (command.kind === 'curve') points.push([command.c1x, command.c1y], [command.c2x, command.c2y], [command.x, command.y]);
  }
  const transformed = points.map(([x, y]) => nailPoint(geometry, x, y));
  const xs = transformed.map((p) => p[0]), ys = transformed.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
