/** This game's sound cues and its little tune. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, noise, cues } = audio;

/** A cat, more or less. `p`: how high its voice is. */
function meow(p = 1, vol = 0.13, late = 0): void {
  tone('sawtooth', 420 * p, 760 * p, 0.12, vol * 0.5, late);
  tone('triangle', 440 * p, 800 * p, 0.12, vol, late);
  tone('sawtooth', 760 * p, 380 * p, 0.26, vol * 0.45, late + 0.11);
  tone('triangle', 800 * p, 390 * p, 0.28, vol, late + 0.11);
}

export const sfx = {
  pop: cues.pop,
  jump: (): void => tone('triangle', 300, 560, 0.1, 0.12),
  /** The second one is a chirrup. */
  airJump: (): void => {
    tone('triangle', 480, 820, 0.07, 0.12);
    tone('triangle', 700, 980, 0.07, 0.08, 0.05);
  },
  land: (): void => noise(0.06, 0.1, 500, 200),
  drop: (): void => tone('triangle', 340, 190, 0.08, 0.08),
  boing: (): void => {
    tone('sine', 180, 620, 0.22, 0.26);
    tone('triangle', 90, 310, 0.2, 0.16);
  },
  quack: (): void => {
    for (const d of [0, 0.13]) {
      tone('sawtooth', 330, 210, 0.1, 0.16, d);
      tone('square', 640, 400, 0.09, 0.05, d);
    }
  },
  /** The noise a cat makes at a cucumber. */
  yowl: (): void => {
    tone('sawtooth', 500, 1500, 0.16, 0.13);
    tone('sawtooth', 1500, 620, 0.4, 0.1, 0.15);
    tone('triangle', 520, 1560, 0.16, 0.16);
  },
  splash: (): void => {
    noise(0.35, 0.28, 2400, 500);
    tone('sine', 900, 240, 0.2, 0.08);
  },
  coo: (): void => {
    tone('sine', 420, 500, 0.12, 0.18);
    tone('sine', 500, 380, 0.22, 0.18, 0.12);
  },
  mrrp: (): void => {
    for (let i = 0; i < 4; i++) tone('triangle', 230 + i * 34, 260 + i * 40, 0.05, 0.16, i * 0.045);
  },
  crunch: (): void => noise(0.09, 0.16, 1500, 700),
  crumble: (): void => noise(0.28, 0.2, 900, 160),
  swipe: (): void => noise(0.09, 0.12, 900, 2600),
  /** Boop. */
  boop: (): void => {
    tone('square', 700, 720, 0.05, 0.13);
    tone('sine', 1050, 1400, 0.12, 0.2, 0.04);
  },
  booped: (): void => {
    tone('sine', 1050, 300, 0.2, 0.22);
    meow(1.35, 0.12, 0.1);
  },
  got: (): void => [660, 880, 1175].forEach((f, i) => tone('triangle', f, f, 0.09, 0.16, i * 0.06)),
  tuna: (): void => {
    noise(1, 0.26, 300, 1400);
    tone('sawtooth', 90, 420, 0.9, 0.12);
  },
  zoom: (): void => [440, 554, 659, 880, 1108].forEach((f, i) => tone('square', f, f * 1.03, 0.07, 0.07, i * 0.045)),
  toast: (): void => {
    tone('sine', 1600, 1600, 0.12, 0.14);
    tone('triangle', 240, 420, 0.5, 0.1, 0.1);
  },
  loaf: (): void => tone('sine', 150, 90, 0.25, 0.32),
  yarn: (): void => tone('triangle', 260, 1300, 0.22, 0.14),
  box: (): void => {
    tone('triangle', 520, 520, 0.08, 0.16);
    tone('triangle', 780, 780, 0.14, 0.16, 0.09);
  },
  back: (): void => {
    tone('sine', 700, 120, 0.4, 0.16);
    noise(0.12, 0.16, 400, 200);
    meow(0.8, 0.1, 0.42);
  },
  zone: (): void => [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.16, 0.15, i * 0.09)),
  /** The glass is moved, a little. */
  nudge: (): void => {
    tone('sine', 1900, 1850, 0.14, 0.1);
    tone('sine', 2600, 2550, 0.09, 0.05);
  },
  whistle: (): void => tone('sine', 1800, 260, 2.3, 0.1),
  smash: (): void => {
    noise(0.5, 0.34, 5200, 900);
    for (let i = 0; i < 5; i++) tone('sine', 2100 + i * 380, 1700 + i * 300, 0.09, 0.07, i * 0.035);
  },
  meow,
  count: cues.count,
  go: cues.go,
  tada: cues.tada,
  lose: cues.lose,
};

// ---- the tune: a plucked bass and a few notes over it, a mode of its own for each zone

const SCALES = [[0, 2, 4, 7, 9, 12, 14], [0, 2, 3, 5, 7, 10, 12], [0, 2, 4, 6, 7, 11, 12]];
const ROOTS = [[0, -3, 5, -5], [0, 3, -2, 5], [0, 2, -1, -3]];
/** Which notes of the scale, eighth by eighth (-1: none). */
const TUNES = [
  [0, -1, 2, 3, -1, 4, 3, -1, 2, -1, 4, 5, -1, 4, -1, -1],
  [4, -1, 4, 2, -1, 0, -1, 2, 3, -1, 3, 2, 1, -1, 0, -1],
  [0, -1, -1, 4, -1, -1, 6, -1, -1, 5, -1, -1, 3, -1, -1, -1],
];
let timer = 0;
let at = 0;
let zone = 0;
const hz = (semi: number): number => 220 * 2 ** (semi / 12);

function beat(): void {
  timer = window.setTimeout(beat, zone === 2 ? 235 : zone === 1 ? 168 : 182);
  const step = at++;
  if (isMuted() || document.hidden) return;
  const root = ROOTS[zone][(step >> 4) % 4];
  if (step % 4 === 0) tone('triangle', hz(root - 12), hz(root - 12), 0.22, 0.05);
  if (step % 4 === 2) tone('triangle', hz(root - 5), hz(root - 5), 0.12, 0.028);
  const n = TUNES[zone][(step + ((step >> 5) % 2) * 3) % 16];
  if (n >= 0 && (step >> 6) % 4 !== 3) tone(zone === 2 ? 'sine' : 'square', hz(root + SCALES[zone][n] + 12), hz(root + SCALES[zone][n] + 12), zone === 2 ? 0.5 : 0.1, zone === 2 ? 0.03 : 0.012);
}
export const music = {
  /** Play on, in this zone's way. */
  zone(z: number): void {
    zone = z;
    if (!timer) beat();
  },
  stop(): void {
    window.clearTimeout(timer);
    timer = 0;
    at = 0;
  },
};
