/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
/** The out-of-bounds animations sound their own beats, so they reach for the synth directly. */
export const { tone, noise } = audio;
const { cues } = audio;

let lastThud = 0;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  /** Two bodies meeting: deeper and louder the harder the bump. Quieter when it was not yours. */
  thud: (speed: number, mine: boolean): void => {
    const now = performance.now();
    if (now - lastThud < 60) return;
    lastThud = now;
    const k = Math.min(1, speed / 900);
    tone('sine', 160 - k * 50, 55, 0.12 + k * 0.12, 0.18 + k * 0.25 + (mine ? 0.12 : 0));
    noise(0.08, 0.1 + k * 0.12 + (mine ? 0.08 : 0), 900, 200);
  },
  /** A lunge: a rush of air. */
  dash: (mine: boolean): void => {
    noise(0.18, mine ? 0.3 : 0.12, 600, 2400);
    tone('sine', 300, 700, 0.14, mine ? 0.18 : 0.07);
  },
  /** Somebody went over the rim. */
  ko: (mine: boolean): void => {
    tone('sawtooth', 420, 90, 0.5, mine ? 0.32 : 0.16);
    noise(0.3, mine ? 0.28 : 0.12, 1200, 150);
  },
  /** A power-up picked up. */
  grab: (mine: boolean): void => {
    [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.09, mine ? 0.3 : 0.11, i * 0.05));
  },
  /** A power-up appeared on the ring. */
  spawn: (): void => tone('sine', 300, 520, 0.08, 0.14),
  /** A bumper fired: a rising boing, louder the harder the pop. */
  bumper: (speed: number, mine: boolean): void => {
    const k = Math.min(1, speed / 900);
    tone('sine', 150 + k * 90, 560, 0.11, 0.15 + k * 0.2 + (mine ? 0.1 : 0));
    noise(0.05, 0.07 + k * 0.1, 1600, 500);
  },
  /** A bumper dropped onto the ring. */
  bumperUp: (): void => tone('sine', 460, 200, 0.09, 0.13),
  /** The countdown. */
  count: cues.count,
  go: cues.go,
  tada: cues.tada,
  lose: cues.lose,
};
