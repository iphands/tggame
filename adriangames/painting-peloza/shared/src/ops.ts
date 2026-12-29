/** What the player painted, as a list of brush strokes. Pure: no DOM, no clock, no chance. */

export type Pt = { x: number; y: number };

export type StrokeTool = 'brush' | 'eraser';

export interface StrokeOp {
  kind: 'stroke';
  tool: StrokeTool;
  colour: string;
  size: number;
  points: Pt[];
}

/** Stencils are patterns clipped to one nail by its pixel mask. */
export type StencilId = 'french' | 'butterfly' | 'dots' | 'stripes' | 'heart' | 'star';

export const STENCILS: { id: StencilId; name: string }[] = [
  { id: 'butterfly', name: 'Butterfly' },
  { id: 'dots', name: 'Dots' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'heart', name: 'Heart' },
  { id: 'star', name: 'Star' },
];

export interface StencilOp {
  kind: 'stencil';
  stencil: StencilId;
  /** The nail this stencil is clipped to. */
  nail: string;
  colour: string;
}

export type Op = StrokeOp | StencilOp;

/** The colours on the palette. The picker can add any other. */
export const PALETTE: string[] = [
  '#ff6fa5', '#ff8fb8', '#ff3b30', '#ff9500', '#ffd23f', '#8fe388',
  '#2ecc71', '#7bd3ff', '#2b59c3', '#b388ff', '#9b59b6', '#ffffff',
  '#f5d0a9', '#c98d5a', '#8a5a3b', '#3a2340',
];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A colour the page can draw: `#rgb`, `#rrggbb` or `#rrggbbaa`. */
export const isColour = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?$/.test(v);

const isPt = (v: unknown): v is Pt => isRecord(v) && isFiniteNum(v.x) && isFiniteNum(v.y) && Math.abs(v.x) <= 4000 && Math.abs(v.y) <= 4000;

/** 'french' is no longer in the menu (it is a global switch now), but saved paintings may have it. */
const STENCIL_IDS: readonly string[] = [...STENCILS.map((s) => s.id), 'french'];

/** A saved stroke or stencil that is safe to replay. Anything odd is refused whole. */
export function isOp(v: unknown): v is Op {
  if (!isRecord(v)) return false;
  if (v.kind === 'stroke') {
    return (
      (v.tool === 'brush' || v.tool === 'eraser') &&
      isColour(v.colour) &&
      isFiniteNum(v.size) && v.size >= 1 && v.size <= 240 &&
      Array.isArray(v.points) && v.points.length >= 1 && v.points.length <= 20000 && v.points.every(isPt)
    );
  }
  if (v.kind === 'stencil') {
    return (
      typeof v.stencil === 'string' && STENCIL_IDS.includes(v.stencil) &&
      typeof v.nail === 'string' && v.nail.length > 0 && v.nail.length <= 20 &&
      isColour(v.colour)
    );
  }
  return false;
}

export const encodeOps = (ops: Op[]): string => JSON.stringify(ops);

/**
 * Saved text back into strokes. Storage can hold rubbish: anything that is not a
 * list of good strokes comes back as what is good in it, or nothing at all.
 */
export function decodeOps(text: string | null): Op[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isOp);
  } catch {
    return [];
  }
}
