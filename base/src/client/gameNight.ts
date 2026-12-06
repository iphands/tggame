/** The way back to the Game Night shelf: the landing page that lists every game. */
import { h } from './dom.js';

type LocationLike = Pick<Location, 'protocol' | 'host' | 'pathname'>;

/**
 * Where the Game Night shelf lives, or null when this page is not served under it. The shelf
 * proxies every game at `/play/<game>/` on its own port, so the shelf is always the root of the
 * origin a game is served from; a game opened on its own port (or the Vite dev port) has no
 * shelf to go back to.
 */
export function gameNightUrl(loc: LocationLike): string | null {
  return /^\/play\/[^/]+\//.test(loc.pathname) ? `${loc.protocol}//${loc.host}/` : null;
}

/**
 * The chip itself: "← Game Night", for the corner of the join and lobby screens. Null when there
 * is no shelf to go back to. Which screens show it, and what a click means to the game (leaving a
 * seat, forgetting it), is theirs: the chip only carries the address.
 */
export function gameNightLink(): { el: HTMLAnchorElement } | null {
  const url = gameNightUrl(location);
  if (!url) return null;
  return { el: h('a', { class: 'game-night-back', href: url, 'aria-label': 'Back to Game Night' }, '← Game Night') };
}