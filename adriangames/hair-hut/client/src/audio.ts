/** Every sound is made here, softly: this is a calm place. */
import { createAudio } from '@tggame/base/client/audio';
import { bits } from './store';

const audio = createAudio(bits);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, noise } = audio;

/** Lets a sound through at most every `ms`, however often it is asked for. */
function every(ms: number, play: () => void): () => void {
  let last = 0;
  return () => {
    const now = performance.now();
    if (now - last < ms) return;
    last = now;
    play();
  };
}

export const sfx = {
  snip: every(75, () => {
    noise(0.035, 0.5, 5200, 3400);
    tone('triangle', 2500 + Math.random() * 500, 1500, 0.045, 0.12, 0.02);
  }),
  buzz: every(90, () => tone('sawtooth', 118, 112, 0.13, 0.07)),
  brush: every(170, () => noise(0.16, 0.13, 1500, 2600)),
  dye: every(190, () => noise(0.15, 0.09, 700, 1100)),
  foam: every(120, () => tone('sine', 420 + Math.random() * 500, 900 + Math.random() * 500, 0.06, 0.09)),
  water: every(110, () => noise(0.2, 0.13, 2600, 1700)),
  air: every(140, () => noise(0.26, 0.12, 900, 950)),
  towel: every(200, () => noise(0.13, 0.11, 500, 800)),
  sizzle: every(220, () => noise(0.22, 0.06, 6000, 7500)),
  grow: every(130, () => tone('sine', 520 + Math.random() * 380, 1100, 0.14, 0.09)),
  pick: () => tone('sine', 560, 840, 0.08, 0.26),
  put: () => tone('sine', 700, 480, 0.08, 0.16),
  undo: () => tone('triangle', 640, 380, 0.13, 0.2),
  style: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.16, 0.2, i * 0.07)),
  roll: () => noise(0.5, 0.12, 260, 420),
  photo: () => {
    noise(0.05, 0.4, 3000, 1800);
    tone('sine', 1320, 1320, 0.18, 0.18, 0.08);
  },
};
