import { gameNightLink } from '@tggame/base/client/gameNight';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import { findPlate } from '../../shared/src/surfaces';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { homeScreen } from './screens/home';
import { createPaintScreen } from './screens/paintScreen';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const screenEl = $('screen');
const backBtn = $<HTMLButtonElement>('back');
const progressEl = $('progress');
const muteBtn = $<HTMLButtonElement>('mute');

// The way back to the Game Night shelf, on the home screen only.
const shelf = gameNightLink();
if (shelf) {
  shelf.el.classList.add('in-header');
  $('top').prepend(shelf.el);
}

interface Screen { el: HTMLElement; destroy?: () => void }
let screen: Screen | null = null;

/** The address says which screen is up (`#nails`, `#nails-left`, … or nothing for home). */
function route(): void {
  screen?.destroy?.();
  const hash = location.hash.slice(1);
  const plate = findPlate(hash);
  if (hash === 'nails' || plate) {
    screen = createPaintScreen(plate?.id ?? 'nails-left');
    progressEl.textContent = 'Nails';
  } else {
    if (hash) history.replaceState(null, '', location.pathname + location.search);
    screen = homeScreen();
    progressEl.textContent = '';
  }
  const painting = hash === 'nails' || plate !== null;
  backBtn.hidden = !painting;
  if (shelf) shelf.el.hidden = painting;
  $('logo').hidden = painting;
  progressEl.hidden = !painting;
  if (screen) screenEl.replaceChildren(screen.el);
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

route();
