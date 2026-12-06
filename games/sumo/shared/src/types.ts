import type { SeatView } from '@tggame/base/party/types';
import type { Fx } from './protocol.js';
import type { Knockback } from './constants.js';

export type { Fx };

/** What the host picks in the lobby before a match: how bumps are shared out, and whether the
 * table gets pinball bumpers as the round goes on. */
export type Settings = { knockback: Knockback; bumpers: boolean };

/**
 * `countdown`: the round is being stepped into — bodies may slide and bump, but nothing can be
 * dashed, no power-up spawns and nobody falls. `play`: the round is on. `roundover`: somebody won
 * the round and it is being announced. `finale`: the match is over.
 */
export type Phase = 'lobby' | 'countdown' | 'play' | 'roundover' | 'finale';

/** A person in the ring. */
export type PlayerView = SeatView & {
  /** Rounds won in this match. */
  wins: number;
};

/** How the round that just ended went. */
export type RoundResult = {
  no: number;
  /**
   * The player who won the round. Empty only when the round ended with nobody left to hand it to;
   * when the ring closes so far that the last two go out together, the one nearer the middle takes
   * it, so a round is not left winless for want of a clock.
   */
  winner: string;
  /** Round wins each player has now, in seat order. */
  wins: { id: string; wins: number }[];
};

/** One row of the final standings. */
export type Standing = {
  id: string;
  wins: number;
  /** Bodies this player knocked out of the ring. */
  kos: number;
  /** Times this player fell out. */
  falls: number;
  /** Power-ups this player picked up. */
  powers: number;
};

/** What the match keeps on each player while it runs. */
export type PlayerStats = Omit<Standing, 'wins'>;

/** The whole match, shown in the finale. */
export type ResultView = {
  /** The player who took the match. */
  champion: string;
  /** Rounds played. */
  rounds: number;
  /** Best of wins, then knockouts, then fewest falls. */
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
  /** What the host picked in the lobby. */
  settings: Settings;
  /** 1-based round number; 0 in the lobby. */
  round: number;
  roundResult: RoundResult | null;
  result: ResultView | null;
};

/** `[id, x, y, vx, vy, ax, ay, flags, dashReady]`: one body still in the ring. */
export type BodySnap = [string, number, number, number, number, number, number, number, number];
/** `[id, kind, x, y]`: a power-up lying on the ring, `kind` an index into `POWERS`. */
export type PowerSnap = [number, number, number, number];
/** `[id, x, y]`: a pinball bumper standing on the ring. Fixed where it dropped; its size is one constant. */
export type BumperSnap = [number, number, number];
