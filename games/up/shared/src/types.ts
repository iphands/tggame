import type { SeatView } from '@tggame/base/party/types';
import type { Cat } from './sim.js';

/** `countdown`: everybody on the ground, wiggling. `play`: up. `over`: somebody is at the top, or time is. `finale`: who got how far. */
export type Phase = 'lobby' | 'countdown' | 'play' | 'over' | 'finale';
export type PlayerView = SeatView;

/** How a cat did: how high it ended, the highest it had stood, and how often it came down the quick way. */
export type Standing = { id: string; h: number; best: number; falls: number };
export type ResultView = { /** Who got to the top, if anybody did, and how long that took. */ winner: string | null; ms: number; standings: Standing[] };

/** Public game state, sent to a player whenever it changes. Where everybody is travels apart, in snapshots. */
export type StateView = {
  /** Goes up every time a round starts. */
  game: number;
  phase: Phase;
  selfId: string;
  hostId: string | null;
  players: PlayerView[];
  /** Who reached the top, once somebody has. */
  winner: string | null;
  result: ResultView | null;
};

/** `[id, x, y, flags, on]`: a cat, `x` and `y` as in `Cat`, `on` the ledge it stands on (-1: none). */
export type CatSnap = [string, number, number, number, number];
export const C_LEFT = 1;
export const C_RUN = 2;
/** Their player has dropped off. */
export const C_AWAY = 4;

/** What a player's own page is told of its cat: all of it, unrounded, and what the server has had of its commands. */
export type SelfSnap = { ack: number; slack: number | null; cat: Cat };
