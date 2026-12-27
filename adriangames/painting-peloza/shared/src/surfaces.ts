/**
 * The two hand plates you paint on: a left hand and a right hand, flat lay on cream
 * cloth, generated pictures (see AGENTS.md for the binary-asset exception). Pure
 * geometry — each nail is a polygon traced over the plate in its own pixel
 * coordinates (864×1536). The client clips paint to these polygons, so a stroke
 * never lands on skin or cloth.
 */

export type Vec = [number, number];

export interface Nail {
  /** Save-safe id, unique within its hand: thumb, index, middle, ring, pinky. */
  id: string;
  /** Friendly name, for the region hint. */
  name: string;
  /** Ellipse outline over the plate image. */
  points: Vec[];
}

export interface Plate {
  id: 'nails-left' | 'nails-right';
  title: string;
  /** Plate image, relative to the page. */
  image: string;
  /** Plate pixel size. */
  w: number;
  h: number;
  nails: Nail[];
}

/** An ellipse as a polygon. */
export function ellipsePoints(cx: number, cy: number, rx: number, ry: number, seg = 16): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return pts;
}

/** Is `(x, y)` inside the polygon? */
export function pointInPolygon(points: Vec[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi === yj) continue;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The nail under the point, or null when the point is off every nail. */
export function nailAt(plate: Plate, x: number, y: number): Nail | null {
  for (const nail of plate.nails) {
    if (pointInPolygon(nail.points, x, y)) return nail;
  }
  return null;
}

// Nail ellipses traced over plate-left_1673772294.png (864×1536), centred on the
// nail highlights, shrunk a touch inside the visible nail beds. The right plate
// is the same picture mirrored, so its nails are the same ellipses with x flipped.
const LEFT_NAILS: Nail[] = [
  { id: 'thumb', name: 'Thumb', points: ellipsePoints(258, 500, 30, 52) },
  { id: 'index', name: 'Index', points: ellipsePoints(376, 518, 38, 56) },
  { id: 'middle', name: 'Middle', points: ellipsePoints(438, 638, 38, 60) },
  { id: 'ring', name: 'Ring', points: ellipsePoints(518, 708, 33, 54) },
  { id: 'pinky', name: 'Pinky', points: ellipsePoints(588, 742, 30, 46) },
];

export const PLATES: Plate[] = [
  { id: 'nails-left', title: 'Left Hand', image: './plates/left.png', w: 864, h: 1536, nails: LEFT_NAILS },
  {
    id: 'nails-right',
    title: 'Right Hand',
    image: './plates/right.png',
    w: 864,
    h: 1536,
    nails: LEFT_NAILS.map((n) => ({
      ...n,
      points: n.points.map(([x, y]) => [864 - x, y] as Vec),
    })),
  },
];

export const findPlate = (id: string): Plate | null => PLATES.find((p) => p.id === id) ?? null;
