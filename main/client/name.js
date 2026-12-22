// @ts-check
// The player's name, one for every game. The games are served from this page's origin
// (`/play/<game>/`), so they read and write the same storage: `playerName` and `setPlayerName` in
// `base/src/client/storage.ts`. This page has no build step and cannot import those, so the key and
// the cleaning are repeated here; `tests/name.test.ts` holds the two together.

export const NAME_KEY = 'player-name';
export const NAME_MAX = 16;

/** Private mode may refuse to store: then the name lasts as long as the page. */
let kept = '';

/** @param {unknown} raw @returns {string} */
export function cleanName(raw) {
  const s = typeof raw === 'string' ? raw : '';
  return s
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

/** '' when they have not said. @returns {string} */
export function loadName() {
  try {
    return cleanName(localStorage.getItem(NAME_KEY)) || kept;
  } catch {
    return kept;
  }
}

/** False when nothing is left of it after cleaning, and the old name stays. @param {string} raw */
export function saveName(raw) {
  const name = cleanName(raw);
  if (!name) return false;
  kept = name;
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* private mode */
  }
  return true;
}
