/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, noise, cues } = audio;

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
  count: cues.count,
  go: cues.go,
  tada: cues.tada,
  lose: cues.lose,
};
