/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, noise, cues } = audio;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  grab: (): void => tone('square', 200, 290, 0.06, 0.09),
  drop: (): void => tone('square', 260, 170, 0.07, 0.08),
  /** Nothing to take hold of here. */
  nope: (): void => tone('triangle', 190, 150, 0.09, 0.09),
  /** A thing drops into its outline. */
  place: (): void => {
    noise(0.05, 0.12, 700, 300);
    tone('sine', 523, 523, 0.09, 0.16, 0.03);
    tone('sine', 784, 784, 0.14, 0.16, 0.11);
  },
  munch: (mine: boolean): void => {
    for (let i = 0; i < 2; i++) setTimeout(() => noise(0.04, mine ? 0.16 : 0.04, 1400, 700), i * 75);
  },
  creak: (): void => tone('sawtooth', 190, 330, 0.28, 0.16),
  squeak: (mine: boolean): void => tone('triangle', 900, 1500, 0.09, mine ? 0.2 : 0.07),
  crash: (): void => {
    noise(0.55, 0.42, 3800, 300);
    for (const [f, t] of [[1300, 0.03], [1750, 0.1], [1100, 0.19]]) tone('triangle', f, f * 0.6, 0.16, 0.2, t);
  },
  soft: (): void => noise(0.16, 0.18, 420, 160),
  bonk: (mine: boolean): void => tone('triangle', 420, 130, 0.22, mine ? 0.3 : 0.08),
  meow: (): void => tone('sawtooth', 520, 760, 0.16, 0.1),
  woof: (): void => tone('square', 240, 150, 0.12, 0.13),
  /** The stairs. */
  stairs: (): void => {
    tone('sawtooth', 120, 170, 0.22, 0.17);
    tone('sawtooth', 130, 185, 0.26, 0.17, 0.42);
  },
  light: (): void => tone('square', 1500, 900, 0.04, 0.16),
  spotted: (mine: boolean): void => tone('sawtooth', 700, 260, 0.32, mine ? 0.24 : 0.08),
  /** The cage comes down; and opens. */
  clang: (mine: boolean): void => {
    noise(0.08, mine ? 0.26 : 0.09, 2600, 900);
    for (const [f, t] of [[820, 0], [1240, 0.03], [610, 0.08]]) tone('square', f, f * 0.97, 0.24, mine ? 0.12 : 0.04, t);
  },
  free: (mine: boolean): void => {
    tone('triangle', 520, 780, 0.09, mine ? 0.22 : 0.08);
    tone('triangle', 780, 1170, 0.14, mine ? 0.22 : 0.08, 0.1);
  },
  dong: (): void => {
    tone('sine', 196, 194, 1.1, 0.26);
    tone('sine', 392, 390, 0.8, 0.12);
  },
  heave: (): void => tone('triangle', 150, 210, 0.14, 0.14),
  ready: (): void => tone('sine', 660, 990, 0.12, 0.14),
  count: cues.count,
  go: cues.go,
  tada: cues.tada,
  lose: cues.lose,
};
