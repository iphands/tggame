import { MODES, SPEEDS, isLook } from './constants.js';
import type { BodySnap, Fx, Mode, SelfSnap, StateView } from './types.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';
import { isCount } from '@tggame/base/shared/stamp';

// ---- client → server

export type ClientMessage =
  | LobbyMessage
  /** `map`: an index into `MAPS`, or -1 for one by lot. */
  | { type: 'settings'; mode?: Mode; map?: number; /** An index into `SPEEDS`. */ speed?: number }
  /** Which Cousin I am drawn as: an index into `COUSIN_NAMES`. Not taken while a round is on. */
  | { type: 'look'; n: number }
  /**
   * Everything a player is doing with their controls right now: the stick (`x`, `y`, each within
   * -1..1), the boost button and the action button. Sent whenever it changes. With `seq` and
   * `tick` the server does it on that very tick (the client has already done it there in its
   * prediction); without them it is done as it arrives.
   */
  | { type: 'in'; x: number; y: number; b: 0 | 1; a: 0 | 1; seq?: number; tick?: number };

// ---- server → client

/** 30 times a second while a round is on. Each player gets their own: it holds only what they can see. */
export type SnapMessage = {
  type: 'snap';
  /** The simulation's clock, for interpolation. */
  simTimeMs: number;
  /** Countdown left before the round starts (0 once it has). */
  cd: number;
  /** Left until the first Beast is let loose (0 once it is): the count at the start of a round. */
  go: number;
  /**
   * Ticks of the round played so far: the round's own time is this many ticks, exactly. The clock
   * left, the spikes and the count to the Beast's release all go by it (the round's whole clock is
   * in `RoundView`).
   */
  rt: number;
  /** Left of the pause for a catch being shown (0 when the round is running): nothing moves meanwhile. */
  hold: number;
  bodies: BodySnap[];
  /** Null for someone who is only watching. */
  me: SelfSnap | null;
  /** Bit `i` is set while pill `i` is there to take. */
  pl: number;
  /** Progress of each chore in the round, 0 to 100, in the order of `RoundView.tasks`. */
  tk: number[];
  fx: Fx[];
};

export type ServerMessage = { type: 'welcome'; selfId: string; token: string } | { type: 'full' } | { type: 'state'; state: StateView } | SnapMessage;

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS]);

const bit = (v: unknown): boolean => v === 0 || v === 1;
const axis = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= -1.01 && v <= 1.01;

/** Shape check for anything a socket sends. Deeper validation (who, which phase) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  switch (m.type) {
    case 'settings':
      return (m.mode === undefined || (MODES as readonly unknown[]).includes(m.mode)) && (m.map === undefined || (Number.isInteger(m.map) && (m.map as number) >= -1 && (m.map as number) < 64)) && (m.speed === undefined || (Number.isInteger(m.speed) && (m.speed as number) >= 0 && (m.speed as number) < SPEEDS.length));
    case 'look':
      return isLook(m.n);
    case 'in':
      return axis(m.x) && axis(m.y) && bit(m.b) && bit(m.a) && isCount(m.seq) && isCount(m.tick);
    default:
      return isLobbyMessage(m);
  }
}
