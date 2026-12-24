import type { SeatView } from '@tggame/base/party/types';
import type { Cat } from './sim.js';

/** `countdown`: everybody on the ground, wiggling. `play`: up, also for those who are still climbing after somebody is at the top. `over`: everybody is there or time is up, and the glass goes. `finale`: who got how far. */
export type Phase = 'lobby' | 'countdown' | 'play' | 'over' | 'finale';
/** `look`: a number (`lookOf`). `wins`: rounds won since the server woke up. */
export type PlayerView = SeatView & { look: number; wins: number };

/** What a cat got up to. */
export type Tally = {
  falls: number;
  boops: number;
  booped: number;
  cucumbers: number;
  ducks: number;
  soaked: number;
  pigeons: number;
  biscuits: number;
  parcels: number;
  /** Bounces on Jean Ralphio. */
  jeans: number;
  /** Seconds spent doing nothing at all. */
  naps: number;
};
/** How a cat did: how high it ended, the highest it had stood, how long it took to the top (null: it is not there), and the rest. */
export type Standing = { id: string; h: number; best: number; ms: number | null; tally: Tally };
export type ResultView = { /** Who got to the top first, if anybody did. */ winner: string | null; standings: Standing[] };

/** Public game state, sent to a player whenever it changes. Where everybody is travels apart, in snapshots. */
export type StateView = {
  /** Goes up every time a round starts. */
  game: number;
  phase: Phase;
  selfId: string;
  hostId: string | null;
  /** Are there boxes to come back to? The host says. */
  boxes: boolean;
  /** Which layout of each zone this round's tower has. */
  tower: number[];
  players: PlayerView[];
  /** Who is at the top, in the order they got there: the first of them wins. */
  tops: string[];
  result: ResultView | null;
};

/** `[id, x, y, flags, on, item]`: a cat, `x` and `y` as in `Cat`, `on` the ledge it stands on (-1: none). */
export type CatSnap = [string, number, number, number, number, number];
export const C_LEFT = 1;
export const C_RUN = 2;
/** Their player has dropped off. */
export const C_AWAY = 4;
export const C_STUN = 8;
export const C_SOAKED = 16;
export const C_ZOOM = 32;
export const C_TUNA = 64;
export const C_TOAST = 128;
export const C_LOAF = 256;
export const C_YARN = 512;
export const C_PAW = 1024;
export const C_BOX = 2048;
/** It has not moved for a while. */
export const C_NAP = 4096;

/** `[what, who, whom or which]`: `what` is one of `sim.ts`'s `DID_…`, or one of these. */
export type Fx = [what: number, id: string, more: string | number];
export const FX_BOOP = 1 << 20;
/** Somebody booped a loaf. */
export const FX_LOAF = 1 << 21;
/** Somebody opened a parcel: `more` is what was in it. */
export const FX_GOT = 1 << 22;
/** Somebody used what was in it. */
export const FX_USED = 1 << 23;
/** Somebody is at the top: `more` is their place, from 1. */
export const FX_TOP = 1 << 24;

/** What a player's own page is told of its cat: all of it, unrounded, and what the server has had of its commands. */
export type SelfSnap = { ack: number; slack: number | null; cat: Cat };
