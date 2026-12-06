import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import { gameNightLink } from '@tggame/base/client/gameNight';
import { debugToggle } from '@tggame/base/client/debugToggle';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import type { Screen } from '@tggame/base/party/shell';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { createScreen } from './screens/create';
import { homeScreen } from './screens/home';
import { playScreen } from './screens/play';
import { findPuzzle } from './store';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const screenEl = $('screen');
const backBtn = $<HTMLButtonElement>('back');
const progressEl = $('progress');
const toolsEl = $('tools');
const muteBtn = $<HTMLButtonElement>('mute');
const TITLE = document.title;
// the way back to the Game Night shelf, on the pictures screen only: the first item in the header
const shelf = gameNightLink();
// the DEBUG switch beside it, when there is a shelf
const debug = debugToggle();
if (shelf) {
  shelf.el.classList.add('in-header');
  $('top').prepend(shelf.el);
  if (debug) {
    debug.el.classList.add('in-header');
    $('top').insertBefore(debug.el, shelf.el.nextSibling);
  }
}

let screen: Screen | null = null;

/**
 * The address says which screen is up (`#p/<picture>`, `#new`, or nothing for the pictures), so
 * the phone's back button goes back to the pictures instead of out of the game.
 */
function route(): void {
  screen?.destroy?.();
  const hash = location.hash.slice(1);
  const puzzle = hash.startsWith('p/') ? findPuzzle(decodeURIComponent(hash.slice(2))) : null;
  if (puzzle) {
    screen = playScreen(puzzle, {
      setProgress(text) {
        progressEl.textContent = text;
        progressEl.hidden = !text;
      },
      setTools: (tools) => toolsEl.replaceChildren(...tools),
    });
  } else if (hash === 'new') screen = createScreen();
  else {
    // an address for a picture that is gone lands on the pictures
    if (hash) history.replaceState(null, '', location.pathname + location.search);
    screen = homeScreen();
  }
  const home = !puzzle && hash !== 'new';
  backBtn.hidden = home;
  if (shelf) shelf.el.hidden = !home;
  if (debug) debug.el.hidden = !home;
  $('logo').hidden = !!puzzle;
  document.title = puzzle ? `${puzzle.title} · ${TITLE}` : TITLE;
  screenEl.replaceChildren(screen.el);
}

window.addEventListener('hashchange', route);
backBtn.addEventListener('click', () => {
  sfx.pop();
  location.hash = '';
});

function setMuteIcon(): void {
  muteBtn.textContent = isMuted() ? '🔇' : '🔊';
  muteBtn.setAttribute('aria-pressed', String(isMuted()));
}
muteBtn.addEventListener('click', () => {
  setMuted(!isMuted());
  setMuteIcon();
  sfx.pop();
});
setMuteIcon();

document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });
blockTouchZoom();
// a picture finished in another tab, or a day gone by, shows when the player comes back
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') screen?.update();
});

route();
