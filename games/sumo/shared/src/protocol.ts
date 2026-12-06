import type { BodySnap, BumperSnap, PowerSnap, StateView } from './types.js';
import { KNOCKBACKS, type Knockback, type OutVariant } from './constants.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';

/**
 * Things that happened since the last snapshot:
 * - `['ko', body, variant]` a body fell out of the ring, and which way it went out (the server
 *   picks it, so every client draws the same fall)
 * - `['hit', a, b, speed]` two bodies bumped at this closing speed
 * - `['dash', body]` a body lunged
 * - `['spawn', power, kind, x, y]` a power-up appeared on the ring
 * - `['grab', power, body, kind]` a body picked that power-up up
 * - `['bumperSpawn', bumper, x, y]` a bumper dropped onto the ring
 * - `['bumperHit', bumper, body, speed]` a body met a bumper and was fired at this closing speed
 */
export type Fx =
  | ['ko', string, OutVariant]
  | ['hit', string, string, number]
  | ['dash', string]
  | ['spawn', number, number, number, number]
  | ['grab', number, string, number]
  | ['bumperSpawn', number, number, number]
  | ['bumperHit', number, string, number];

// ---- client → server

export type ClientMessage =
  | LobbyMessage
  /** What the host picks in the lobby; ignored from anybody else, and once a match is on. */
  | { type: 'settings'; knockback?: Knockback; bumpers?: boolean }
  /** Where this player's body should head, in arena coordinates. */
  | { type: 'aim'; x: number; y: number }
  /** Lunge towards the current aim point. */
  | { type: 'dash' };

// ---- server → client

/** 30 times a second while a round is on. */
export type SnapMessage = {
  type: 'snap';
  /** The simulation's clock, for interpolation. */
  simTimeMs: number;
  /** Countdown left before the round starts (0 once it has). */
  cd: number;
  /** 1-based round number. */
  round: number;
  /** The ring's radius right now. */
  ringR: number;
  /** Every body still in the ring. */
  bodies: BodySnap[];
  /** Power-ups lying on the ring. */
  powers: PowerSnap[];
  /** Bumpers standing on the ring. */
  bumpers: BumperSnap[];
  fx: Fx[];
};

export type ServerMessage =
  | { type: 'welcome'; selfId: string; token: string }
  | { type: 'full' }
  | { type: 'state'; state: StateView }
  | SnapMessage;

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS, 'dash']);

/** Shape check for anything a socket sends. Deeper validation (who, which phase) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  switch (m.type) {
    case 'settings':
      return (
        (m.knockback === undefined || (KNOCKBACKS as readonly unknown[]).includes(m.knockback)) &&
        (m.bumpers === undefined || typeof m.bumpers === 'boolean')
      );
    case 'aim':
      return Number.isFinite(m.x) && Number.isFinite(m.y);
    default:
      return isLobbyMessage(m);
  }
}
