/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, noise, cues } = audio;

let lastSplat = 0;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  /** A snowball packed: a crunch. */
  scoop: (): void => noise(0.07, 0.12, 2600, 900),
  /** A throw leaving the hand: a whoosh, louder for your own. */
  throw: (mine: boolean): void => {
    noise(0.16, mine ? 0.22 : 0.07, 700, 2600);
  },
  /** A ball coming down on the snow. */
  splat: (near: boolean): void => {
    const now = performance.now();
    if (now - lastSplat < 40) return;
    lastSplat = now;
    noise(0.12, near ? 0.22 : 0.08, 1400, 300);
  },
  /** Somebody was hit and goes to jail: a thump and a falling note. Louder when it was you. */
  hit: (mine: boolean): void => {
    noise(0.1, mine ? 0.3 : 0.14, 900, 200);
    tone('triangle', mine ? 520 : 440, mine ? 180 : 260, 0.32, mine ? 0.3 : 0.12);
  },
  /** A catch: a bright pop and a rising pair of notes. */
  caught: (mine: boolean): void => {
    tone('sine', 700, 1100, 0.08, mine ? 0.28 : 0.12);
    [659, 988].forEach((f, i) => tone('triangle', f, f, 0.1, mine ? 0.26 : 0.1, 0.06 + i * 0.07));
  },
  /** Somebody comes back from jail. */
  free: (mine: boolean): void => {
    [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.09, mine ? 0.3 : 0.1, i * 0.05));
  },
  /** A dive: a slide through the snow. */
  dive: (mine: boolean): void => noise(0.2, mine ? 0.22 : 0.08, 500, 1800),
  /** Arms out. */
  reach: (): void => tone('sine', 380, 520, 0.06, 0.12),
  /** The countdown. */
  count: cues.count,
  go: cues.go,
  tada: cues.tada,
  lose: cues.lose,
};
