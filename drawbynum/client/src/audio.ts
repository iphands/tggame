/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, cues } = audio;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  /** A cell takes its colour: a soft tick that climbs a little along one stroke. */
  fill: (run: number) => tone('sine', 620 + Math.min(run, 12) * 28, 700 + Math.min(run, 12) * 28, 0.05, 0.22),
  /** The bucket tips out. */
  pour: () => tone('triangle', 380, 760, 0.22, 0.35),
  /** A colour is used up. */
  colourDone: () => {
    tone('triangle', 784, 784, 0.1, 0.35);
    tone('triangle', 1047, 1047, 0.18, 0.35, 0.09);
  },
  /** Here it is. */
  hint: () => tone('sine', 880, 1320, 0.18, 0.3),
  nope: cues.nope,
  tada: cues.tada,
};
