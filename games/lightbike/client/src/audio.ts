/** This game's sound cues. The engine behind them is shared. */
import { createAudio } from '@tggame/base/client/audio';
import { saved } from './store';

const audio = createAudio(saved);
export const { isMuted, setMuted, unlockAudio, buzz } = audio;
const { tone, noise, cues } = audio;

export const sfx = {
  /** Button / pick. */
  pop: cues.pop,
  /** Your bike took a corner. */
  turn: () => tone('square', 880, 660, 0.04, 0.12),
  count: cues.count,
  go: () => {
    tone('sawtooth', 220, 880, 0.3, 0.3);
    tone('triangle', 660, 1320, 0.25, 0.35, 0.03);
  },
  /** Somebody is out. Yours is the loud one. */
  crash: (mine: boolean) => {
    noise(mine ? 0.5 : 0.28, mine ? 0.5 : 0.18, 2400, 120);
    tone('sawtooth', mine ? 330 : 260, 40, mine ? 0.5 : 0.25, mine ? 0.4 : 0.14);
  },
  /** Your bike is held at the face of something. */
  skid: () => {
    noise(0.22, 0.2, 5200, 1800);
    tone('sawtooth', 1400, 900, 0.18, 0.06);
  },
  /** The boost came on. */
  boost: () => tone('sawtooth', 180, 520, 0.22, 0.22),
  /** The brake came on. */
  brake: () => noise(0.16, 0.14, 2600, 700),
  /** Somebody set off a buster. */
  bust: (mine: boolean) => {
    tone('sine', 1320, 330, 0.3, mine ? 0.32 : 0.1);
    tone('square', 660, 165, 0.3, mine ? 0.14 : 0.05, 0.03);
  },
  /** The button was pressed with too little in the bar. */
  nope: () => tone('square', 160, 120, 0.1, 0.18),
  /** Somebody crashed into your line. */
  point: () => [784, 1175].forEach((f, i) => tone('triangle', f, f, 0.1, 0.32, i * 0.07)),
  /** The rim moved in. */
  shrink: () => tone('square', 140, 110, 0.12, 0.1),
  /** The rim is about to start moving. */
  alarm: () => [0, 0.22].forEach((d) => tone('sawtooth', 520, 390, 0.16, 0.22, d)),
  tada: cues.tada,
  /** Not your round: a soft sigh, not a buzzer. */
  lose: cues.lose,
};
