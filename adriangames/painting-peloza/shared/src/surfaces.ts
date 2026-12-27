/**
 * The two approved hand plates: a left hand and a right hand, flat lay on cream
 * cloth. The hand picture never changes when a nail style changes. Original
 * masks are used for the default almond/medium nails; other styles use the
 * matching vector paths in nails.ts for both the visible bed and its mask.
 * Pure data: no DOM, no clock, no chance.
 */
import type { NailGeometry } from './nails.js';

export type Vec = [number, number];

export interface Nail {
  /** Save-safe id, unique within its hand: thumb, index, middle, ring, pinky. */
  id: string;
  /** Friendly name, for the region hint and the zoom focus. */
  name: string;
  /** Original close-up focus in plate pixels. */
  centre: Vec;
  /** Bounding box of the original drawn nail: [left, top, right, bottom]. */
  bbox: [number, number, number, number];
  /** Stable geometry used by every selectable shape and length. */
  geometry: NailGeometry;
}

export interface Plate {
  id: 'nails-left' | 'nails-right';
  title: string;
  /** Original plate image, relative to the page. */
  image: string;
  /** Original pixel mask of all drawn nails: white nails on transparency. */
  mask: string;
  /** Original per-nail mask template; `{nail}` is replaced by the nail id. */
  maskTemplate: string;
  /** Plate pixel size. */
  w: number;
  h: number;
  nails: Nail[];
}

const geometry = (
  cuticle: [number, number], angle: number, width: number, length: number,
  nail: string, nailShade: string, flipX = false,
): NailGeometry => ({ cuticle, angle, width, length, nail, nailShade, flipX });

// Traced over the approved left-hand plate (864×1536). Cuticles stay fixed;
// the opposite end is the tip. The right plate mirrors both position and axis.
const LEFT_NAILS: Nail[] = [
  {
    id: 'thumb', name: 'Thumb', centre: [263, 500], bbox: [239, 429, 287, 519],
    geometry: geometry([244.69, 521.04], -66.56, 21.44, 100.87, '#f6c7b5', '#efb09f'),
  },
  {
    id: 'index', name: 'Index', centre: [368, 518], bbox: [341, 454, 394, 537],
    geometry: geometry([374.41, 453.9], 99.22, 51.14, 83.85, '#f6c7b5', '#efb09f'),
  },
  {
    id: 'middle', name: 'Middle', centre: [437, 638], bbox: [410, 571, 464, 664],
    geometry: geometry([446.48, 570.9], 101.27, 49.22, 94.33, '#f6c7b5', '#efb09f'),
  },
  {
    id: 'ring', name: 'Ring', centre: [511, 708], bbox: [484, 642, 538, 729],
    geometry: geometry([523.61, 643.67], 106.59, 46.57, 88.8, '#f6c7b5', '#efb09f'),
  },
  {
    id: 'pinky', name: 'Pinky', centre: [581, 742], bbox: [557, 683, 605, 755],
    geometry: geometry([596.53, 684.6], 114.35, 35.51, 75.73, '#f6c7b5', '#efb09f'),
  },
];

function mirrorNail(n: Nail): Nail {
  const g = n.geometry;
  return {
    ...n,
    centre: [864 - n.centre[0], n.centre[1]],
    bbox: [864 - n.bbox[2], n.bbox[1], 864 - n.bbox[0], n.bbox[3]],
    geometry: {
      ...g,
      cuticle: [864 - g.cuticle[0], g.cuticle[1]],
      angle: 180 - g.angle,
      flipX: true,
    },
  };
}

export const PLATES: Plate[] = [
  {
    id: 'nails-left', title: 'Left Hand', image: './plates/left.png',
    mask: './plates/mask-left.png', maskTemplate: './plates/mask-left-{nail}.png',
    w: 864, h: 1536, nails: LEFT_NAILS,
  },
  {
    id: 'nails-right', title: 'Right Hand', image: './plates/right.png',
    mask: './plates/mask-right.png', maskTemplate: './plates/mask-right-{nail}.png',
    w: 864, h: 1536, nails: LEFT_NAILS.map(mirrorNail),
  },
];

export const findPlate = (id: string): Plate | null => PLATES.find((p) => p.id === id) ?? null;
