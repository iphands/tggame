import { LENGTHS, PACES } from './constants.js';
import { isDir } from './sim.js';
import type { Rect } from './arenas.js';
import type { BikeSnap, Fx, Length, Pace, StateView, TrailInit, You } from './types.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';

// ---- client → server

export type ClientMessage =
  | LobbyMessage
  | { type: 'settings'; pace?: Pace; length?: Length; boost?: boolean; bust?: boolean; brake?: boolean; slip?: boolean; erase?: boolean }
  /**
   * Turn to face this way (0 right, 1 down, 2 left, 3 up) in the `at`-th cell of the round (0: the
   * next one). `seq` counts this rider's turns and brakes, so a snapshot can say which ones the server has had.
   * `t` is the sim time of a turn made while held at the face of something.
   */
  | { type: 'turn'; d: number; at?: number; seq?: number; t?: number }
  /** The boost is being held, or was let go. */
  | { type: 'boost'; on: boolean }
  /** The brake is being held, or was let go, from this sim time on (as with `bust`). `seq` as in `turn`. */
  | { type: 'brake'; on: boolean; t?: number; seq?: number }
  /** Set off the buster, at this sim time (the one the rider's own bike was drawn at). */
  | { type: 'bust'; t?: number };

// ---- server → client

/** A fresh floor, or the floor as it stands for someone who (re)joins mid-round. */
export type ArenaMessage = {
  type: 'arena';
  /** Changes with every round. */
  seq: number;
  name: string;
  w: number;
  h: number;
  blocks: Rect[];
  /** How far the rim has moved in. */
  ring: number;
  trails: TrailInit[];
  /** The pace, in cells per second, and whether riding beside a line speeds a bike up. */
  speed: number;
  slip: boolean;
};

/** 30 times a second while a round is on. */
export type SnapMessage = {
  type: 'snap';
  /** Only to a rider whose bike is still going, and only theirs. */
  you?: You;
  simTimeMs: number;
  /** During the countdown: the sim time the bikes set off at. */
  go?: number;
  /** Once the round is decided: the sim time everything stood still at. */
  end?: number;
  /** How many steps the floor takes per tick, when that is not one (only bots are left). */
  rate?: number;
  /** How long this round has been ridden, in ms: the rim moves by it. */
  age: number;
  bikes: BikeSnap[];
  fx: Fx[];
};

export type ServerMessage = { type: 'welcome'; selfId: string; token: string } | { type: 'full' } | { type: 'state'; state: StateView } | ArenaMessage | SnapMessage;

const NO_ARGS = new Set<string>(LOBBY_NO_ARGS);
const optional = (v: unknown, type: string): boolean => v === undefined || typeof v === type;
/** Left out, or a whole number that is not negative. */
const count = (v: unknown): boolean => v === undefined || (Number.isInteger(v) && (v as number) >= 0);

/** Shape check for anything a socket sends. Deeper validation (who, which phase) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  switch (m.type) {
    case 'settings':
      return (
        (m.pace === undefined || (PACES as readonly unknown[]).includes(m.pace)) &&
        (m.length === undefined || (LENGTHS as readonly unknown[]).includes(m.length)) &&
        optional(m.boost, 'boolean') &&
        optional(m.bust, 'boolean') &&
        optional(m.brake, 'boolean') &&
        optional(m.slip, 'boolean') &&
        optional(m.erase, 'boolean')
      );
    case 'turn':
      return isDir(m.d) && count(m.at) && count(m.seq) && count(m.t);
    case 'bust':
      return count(m.t);
    case 'brake':
      return typeof m.on === 'boolean' && count(m.t) && count(m.seq);
    case 'boost':
      return typeof m.on === 'boolean';
    default:
      return isLobbyMessage(m);
  }
}
