import { gameNightLink } from '@tggame/base/client/gameNight';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import { findScene, keyAt, keyFrequency, SCENES, shouldSound, speedToLevel, type SceneId } from '../../shared/src/scenes';
import {
  crinkle,
  droplet,
  isMuted,
  keyNote,
  pop,
  setMuted,
  setRain,
  startRain,
  squelch,
  stopRain,
  stretch,
  testSound,
  tick,
  unlockAudio,
} from './audio';
import { Surface } from './render';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('stage');
const chipsEl = $('chips');
const hintEl = $('hint');
const muteBtn = $<HTMLButtonElement>('mute');
const surface = new Surface(canvas);

const SCENE_KEY = 'ss-scene';
let scene: SceneId = 'rain';
let lastSound = -1;
let activePointer: number | null = null;
let lastX = 0;
let lastY = 0;
let lastT = 0;

function savedScene(): SceneId {
  try {
    return findScene(localStorage.getItem(SCENE_KEY)).id;
  } catch {
    return 'rain';
  }
}

function selectScene(id: SceneId): void {
  scene = id;
  surface.setScene(id);
  const def = findScene(id);
  hintEl.textContent = `${def.hint} ${def.touch}`;
  for (const chip of [...chipsEl.children] as HTMLButtonElement[]) {
    chip.setAttribute('aria-pressed', String(chip.dataset.scene === id));
  }
  try {
    localStorage.setItem(SCENE_KEY, id);
  } catch {
    /* private mode: the scene lasts for this visit only */
  }
  stopRain();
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
  chip.textContent = def.name;
  chip.setAttribute('aria-pressed', 'false');
  chip.addEventListener('click', () => {
    unlockAudio();
    selectScene(def.id);
  });
  chipsEl.append(chip);
}

function setMuteIcon(): void {
  muteBtn.textContent = isMuted() ? '🔇' : '🔊';
  muteBtn.setAttribute('aria-pressed', String(isMuted()));
}
muteBtn.addEventListener('click', () => {
  unlockAudio();
  setMuted(!isMuted());
  setMuteIcon();
});
setMuteIcon();

// A button whose only job is to prove sound works, and to unmute if it was left muted.
$('soundtest').addEventListener('click', () => {
  testSound();
  setMuteIcon();
});

// The way back to the Game Night shelf, in the header.
const shelf = gameNightLink();
if (shelf) {
  shelf.el.classList.add('in-header');
  $('top').prepend(shelf.el);
}

function speedOf(x: number, y: number, t: number): number {
  const dt = Math.max(1, t - lastT);
  const dist = Math.hypot(x - lastX, y - lastY);
  lastX = x;
  lastY = y;
  lastT = t;
  return (dist * 1000) / dt;
}

function onDown(e: PointerEvent): void {
  unlockAudio();
  if (activePointer !== null) return;
  activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  lastX = e.clientX;
  lastY = e.clientY;
  lastT = performance.now();
  if (scene === 'keys') {
    const index = keyAt(e.clientX / window.innerWidth);
    surface.pressKey(index);
    keyNote(keyFrequency(index));
    return;
  }
  // A tap alone must sound: on an iPad a light tap fires no move events at all.
  const frac = e.clientX / window.innerWidth;
  const popped = surface.touch(e.clientX, e.clientY);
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
    squelch(frac, 0.5);
  }
}

function onMove(e: PointerEvent): void {
  if (e.pointerId !== activePointer) return;
  const now = performance.now();
  const speed = speedOf(e.clientX, e.clientY, now);
  const level = speedToLevel(speed);
  const frac = e.clientX / window.innerWidth;
  surface.touch(e.clientX, e.clientY);
  if (scene === 'rain') {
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
    if (shouldSound(lastSound, now, 55)) {
      lastSound = now;
      stretch(speed);
    }
  }
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  if (scene === 'rain') setRain(0.22);
}

canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', (e) => {
  unlockAudio();
  const idx = ['1', '2', '3', '4', '5', '6'].indexOf(e.key);
  if (idx >= 0 && SCENES[idx]) selectScene(SCENES[idx].id);
  if (scene === 'keys') {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='];
    const k = keys.indexOf(e.key);
    if (k >= 0) {
      surface.pressKey(k);
      keyNote(keyFrequency(k));
    }
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') stopRain();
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

window.addEventListener('resize', () => surface.resize());
blockTouchZoom();

function frame(now: number): void {
  surface.frame(now);
  requestAnimationFrame(frame);
}

selectScene(savedScene());
requestAnimationFrame(frame);
