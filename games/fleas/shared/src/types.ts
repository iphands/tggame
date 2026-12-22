import type { SeatView } from '@tggame/base/party/types';
import type { BotSkill, Kind } from './constants.js';

/**
 * `countdown`: everybody finds their feet; nothing bites. `play`: the round is on.
 * `roundover`: it is bath time, or the fleas have won. `finale`: everybody has had their turn.
 */
export type Phase = 'lobby' | 'countdown' | 'play' | 'roundover' | 'finale';

/** What the host picks in the lobby: how many turns everybody has as an animal, and how sharp the bots are. */
export type Settings = { turns: number; botSkill: BotSkill };

export type PlayerView = SeatView;

/** Who are the cat and the dog. '' when nobody steers one (its player left; it looks after itself). */
export type Pair = [cat: string, dog: string];

/** How the round that just ended went. */
export type RoundResult = {
  no: number;
  pair: Pair;
  /** The animals made it to bath time. */
  bath: boolean;
  /** How itchy they were at the end, 0 to 100, and how long they lasted. */
  itch: number;
  lastedMs: number;
  /** What each flea drank this round, most first. */
  drank: { id: string; sips: number }[];
  /** Fleas each animal got off: the cat's, the dog's. */
  picked: [number, number];
};

/** What the match keeps on each player. */
export type Standing = {
  id: string;
  /** What they drank as a flea, over the whole match. */
  sips: number;
  /** Times they were knocked off, and jumps from one animal to the other. */
  knocked: number;
  jumps: number;
  /** Turns as the cat and as the dog, and fleas they got off. */
  cat: number;
  dog: number;
  picked: number;
};

/** The whole match, shown in the finale. */
export type ResultView = {
  /** The round the best pair played: null when none was played out. */
  bestPair: RoundResult | null;
  /** The flea who drank most ('' when nobody drank). */
  bestFlea: string;
  rounds: RoundResult[];
  /** Best flea first. */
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
  /** 1-based round number; 0 in the lobby. And how many there will be, as things stand. */
  round: number;
  rounds: number;
  pair: Pair;
  roundResult: RoundResult | null;
  result: ResultView | null;
};

/** `[x, y, facing, act, actMs, u, v, flags]`: an animal. `act` is an `ACT_…`, `actMs` how long it has been at it; `u`, `v` the spot on its friend a groom is aimed at. */
export type PetSnap = [number, number, number, number, number, number, number, number];

/**
 * `[id, on, u, v, flags]`, and for one in the air `[…, from, fu, fv, ms, total]`: it is on its way
 * from there to (on, u, v). `on` is a frame: 0 the grass, 1 the cat, 2 the dog, and `u`, `v` are in it.
 */
export type FleaSnap = [string, number, number, number, number] | [string, number, number, number, number, number, number, number, number, number];

/** `[x, y, carried, tapMs, waterMs]`: the hose's end, whether the dog has it, ms until the tap works, and ms since the tap was turned (-1: it is off). */
export type HoseSnap = [number, number, number, number, number];

/** What the server has had of a player's stamped commands, and the tick a snapshot is of. */
type Told = { ack: number; slack: number | null; k: number };

/** What only the one steering an animal is told of it: everything its tick reads, unrounded. */
export type PetSelf = Told & {
  r: 'pet';
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  ix: number;
  iy: number;
  act: number;
  /** How long it has been at it, and the waits for the next groom and the next scratch. */
  t: [number, number, number];
  u: number;
  v: number;
  carry: boolean;
};

/** The same for a flea. */
export type FleaSelf = Told & {
  r: 'flea';
  on: number;
  u: number;
  v: number;
  ix: number;
  iy: number;
  /** The frame the stick was meant in. */
  f: number;
  sip: boolean;
  wait: number;
  air: null | [from: number, fu: number, fv: number, ms: number, total: number];
  /** Drops drunk this round. */
  sips: number;
};

export type SelfSnap = PetSelf | FleaSelf;

/**
 * Things that happened since the last snapshot:
 * - `['s', kind, on, u, v, by]` a lick, nuzzle, scratch or soak (`STRIKE_…`) landed on an animal
 * - `['k', flea, by]` a flea was knocked off, by the animal `by` (0, 1; 2: the water)
 * - `['j', flea, on]` a flea jumped, to that frame
 * - `['t']` the tap was turned; `['w']` the water came
 */
export type Fx = ['s', number, number, number, number, number] | ['k', string, number] | ['j', string, number] | ['t'] | ['w'];
