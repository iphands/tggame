/**
 * The two hand plates you paint on: a left hand and a right hand, flat lay on cream
 * cloth, generated pictures (see AGENTS.md for the binary-asset exception). Each plate
 * has a pixel mask — one per hand — that marks the exact drawn nail beds. Hit tests
 * and paint clipping both read the mask, so paint can never leave a nail drawing.
 * Pure data: no DOM, no clock, no chance.
 */

export type Vec = [number, number];

export interface Nail {
  /** Save-safe id, unique within its hand: thumb, index, middle, ring, pinky. */
  id: string;
  /** Friendly name, for the region hint and the zoom focus. */
  name: string;
  /** Centre of the nail in plate pixels, for focusing the close-up. */
  centre: Vec;
  /** Bounding box of the drawn nail: [left, top, right, bottom]. */
  bbox: [number, number, number, number];
}

export interface Plate {
  id: 'nails-left' | 'nails-right';
  title: string;
  /** Plate image, relative to the page. */
  image: string;
  /** Pixel mask of all drawn nails: white nails on transparency. */
  mask: string;
  /** Per-nail mask template; `{nail}` is replaced by the nail id. */
  maskTemplate: string;
  /** Plate pixel size. */
  w: number;
  h: number;
  nails: Nail[];
}

// Nail centres and bounding boxes traced over plate-left_1673772294.png (864×1536).
// The right plate and its masks are the same pictures mirrored, so x is flipped.
const LEFT_NAILS: Nail[] = [
  { id: 'thumb', name: 'Thumb', centre: [263, 500], bbox: [239, 429, 287, 519] },
  { id: 'index', name: 'Index', centre: [368, 518], bbox: [341, 454, 394, 537] },
  { id: 'middle', name: 'Middle', centre: [437, 638], bbox: [410, 571, 464, 664] },
  { id: 'ring', name: 'Ring', centre: [511, 708], bbox: [484, 642, 538, 729] },
  { id: 'pinky', name: 'Pinky', centre: [581, 742], bbox: [557, 683, 605, 755] },
];

export const PLATES: Plate[] = [
  {
    id: 'nails-left',
    title: 'Left Hand',
    image: './plates/left.png',
    mask: './plates/mask-left.png',
    maskTemplate: './plates/mask-left-{nail}.png',
    w: 864,
    h: 1536,
    nails: LEFT_NAILS,
  },
  {
    id: 'nails-right',
    title: 'Right Hand',
    image: './plates/right.png',
    mask: './plates/mask-right.png',
    maskTemplate: './plates/mask-right-{nail}.png',
    w: 864,
    h: 1536,
    nails: LEFT_NAILS.map((n) => ({
      ...n,
      centre: [864 - n.centre[0], n.centre[1]] as Vec,
      bbox: [864 - n.bbox[2], n.bbox[1], 864 - n.bbox[0], n.bbox[3]] as [number, number, number, number],
    })),
  },
];

export const findPlate = (id: string): Plate | null => PLATES.find((p) => p.id === id) ?? null;
