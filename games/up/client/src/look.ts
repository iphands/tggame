/** What our cat looks like, remembered on this device. */
import { getItem, setItem } from '@tggame/base/client/storage';
import { LOOKS } from '../../shared/src/constants';

const KEY = 'up-look';
/** null: never chosen, so it keeps the one the server gave it. */
export function savedLook(): number | null {
  const v = getItem(KEY);
  const n = Number(v);
  return v !== null && Number.isInteger(n) && n >= 0 && n < LOOKS ? n : null;
}
export const saveLook = (n: number): void => setItem(KEY, String(n));
