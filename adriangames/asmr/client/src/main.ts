import { fitDpr } from '@tggame/base/client/canvas';
import { h } from '@tggame/base/client/dom';
import { gameNightLink } from '@tggame/base/client/gameNight';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import { getItem, setItem } from '@tggame/base/client/storage';
import {
  CHARMS,
  clampCharmCount,
  filterCharms,
  findScene,
  keyAt,
  keyFrequency,
  SCENES,
  shouldSound,
  speedToLevel,
  type SceneId,
} from '../../shared/src/scenes';
import { findLook, LOOKS, stepLook, type Look, type LookId } from '../../shared/src/looks/catalogue';
import {
  crackAndCrunch,
  crinkle,
  droplet,
  fabricRustle,
  isMuted,
  keyNote,
  pop,
  setAudioLook,
  setMuted,
  setRain,
  shellCrunch,
  startRain,
  modulateSlime,
  startSlimeVoice,
  stopSlimeVoice,
  stopRain,
  tick,
  unlockAudio,
} from './audio';
import { KITS } from './looks';
import type { ArtName } from './looks/art';
import type { Surface } from './render';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('stage');
const chipsEl = $('chips');
const hintEl = $('hint');
const muteBtn = $<HTMLButtonElement>('mute');
const actionsEl = $('slime-actions');
const doneBtn = $<HTMLButtonElement>('done');
const unwrapBtn = $<HTMLButtonElement>('unwrap');
const lockBtn = $<HTMLButtonElement>('lock');
const charmsBtn = $<HTMLButtonElement>('charms-btn');
const charmPanel = $('charm-panel');
const charmGrid = $('charm-grid');
const charmClose = $<HTMLButtonElement>('charm-close');
const charmCountInput = $<HTMLInputElement>('charm-count');
const charmCountVal = $<HTMLOutputElement>('charm-count-val');
const charmSpinBtn = $<HTMLButtonElement>('charm-spin');
const charmSearchInput = $<HTMLInputElement>('charm-search');
const charmEmpty = $('charm-empty');
const charmSelectAll = $<HTMLButtonElement>('charm-select-all');
const charmRemoveAll = $<HTMLButtonElement>('charm-remove-all');
const gate = $<HTMLButtonElement>('gate');
const lookBtn = $<HTMLButtonElement>('look-btn');
const lookNow = $('look-now');
const lookPanel = $('look-panel');

// v2: bumped when Slime became the default, so an existing iPad lands on Slime
// once instead of on whatever surface it last left; afterwards the choice sticks.
const SCENE_KEY = 'ss-scene-v2';
const LOCK_KEY = 'ss-slime-lock';
const CHARMS_KEY = 'ss-charms';
const CHARM_COUNT_KEY = 'ss-charm-count';
const CHARM_SPIN_KEY = 'ss-charm-spin';
const LOOK_KEY = 'ss-look';
// `?look=deep` in the address opens on that look, so one can be sent to somebody.
let look: Look = findLook(new URLSearchParams(location.search).get('look') ?? getItem(LOOK_KEY));
let surface: Surface = KITS[look.id].make(canvas);
let scene: SceneId = 'slime';
let slimeLocked = getItem(LOCK_KEY) === '1';
let selectedCharms = new Set<string>();
let charmQuery = '';
let charmCount = clampCharmCount(Number.parseInt(getItem(CHARM_COUNT_KEY) ?? '', 10));
// Spinning is on unless the player has turned it off: absence of a key means on.
let charmSpinning = getItem(CHARM_SPIN_KEY) !== '0';
let lastSound = -1;
let activePointer: number | null = null;
let lastX = 0;
let lastY = 0;
let lastT = 0;

function savedScene(): SceneId {
  return findScene(getItem(SCENE_KEY)).id;
}

