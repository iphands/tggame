/** What the browser remembers: each surface's painting, and the mute switch. */
import { getItem, savedBits, setItem } from '@tggame/base/client/storage';
import { decodeOps, encodeOps, type Op } from '../../shared/src/ops';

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
