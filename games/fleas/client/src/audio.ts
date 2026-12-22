/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, noise, cues } = audio;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  /** A flea leaving the ground: a tiny spring. */
  jump: (mine: boolean): void => tone('sine', 300, 900, 0.1, mine ? 0.22 : 0.04),
  land: (): void => noise(0.04, 0.08, 1800, 700),
  /** Our own drinking, a sip at a time. */
  sip: (): void => tone('sine', 520, 760, 0.05, 0.07),
  dry: (): void => tone('triangle', 260, 190, 0.09, 0.1),
  /** A long wet lick. */
  lick: (near: boolean): void => noise(0.22, near ? 0.2 : 0.06, 600, 2400),
  /** A snuffle. */
  nuzzle: (near: boolean): void => {
    for (let i = 0; i < 3; i++) setTimeout(() => noise(0.05, near ? 0.18 : 0.05, 500, 900), i * 65);
  },
  scratch: (near: boolean): void => {
    for (let i = 0; i < 4; i++) setTimeout(() => noise(0.035, near ? 0.16 : 0.04, 2200, 1200), i * 55);
  },
  /** A flea sent flying: ours, or one we got off. */
  knocked: (mine: boolean): void => tone('triangle', mine ? 880 : 1200, mine ? 180 : 500, mine ? 0.35 : 0.14, mine ? 0.28 : 0.1),
  /** The tap squeaks round, and then the water. */
  tap: (): void => {
    tone('triangle', 900, 1400, 0.12, 0.16);
    tone('triangle', 1000, 1500, 0.12, 0.16, 0.16);
  },
  water: (): void => noise(1.1, 0.26, 900, 3000),
  /** Teeth in the hose. */
  grab: (): void => tone('square', 180, 240, 0.06, 0.1),
  /** Nearly too itchy. */
  itchy: (): void => tone('triangle', 620, 560, 0.12, 0.12),
  count: cues.count,
  go: cues.go,
  tada: cues.tada,
  lose: cues.lose,
};