function selectScene(id: SceneId): void {
  scene = id;
  surface.setScene(id);
  const def = findScene(id);
  const own = look.scenes[id];
  const hint = own ? own.hint : `${def.hint} ${def.touch}`;
  hintEl.textContent = hint;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${own?.name ?? def.name} surface — ${hint}`);
  document.documentElement.dataset.scene = id;
  for (const chip of [...chipsEl.children] as HTMLButtonElement[]) {
    chip.setAttribute('aria-pressed', String(chip.dataset.scene === id));
  }
  setItem(SCENE_KEY, id);
  actionsEl.hidden = id !== 'slime';
  actionsEl.inert = id !== 'slime'; // the Pocket look keeps its buttons on show, but dead
  setCharmPanelOpen(false); // charms belong to Slime alone
  stopRain();
  stopSlimeVoice();
  if (id === 'rain') {
    startRain();
    setRain(0.22);
  }
}

for (const def of SCENES) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'chip';
  chip.dataset.scene = def.id;
  chip.append(h('span', { class: 'ico', 'aria-hidden': 'true' }), h('span', { class: 'lbl' }, def.name));
  chip.setAttribute('aria-pressed', 'false');
  chip.addEventListener('click', () => {
    unlockAudio();
    selectScene(def.id);
  });
  chipsEl.append(chip);
}

/** Put the look's own picture on a button. The Original has none: it says it in words and emoji. */
function paintArt(btn: HTMLElement, name: ArtName): void {
  const art = KITS[look.id].art?.(name) ?? null;
  btn.querySelector('.ico')?.replaceChildren(...(art ? [art] : []));
}

function setMuteIcon(): void {
  muteBtn.querySelector('.long')!.textContent = isMuted() ? '🔇' : '🔊';
  paintArt(muteBtn, isMuted() ? 'mute' : 'sound');
  muteBtn.setAttribute('aria-pressed', String(isMuted()));
}
muteBtn.addEventListener('click', () => {
  unlockAudio();
  setMuted(!isMuted());
  setMuteIcon();
});

// The way back to the Game Night shelf, in the header.
const shelf = gameNightLink();
if (shelf) {
  shelf.el.classList.add('in-header');
  $('top').prepend(shelf.el);
}

/** Canvas-local coordinates: the stage sits below the header, so clientX/Y are not canvas pixels. */
function localPoint(e: PointerEvent): { x: number; y: number; frac: number } {
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  return { x, y: e.clientY - rect.top, frac: rect.width ? x / rect.width : 0 };
}

function speedOf(x: number, y: number, t: number): number {
  const dt = Math.max(1, t - lastT);
  const dist = Math.hypot(x - lastX, y - lastY);
  lastX = x;
  lastY = y;
  lastT = t;
  return (dist * 1000) / dt;
}

let lastKey = -1;
function playKey(index: number): void {
  lastKey = index;
  surface.pressKey(index);
  keyNote(keyFrequency(index));
}

function onDown(e: PointerEvent): void {
  unlockAudio();
  if (activePointer !== null) return;
  activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  document.documentElement.classList.add('touching'); // the Deep look clears its controls away
  setLookPanelOpen(false);
  const { x, y, frac } = localPoint(e);
  lastX = x;
  lastY = y;
  lastT = performance.now();
  if (scene === 'keys') {
    playKey(keyAt(frac));
    surface.touch(x, y, true);
    return;
  }
  // A tap alone must sound: on an iPad a light tap fires no move events at all.
  const popped = surface.touch(x, y, true);
  if (scene === 'rain') {
    startRain(); // from inside the gesture, so the bed actually starts on WebKit
    droplet(frac, 0.5);
    setRain(0.75);
  } else if (scene === 'bubbles') {
    if (popped) pop(frac);
    else tick(0.4); // a soft tap on the sheet, so a miss still answers
  } else if (scene === 'paper') {
    crinkle(0.5);
  } else if (scene === 'sand') {
    tick(0.6);
  } else if (scene === 'slime') {
    // The surface has worked out which layer the finger landed on.
    if (surface.slimeAction === 'bow') fabricRustle(0.4);
    else if (surface.slimeAction === 'shell') crackAndCrunch();
    else if (surface.slimeAction === 'slime') startSlimeVoice();
    else stopSlimeVoice();
  }
}

doneBtn.addEventListener('click', () => {
  unlockAudio();
  stopSlimeVoice();
  surface.rewrap(); // a fresh bow and shell, ready to unwrap again
  fabricRustle(0.4);
});

unwrapBtn.addEventListener('click', () => {
  unlockAudio();
  stopSlimeVoice();
  if (surface.unwrapAll()) {
    // Both layers go at once: a crinkle and a crack together, then free slime.
    fabricRustle(0.6);
    crackAndCrunch();
  }
});

/** Show the lock's state on the button and on the surface, and remember it. */
function syncLock(): void {
  surface.setSlimeLocked(slimeLocked);
  lockBtn.setAttribute('aria-pressed', String(slimeLocked));
  lockBtn.querySelector('.long')!.textContent = slimeLocked ? '🔒 Colour locked' : '🔓 Lock colour';
  lockBtn.querySelector('.short')!.textContent = slimeLocked ? 'Locked' : 'Lock colour';
  paintArt(lockBtn, slimeLocked ? 'lock' : 'unlock');
  setItem(LOCK_KEY, slimeLocked ? '1' : '0');
}

lockBtn.addEventListener('click', () => {
  unlockAudio();
  slimeLocked = !slimeLocked;
  syncLock();
  tick(0.6);
});

// ---- charms ---------------------------------------------------------------------

function setCharmPanelOpen(open: boolean): void {
  charmPanel.hidden = !open;
  charmsBtn.setAttribute('aria-expanded', String(open));
}

/** Push the picks and the count to the surface, the panel, and storage. Silent by design. */
function syncCharms(): void {
  surface.setCharms([...selectedCharms]);
  surface.setCharmCount(charmCount);
  charmCountInput.value = String(charmCount);
  charmCountVal.textContent = String(charmCount);
  for (const btn of [...charmGrid.children] as HTMLButtonElement[]) {
    btn.setAttribute('aria-pressed', String(selectedCharms.has(btn.dataset.charm ?? '')));
  }
  setItem(CHARMS_KEY, [...selectedCharms].join(','));
  setItem(CHARM_COUNT_KEY, String(charmCount));
}

/** Rebuild the grid from the current search, showing picked state on each toggle. */
function buildCharmGrid(): void {
  charmGrid.replaceChildren();
  const shown = filterCharms(charmQuery);
  charmEmpty.hidden = shown.length > 0;
  for (const charm of shown) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'charm-toggle';
    btn.dataset.charm = charm.id;
    btn.setAttribute('aria-pressed', String(selectedCharms.has(charm.id)));
    btn.setAttribute('aria-label', charm.name);
    btn.append(charm.emoji, h('small', {}, charm.name));
    btn.addEventListener('click', () => {
      unlockAudio();
      if (selectedCharms.has(charm.id)) selectedCharms.delete(charm.id);
      else selectedCharms.add(charm.id);
      syncCharms(); // live: charms appear in the slime as you pick
    });
    charmGrid.append(btn);
  }
}

buildCharmGrid();

charmSearchInput.addEventListener('input', () => {
  charmQuery = charmSearchInput.value;
  buildCharmGrid();
});

// Bulk picks act on what the search currently shows — the whole catalogue
// when the search is empty. The 1–100 count stays a separate knob.
charmSelectAll.addEventListener('click', () => {
  unlockAudio();
  for (const charm of filterCharms(charmQuery)) selectedCharms.add(charm.id);
  buildCharmGrid();
  syncCharms();
});
charmRemoveAll.addEventListener('click', () => {
  unlockAudio();
  for (const charm of filterCharms(charmQuery)) selectedCharms.delete(charm.id);
  buildCharmGrid();
  syncCharms();
});

charmsBtn.addEventListener('click', () => {
  unlockAudio();
  setCharmPanelOpen(charmPanel.hidden);
});
charmClose.addEventListener('click', () => setCharmPanelOpen(false));

// The bar at the bottom of the panel: drag from 1 to 100, live as it moves.
charmCountInput.addEventListener('input', () => {
  charmCount = clampCharmCount(Number(charmCountInput.value));
  syncCharms();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setCharmPanelOpen(false);
    setLookPanelOpen(false);
  }
});

/** Show the spin option's state on the button and the surface, and remember it. */
function syncCharmSpin(): void {
  surface.setCharmSpinning(charmSpinning);
  charmSpinBtn.setAttribute('aria-pressed', String(charmSpinning));
  setItem(CHARM_SPIN_KEY, charmSpinning ? '1' : '0');
}

charmSpinBtn.addEventListener('click', () => {
  unlockAudio();
  charmSpinning = !charmSpinning;
  syncCharmSpin();
});

function onMove(e: PointerEvent): void {
  if (e.pointerId !== activePointer) return;
  const now = performance.now();
  const { x, y, frac } = localPoint(e);
  const speed = speedOf(x, y, now);
  const level = speedToLevel(speed);
  const popped = surface.touch(x, y);
  if (scene === 'keys') {
    const index = keyAt(frac);
    if (surface.strums && index !== lastKey && shouldSound(lastSound, now, 45)) {
      lastSound = now;
      playKey(index);
    }
  } else if (scene === 'bubbles') {
    // A bubble swept over pops as well, and what pops is heard.
    if (popped && shouldSound(lastSound, now, 45)) {
      lastSound = now;
      pop(frac);
    }
  } else if (scene === 'rain') {
    if (shouldSound(lastSound, now, 45)) {
      lastSound = now;
      droplet(frac, level);
    }
    setRain(0.45 + 0.4 * level);
  } else if (scene === 'paper') {
    if (shouldSound(lastSound, now, 40)) {
      lastSound = now;
      crinkle(level);
    }
  } else if (scene === 'sand') {
    if (shouldSound(lastSound, now, 35)) {
      lastSound = now;
      tick(level);
    }
  } else if (scene === 'slime') {
    if (surface.slimeAction === 'bow') {
      if (shouldSound(lastSound, now, 50)) {
        lastSound = now;
        fabricRustle(level);
      }
    } else if (surface.slimeAction === 'shell') {
      stopSlimeVoice();
      if (shouldSound(lastSound, now, 45)) {
        lastSound = now;
        shellCrunch(level);
      }
    } else if (surface.slimeAction === 'slime') {
      // The voice follows the hand directly — every move, no throttle: speed and
      // position are the modulation, and a still finger just holds a low, quiet tone.
      startSlimeVoice();
      modulateSlime(frac, speed, level);
    } else {
      stopSlimeVoice();
    }
  }
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  surface.release();
  document.documentElement.classList.remove('touching');
  if (scene === 'rain') setRain(0.22);
  if (scene === 'slime') stopSlimeVoice();
}

canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('pointerdown', unlockAudio, { capture: true });
// A finger landing is not a gesture that may start sound; a finger lifting is.
document.addEventListener('pointerup', unlockAudio, { capture: true });
document.addEventListener('keydown', (e) => {
  if (!gate.hidden && !gate.classList.contains('gone')) return; // the way in is still up: Enter or Space presses it, nothing else plays
  unlockAudio();
  if (e.target instanceof HTMLInputElement) return; // typing in the charm search is not playing
  if (e.key === '[' || e.key === ']') {
    wearLook(stepLook(look.id, e.key === ']' ? 1 : -1).id);
    return;
  }
  if (scene === 'keys') {
    // In the Keys scene digits strike keys; they must not switch scenes first.
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='];
    const k = keys.indexOf(e.key);
    if (k >= 0 && !e.repeat) { // a held key is one press, not a note per keyboard repeat
      surface.pressKey(k);
      keyNote(keyFrequency(k));
    }
    return;
  }
  const idx = ['1', '2', '3', '4', '5', '6'].indexOf(e.key);
  if (idx >= 0 && SCENES[idx]) selectScene(SCENES[idx].id);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    stopRain();
    stopSlimeVoice();
  }
  else {
    // Coming back from the background, an iPad may have left audio 'interrupted'.
    unlockAudio();
    if (scene === 'rain') {
      startRain();
      setRain(0.22);
    }
  }
});
window.addEventListener('pageshow', () => unlockAudio());

window.addEventListener('resize', () => {
  surface.resize();
  paintBackdrop();
});
blockTouchZoom();

function frame(now: number): void {
  try {
    surface.frame(now);
  } finally {
    // A bad frame must never end the loop: re-schedule first, whatever happened above.
    requestAnimationFrame(frame);
  }
}

// ---- the looks --------------------------------------------------------------------

function setLookPanelOpen(open: boolean): void {
  lookPanel.hidden = !open;
  lookBtn.setAttribute('aria-expanded', String(open));
}

const backdrop = $<HTMLCanvasElement>('backdrop');
/** Paint the page itself, for a look whose page is a picture. Once per size, never per frame. */
function paintBackdrop(): void {
  const paint = KITS[look.id].backdrop;
  backdrop.hidden = !paint;
  if (!paint) {
    backdrop.width = backdrop.height = 1; // a hidden picture the size of the page is only memory
    return;
  }
  const dpr = fitDpr(innerWidth, innerHeight, 2);
  backdrop.width = Math.round(innerWidth * dpr);
  backdrop.height = Math.round(innerHeight * dpr);
  const g = backdrop.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(g, innerWidth, innerHeight);
}

/** Dress the page for the look that is on: names, pictures, and which one the chooser marks. */
function dressPage(): void {
  document.documentElement.dataset.look = look.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', look.themeColor);
  lookNow.textContent = look.name;
  for (const chip of [...chipsEl.children] as HTMLButtonElement[]) {
    const id = chip.dataset.scene as SceneId;
    chip.querySelector('.lbl')!.textContent = look.scenes[id]?.name ?? findScene(id).name;
    paintArt(chip, id);
  }
  paintArt(unwrapBtn, 'unwrap');
  paintArt(doneBtn, 'wrap');
  paintArt(charmsBtn, 'charms');
  paintArt(charmClose, 'close');
  paintArt(lookBtn, 'look');
  setMuteIcon();
  for (const btn of lookPanel.querySelectorAll<HTMLButtonElement>('[data-look-id]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lookId === look.id));
  }
  paintBackdrop();
  setAudioLook(look.id);
}

/** Change the look on the spot. The surface, the wrap, the colour and the charms all stay as they were. */
function wearLook(id: LookId): void {
  if (id === look.id) return;
  const wrap = surface.wrapState();
  surface.dispose();
  look = findLook(id);
  surface = KITS[look.id].make(canvas);
  setItem(LOOK_KEY, look.id);
  activePointer = null;
  document.documentElement.classList.remove('touching');
  dressPage();
  surface.resize();
  selectScene(scene);
  surface.restoreWrap(wrap);
  syncLock();
  syncCharmSpin();
  syncCharms();
}

lookPanel.append(
  h('p', { class: 'look-title' }, 'Which look do you like best?'),
  ...LOOKS.map((l) =>
    h(
      'button',
      { type: 'button', class: 'look-pick', 'data-look-id': l.id, onclick: () => (unlockAudio(), wearLook(l.id)) },
      h('span', { class: `look-swatch look-swatch-${l.id}`, 'aria-hidden': 'true' }),
      h('span', { class: 'look-words' }, h('b', {}, l.name), h('small', {}, l.blurb)),
    ),
  ),
);
lookBtn.addEventListener('click', () => {
  unlockAudio();
  setLookPanelOpen(lookPanel.hidden === true);
});

// ---- the way in
// Browsers let a touch page make sound only once a finger has lifted, so without this the
// first touch on the surface was always silent. One tap here spends that silent touch.
// A mouse press may start sound at once, so a laptop goes straight in.
if (window.matchMedia('(pointer: coarse)').matches) {
  const game = $('game');
  gate.hidden = false;
  game.inert = true;
  gate.addEventListener(
    'click',
    () => {
      unlockAudio(); // its first resume answers with one soft droplet
      game.inert = false;
      if (scene === 'rain') {
        startRain();
        setRain(0.22);
      }
      gate.classList.add('gone');
      window.setTimeout(() => (gate.hidden = true), 700);
    },
    { once: true },
  );
}

// Restore the charm picks (unknown ids from older builds are dropped).
for (const id of (getItem(CHARMS_KEY) ?? '').split(',')) {
  if (CHARMS.some((c) => c.id === id)) selectedCharms.add(id);
}
dressPage();
surface.resize();
selectScene(savedScene());
syncLock(); // restore a locked colour from the last visit
syncCharmSpin(); // restore the spinning option (on by default)
syncCharms(); // refresh the panel's pressed states and count readout
requestAnimationFrame(frame);
