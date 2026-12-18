import type { SeatView } from '@tggame/base/party/types';
import type { BotSkill } from './constants.js';

/**
 * `countdown`: the round is being stepped into: bodies walk and scoop, nothing is thrown.
 * `play`: the round is on. `roundover`: a team took the round and it is being announced.
 * `finale`: the match is over.
 */
export type Phase = 'lobby' | 'countdown' | 'play' | 'roundover' | 'finale';

/** What the host picks in the lobby: how many round wins take the match, and how sharp the bots are. */
export type Settings = { rounds: number; botSkill: BotSkill };

/** A person at the table, and their team (-1: none yet, or only watching). */
export type PlayerView = SeatView & { team: -1 | 0 | 1 };

/** How the round that just ended went. `winner` -1: nobody (the guard ran out on an even court). */
export type RoundResult = {
  no: number;
  winner: -1 | 0 | 1;
  /** `out`: the other side were all in jail. `clock`: the guard ran out, more were left on this side. `left`: the other side left the game. */
  why: 'out' | 'clock' | 'left';
  /** Round wins of each team now. */
  wins: [number, number];
};

/** What the match keeps on each player. */
export type Standing = {
  id: string;
  team: 0 | 1;
  /** Snowballs thrown, enemies hit, balls caught, times sent to jail, and times a hit from jail freed them. */
  throws: number;
  hits: number;
  catches: number;
  outs: number;
  frees: number;
};

/** The whole match, shown in the finale. */
export type ResultView = {
  winner: 0 | 1;
  rounds: number;
  wins: [number, number];
  /** Best first: hits and catches, then fewest trips to jail. */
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
  /** 1-based round number; 0 in the lobby. */
  round: number;
  /** Round wins of each team in this match. */
  wins: [number, number];
  roundResult: RoundResult | null;
  result: ResultView | null;
};

/** `[id, x, y, flags, facing]`: `flags` are the `F_…` bits of `sim.ts`, `facing` an angle in hundredths of a radian. */
export type BodySnap = [string, number, number, number, number];

/** `[id, owner, seq, x0, y0, x1, y1, t0, t1, peak]`: a snowball in the air. `seq` is the owner's throw command (0 for a bot's); `t0`, `t1` are server ticks. */
export type BallSnap = [number, string, number, number, number, number, number, number, number, number];

/**
 * What only the player themselves is told of their own body: everything its tick reads
 * (`shared/src/sim.ts`), unrounded, so that the client can carry it forward from this snapshot
 * through the commands it has sent since; and what the server has had of those commands.
 */
export type SelfSnap = {
  /** The `seq` of the last stamped command the server has done (0: none yet). */
  ack: number;
  /** Ticks the stamped commands since the last snapshot had to spare (the least; negative: late). null: none came. */
  slack: number | null;
  /** The game tick this snapshot is of: the one a stamp's `tick` counts in. */
  k: number;
  /** The `F_…` bits. */
  f: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ix: number;
  iy: number;
  fx: number;
  fy: number;
  /** Ms of: packing a ball, winding up, a dive left, the wait for the next, a catch left, the wait for the next. */
  t: [number, number, number, number, number, number];
  /** The dive's way. */
  dd: [number, number];
};

/**
 * Things that happened since the last snapshot:
 * - `['b', ...BallSnap]` a snowball was thrown
 * - `['h', ball, victim, freed]` it landed on `victim`, who goes to jail; `freed` is the thrower when
 *   they threw it from jail and so are free again ('' otherwise)
 * - `['c', ball, catcher, thrower, freed]` `catcher` caught it: `thrower` goes to jail (if not there
 *   already) and `freed`, the catcher's teammate longest in jail, comes back ('' when none was)
 * - `['l', ball]` it landed on nobody
 */
export type Fx =
  | ['b', number, string, number, number, number, number, number, number, number, number]
  | ['h', number, string, string]
  | ['c', number, string, string, string]
  | ['l', number];
