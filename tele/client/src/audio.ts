/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio } = audio;
const { tone, noise, cues } = audio;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  /** Page handed in. */
  done: () => {
    tone('triangle', 660, 660, 0.1, 0.4);
    tone('triangle', 990, 990, 0.16, 0.4, 0.09);
  },
  /** A new page lands in front of you. */
  turn: () => {
    noise(0.22, 0.35, 900, 3200);
    tone('sine', 784, 784, 0.12, 0.3, 0.12);
    tone('sine', 1047, 1047, 0.2, 0.3, 0.22);
  },
  /** Reveal page flip. */
  flip: () => noise(0.25, 0.4, 600, 4200),
  heart: () => tone('sine', 880, 1320, 0.12, 0.35),
  /** Somebody is being told to hurry up: a nudge, a honk, an air horn. */
  heckle: audio.heckle,
  tada: cues.tada,
  nope: cues.nope,
};
