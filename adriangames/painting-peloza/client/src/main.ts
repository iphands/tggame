import { gameNightLink } from '@tggame/base/client/gameNight';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import { findPlate } from '../../shared/src/surfaces';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { createPaintScreen } from './screens/paintScreen';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const screenEl = $('screen');
const muteBtn = $<HTMLButtonElement>('mute');

// The way back to the Game Night shelf, in the header now that painting opens straight away.
const shelf = gameNightLink();
if (shelf) {
  shelf.el.classList.add('in-header');
  $('top').prepend(shelf.el);
}

// There is only one thing to paint, so go straight to the nails. A hash can still pick a hand.
const initial = findPlate(location.hash.slice(1))?.id ?? 'nails-left';
screenEl.replaceChildren(createPaintScreen(initial).el);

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
