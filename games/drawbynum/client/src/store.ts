/** What the browser remembers: progress on each picture, pictures made from photos, the streak. */
import { getItem, savedBits, setItem } from '@tggame/base/client/storage';
import { CATALOGUE } from '../../shared/src/catalogue';
import { dayNumber, decodeStreak, type Streak } from '../../shared/src/daily';
import { decodeProgress, encodeProgress, isDone, type Progress } from '../../shared/src/progress';
import { decodePuzzle, encodePuzzle, type Puzzle } from '../../shared/src/puzzle';

/** Small persisted bits (only the mute switch is used here). */
export const saved = savedBits('dn');

/** The most pictures from photos that are kept; the browser's storage is small. */
export const MAX_CUSTOM = 20;

// ---- progress

export const loadProgress = (p: Puzzle): Progress => decodeProgress(p, getItem(`dn-p-${p.id}`));

/** False when the browser would not keep it (storage full, or private browsing). */
export function saveProgress(p: Puzzle, pr: Progress): boolean {
  const text = pr.filled ? encodeProgress(pr) : null;
  setItem(`dn-p-${p.id}`, text);
  return getItem(`dn-p-${p.id}`) === text;
}

/** The colour that was in hand when the picture was last open. */
export const lastColour = (p: Puzzle): number => Number(getItem(`dn-k-${p.id}`)) || 1;
export const setLastColour = (p: Puzzle, n: number): void => setItem(`dn-k-${p.id}`, String(n));

export type Stage = 'new' | 'going' | 'done';
export const stageOf = (pr: Progress): Stage => (pr.filled === 0 ? 'new' : isDone(pr) ? 'done' : 'going');

// ---- pictures made from photos

const customIds = (): string[] => {
  try {
    const ids = JSON.parse(getItem('dn-custom') ?? '[]') as unknown;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

/** Newest first. One that no longer reads back whole is left out. */
export function customPuzzles(): Puzzle[] {
  const out: Puzzle[] = [];
  for (const id of customIds()) {
    const p = decodePuzzle(getItem(`dn-c-${id}`) ?? '');
    if (p) out.push(p);
  }
  return out;
}

/** False when the browser would not keep it (storage full, or private browsing). */
export function addCustom(p: Puzzle): boolean {
  const text = encodePuzzle(p);
  setItem(`dn-c-${p.id}`, text);
  if (getItem(`dn-c-${p.id}`) !== text) {
    setItem(`dn-c-${p.id}`, null);
    return false;
  }
  setItem('dn-custom', JSON.stringify([p.id, ...customIds()]));
  return true;
}

export function removeCustom(id: string): void {
  setItem('dn-custom', JSON.stringify(customIds().filter((x) => x !== id)));
  for (const k of ['c', 'p', 'k']) setItem(`dn-${k}-${id}`, null);
}

export const findPuzzle = (id: string): Puzzle | null => CATALOGUE.find((p) => p.id === id) ?? customPuzzles().find((p) => p.id === id) ?? null;

// ---- days

/** Today, by the player's own calendar. */
export function today(): number {
  const d = new Date();
  return dayNumber(d.getFullYear(), d.getMonth(), d.getDate());
}

export const loadStreak = (): Streak => decodeStreak(getItem('dn-streak'));
export const saveStreak = (s: Streak): void => setItem('dn-streak', JSON.stringify(s));
