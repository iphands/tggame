import type { MODES } from './constants.js';
import type { SeatView } from '@tggame/base/party/types';

/**
 * `countdown`: everyone has been told what they are and nobody can move yet. `play`: the hunt is
 * on. `finale`: the round is over and the result is up.
 */
export type Phase = 'lobby' | 'countdown' | 'play' | 'finale';

/** `last`: Last Cousin Standing. `escape`: do the chores, open the doors, get out. */
export type Mode = (typeof MODES)[number];
/** `map`: which of `MAPS` to play, or -1 for a different one by lot each round. */
export type Settings = { mode: Mode; map: number; /** An index into `SPEEDS`. */ speed: number };

export type Role = 'cousin' | 'beast';
/** What a player is right now: `c` a Cousin, `b` a Beast, `x` a Cousin who got out, `g` a caught Cousin's ghost (Escape only). */
export type Side = 'c' | 'b' | 'x' | 'g';

/** A person at the table. `spectator`: Not in the round: they arrived while it was on, the table is full, or they only watch. */
export type PlayerView = SeatView;

export type RoundView = {
  /** Changes with every round. */
  seq: number;
  mode: Mode;
  /** Which of `MAPS` this round is played on. */
  map: number;
  /** Which of `SPEEDS` this round is played at. */
  speed: number;
  /** Which of that map's two exit spots opens first this round (Escape); the other opens with the last chore. */
  exit: number;
  /** The whole clock for this round. */
  clockMs: number;
  /** Which of the map's chore spots are in use this round (empty in Last Cousin Standing). */
  tasks: number[];
  /** What everyone in the round is. Changes only when somebody is caught or gets out. */
  sides: Record<string, Side>;
  /** The Beast the round started with. */
  firstBeast: string;
};

/** One catch, for the result screen. */
export type Catch = { by: string; who: string; atMs: number };

export type ResultView = {
  mode: Mode;
  winner: 'cousins' | 'beasts';
  /** `last`: one Cousin left. `clock`: time ran out. `escaped`: at least one Cousin got out before the round ended. `caught`: nobody is left. */
  why: 'last' | 'clock' | 'escaped' | 'caught';
  /** Cousins still free at the end. */
  survivors: string[];
  /** Cousins who got out. */
  escaped: string[];
  firstBeast: string;
  catches: Catch[];
  /** How long the hunt lasted. */
  tookMs: number;
};

/** Public game state, sent to a player whenever it changes. Positions travel separately, in snapshots. */
export type StateView = {
  /** Increments every time a round starts. */
  game: number;
  phase: Phase;
  selfId: string;
  hostId: string | null;
  players: PlayerView[];
  settings: Settings;
  round: RoundView | null;
  result: ResultView | null;
};

/** `[id, x, y, flags, facing]`: `flags` are the `F_…` bits, `facing` an angle in hundredths of a radian. */
export type BodySnap = [string, number, number, number, number];

/**
 * What only the player themselves is told of their own body: everything its tick reads
 * (`shared/src/body.ts`), unrounded, so that the client can carry it forward from this snapshot
 * through the controls it has sent since; and what the server has had of those controls.
 */
export type SelfSnap = {
  /** The `seq` of the last stamped `in` the server has done (0: none yet). */
  ack: number;
  /** Ticks the stamped controls since the last snapshot had to spare (the least; negative: late, done at once). null: none came. */
  slack: number | null;
  /** The game tick this snapshot is of: the one a stamp's `tick` counts in. */
  k: number;
  /** For how many ticks from here the round stands still (the count before it starts, a catch being shown). */
  still: number;
  /** The body's `F_…` bits. */
  f: number;
  x: number;
  y: number;
  /** The controls in force: the stick, and the buttons held (1 boost, 2 action). */
  ix: number;
  iy: number;
  held: number;
  /** Energy, and whether a boost is on. */
  e: number;
  on: 0 | 1;
  /** Ms left of: a Beast's burst, the wait for the next, its dash, the wait for the next, the limp, the den, turning into a Beast, the quiet after a creaky board, a Beast winded by her catch or a bump. */
  t: [number, number, number, number, number, number, number, number, number];
  /** Thrown by a bump: ms left in the air, and units a second each way. */
  fl?: [number, number, number];
  /** A ghost's wait for its next bump, in ms; left out when it is ready. */
  bw?: number;
  /** How near the nearest Beast is to a Cousin, 0 to `DREAD_STEPS`: a distance only, never a direction. */
  dread: number;
};

/**
 * Things that happened since the last snapshot:
 * - `['c', beast, cousin, x, y]` a catch (everyone hears of it)
 * - `['b', id]` a caught Cousin finished turning into a Beast
 * - `['l', id]` a Beast began a dash
 * - `['p', pill, id]` a Cousin took this pill
 * - `['t', id, from, to]` a Beast went through a Beast door
 * - `['n', x, y, strength]` Beasts only: a chore is being worked on somewhere near here (`strength` is how many are at it; 0 is a creaky board)
 * - `['h']` Cousins at that chore only: you were heard
 * - `['d', task]` a chore is finished
 * - `['o', n]` an exit opened: 0 the first (one chore to spare), 1 the second (every chore done)
 * - `['x', id]` a Cousin got out
 * - `['e', id]` a chore this Cousin was at is finished, and gave them energy (told to them alone)
 * - `['s', id, x, y]` a Cousin was caught on the spikes
 * - `['g', ghost, beast, x, y]` a ghost bumped a Beast, here
 * - `['k', ghost, beast, x, y]` a ghost ran into a Beast in her dash, here, and bounced off (told to whoever sees her)
 */
export type Fx =
  | ['c', string, string, number, number]
  | ['b', string]
  | ['l', string]
  | ['p', number, string]
  | ['t', string, number, number]
  | ['n', number, number, number]
  | ['h']
  | ['d', number]
  | ['e', string]
  | ['o', number]
  | ['x', string]
  | ['s', string, number, number]
  | ['g', string, string, number, number]
  | ['k', string, string, number, number];
