/** Small things a game remembers in the browser. Private mode simply forgets them. */
import { sanitizeName } from '../shared/text.js';

export const getItem = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

export const setItem = (k: string, v: string | null): void => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};

/**
 * The player's own name, one for every game and for the Game Night page: they are all served from
 * one origin, so they share this storage (`main/client/name.js` reads and writes the same key).
 * Only a name somebody chose belongs here, never a stand-in ("Doodler", "TV").
 */
export const PLAYER_NAME_KEY = 'player-name';
/** '' when they have not said. */
export const playerName = (): string => sanitizeName(getItem(PLAYER_NAME_KEY));
/** Keep a name the player chose; one with nothing left after cleaning changes nothing. */
export function setPlayerName(v: string): void {
  const name = sanitizeName(v);
  if (name) setItem(PLAYER_NAME_KEY, name);
}

/** The seat token, the name that seat goes by and the mute switch every party game keeps, under `<prefix>-…` keys. */
export function savedBits(prefix: string) {
  return {
    /** What this game was last told to call the player: their name, or the stand-in they got for having none. */
    seatName: () => getItem(`${prefix}-name`) ?? '',
    setSeatName: (v: string) => setItem(`${prefix}-name`, v),
    token: () => getItem(`${prefix}-token`) ?? undefined,
    setToken: (v: string | null) => setItem(`${prefix}-token`, v),
    muted: () => getItem(`${prefix}-muted`) === '1',
    setMuted: (m: boolean) => setItem(`${prefix}-muted`, m ? '1' : '0'),
  };
}
