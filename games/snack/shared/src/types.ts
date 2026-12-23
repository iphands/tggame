import type { SeatView } from '@tggame/base/party/types';
import type { Level } from './constants.js';

/**
 * `countdown`: the plan is on the screen. `play`: the night is on. `roundover`: it is over, one way
 * or the other. `finale`: the last night is done. A night that went
 * wrong is played again, as often as it takes.
 */
export type Phase = 'lobby' | 'countdown' | 'play' | 'roundover' | 'finale';

/** What the host picks in the lobby: how many nights, and how lightly the humans sleep. */
export type Settings = { nights: number; level: Level };

export type PlayerView = SeatView;

/** How a night ended: the prize is in the bed; the humans woke; the sun came up. */
export type Ending = 'home' | 'woke' | 'dawn';

export type NightResult = {
  no: number;
  how: Ending;
  /** 0 to 3: home, with time to spare, and quietly. */
  stars: [home: boolean, quick: boolean, quiet: boolean];
  leftMs: number;
  /** The noisiest it got, 0 to 100. */
  peak: number;
  /** Cheese eaten, of how much. */
  cheese: number;
  of: number;
  /** Which go at this night it was, from 1. */
  go: number;
};

/** What the match keeps on each mouse. */
export type Standing = {
  id: string;
  /** Things they helped put in place, and seconds on a ring that mattered. */
  jobs: number;
  cheese: number;
  /** Times the light caught them, boards they set squeaking, and times the vacuum had them. */
  spotted: number;
  squeaks: number;
  bonks: number;
  /** Friends let out of the cage. */
  rescues: number;
};

export type ResultView = {
  /** Each night, as it went the time they got it home. */
  nights: NightResult[];
  standings: Standing[];
};

/** Public game state, sent to a player whenever it changes. Positions travel separately, in snapshots. */
export type StateView = {
  /** Increments every time a match starts. */
  game: number;
  phase: Phase;
  selfId: string;
  hostId: string | null;
  players: PlayerView[];
  settings: Settings;
  /** 1-based; 0 in the lobby. `tries` goes up each time a night starts, a second go at one too. */
  night: number;
  nights: number;
  tries: number;
  /** Which go at this night it is, from 1. */
  go: number;
  /** The house has its extra jobs (`houses.ts`). */
  big: boolean;
  nightResult: NightResult | null;
  result: ResultView | null;
};

/** `[id, x, y, hold, flags, cage?]`: a mouse. `hold` is the thing it holds, -1 for none; `flags` are `M_…`; `cage` is there while it is in one: ms still to go. */
export type MouseSnap = [string, number, number, number, number, number?];
export const M_TIPTOE = 1;
export const M_STUN = 2;
export const M_AWAY = 4;

/** `[x, y, slot]`: something to carry, in the order of the house's `items`. */
export type ItemSnap = [number, number, number];

/**
 * `[x, y, facing, up, act, actMs, need]`: an animal. `up` is 0 on the floor, 1 on the furniture and
 * between in a leap; `act` an `ACT_…`; `need` what it is waiting for: 0 nothing, `1 + slot`, or
 * `101 + pad`, or `NEED_HEAVE`.
 */
export type PetSnap = [number, number, number, number, number, number, number];
export const ACT_IDLE = 0;
export const ACT_WALK = 1;
export const ACT_SIT = 2;
export const ACT_NUDGE = 3;
export const ACT_TUG = 4;
/** Pretending to be asleep. */
export const ACT_SLEEP = 5;
export const ACT_LEAP = 6;
export const ACT_HAPPY = 7;
/** Pulling at a prize that is stuck: `actMs` is how far the crew has got with it. */
export const ACT_HEAVE = 8;
/** `need` while it is. */
export const NEED_HEAVE = 200;

/** `[x, y, up, state]`: tonight's prize. */
export type PrizeSnap = [number, number, number, number];
export const PRIZE_UP = 0;
export const PRIZE_FALLING = 1;
export const PRIZE_DOWN = 2;
export const PRIZE_CARRIED = 3;
export const PRIZE_HOME = 4;

/** What a player's own page is told of its mouse: everything its tick reads, unrounded. */
export type SelfSnap = {
  /** What the server has had of this player's stamped commands, and the tick this is of. */
  ack: number;
  slack: number | null;
  k: number;
  x: number;
  y: number;
  ix: number;
  iy: number;
  hold: number;
  ox: number;
  oy: number;
  stun: number;
  kx: number;
  ky: number;
  safe: number;
  cage: number;
  /** The thing it holds: exactly where it is and how it is moving, and what the others holding it are doing (their sticks added up, and how many). */
  item?: [x: number, y: number, vx: number, vy: number, sx: number, sy: number, n: number];
};

/** Something that made a noise, or did not. */
export type NoiseKind = 'crash' | 'soft' | 'creak' | 'squeak' | 'spotted' | 'bonk' | 'meow';
/**
 * Things that happened since the last snapshot:
 * - `['n', kind, x, y, who]` a noise, there; `who` made it ('' for nobody in particular, '0' the cat, '1' the dog)
 * - `['p', slot]` something is in its place
 * - `['c', n, who, quiet]` cheese number `n` was eaten, and took this much off the noise
 * - `['f', id, who]` `who` let `id` out of the cage
 * - `['o', flag]` something opened
 */
export type Fx = ['n', NoiseKind, number, number, string] | ['p', number] | ['c', number, string, number] | ['f', string, string] | ['o', string];
