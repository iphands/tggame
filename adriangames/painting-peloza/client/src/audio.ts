/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { cues, noise, tone } = audio;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  /** A soft scribble while painting, throttled by the caller. */
  scribble: () => noise(0.09, 0.08, 900, 350),
  /** A stencil lands on a nail. */
  place: () => tone('sine', 700, 980, 0.1, 0.35),
  nope: cues.nope,
  tada: cues.tada,
};
