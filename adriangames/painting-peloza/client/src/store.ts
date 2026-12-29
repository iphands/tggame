/** What the browser remembers: each surface's painting, nail style, and the mute switch. */
import { getItem, savedBits, setItem } from '@tggame/base/client/storage';
import { decodeOps, encodeOps, type Op } from '../../shared/src/ops';
import { LENGTHS, SHAPES, type LengthId, type ShapeId } from '../../shared/src/nails';

/** Small persisted bits (only the mute switch is used here). */
export const saved = savedBits('pz');

const key = (surfaceId: string): string => `pz-${surfaceId}`;

/** The painting last saved for a surface, cleaned on the way back in. */
export const loadOps = (surfaceId: string): Op[] => decodeOps(getItem(key(surfaceId)));

/** False when the browser would not keep it (storage full, or private browsing). */
export function saveOps(surfaceId: string, ops: Op[]): boolean {
  const text = ops.length > 0 ? encodeOps(ops) : null;
  setItem(key(surfaceId), text);
  return getItem(key(surfaceId)) === text;
}

/** The nail shape last chosen for a hand, or null when there is none saved. */
export function loadShape(plateId: string): ShapeId | null {
  const v = getItem(`pz-shape-${plateId}`);
  return SHAPES.some((s) => s.id === v) ? (v as ShapeId) : null;
}

export function saveShape(plateId: string, shape: ShapeId): void {
  setItem(`pz-shape-${plateId}`, shape);
}

/** The nail length last chosen for a hand, or null when there is none saved. */
export function loadLength(plateId: string): LengthId | null {
  const v = getItem(`pz-length-${plateId}`);
  return LENGTHS.some((l) => l.id === v) ? (v as LengthId) : null;
}

export function saveLength(plateId: string, length: LengthId): void {
  setItem(`pz-length-${plateId}`, length);
}

/** French tips are one look for all ten nails, so this is saved once, not per hand. */
export const loadFrench = (): boolean => getItem('pz-french') === '1';

export function saveFrench(on: boolean): void {
  setItem('pz-french', on ? '1' : null);
}
