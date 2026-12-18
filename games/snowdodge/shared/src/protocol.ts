import type { BallSnap, BodySnap, Fx, SelfSnap, StateView } from './types.js';
import { BOT_SKILL_LEVELS, ROUND_GOALS, type BotSkill } from './constants.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';
import { isCount } from '@tggame/base/shared/stamp';

export type { Fx };

/** A stamp on a command: with it the server does the command on the tick it names; without it, as it arrives. */
type Stamped = { seq?: number; tick?: number };

// ---- client → server

export type ClientMessage =
  | LobbyMessage
  /** What the host picks in the lobby; ignored from anybody else, and once a match is on. */
  | { type: 'settings'; rounds?: number; botSkill?: BotSkill }
  /** The stick, each axis within -1..1. Sent whenever it changes. */
  | ({ type: 'in'; x: number; y: number } & Stamped)
  /** Dive the way the stick points (or the way the body faces). */
  | ({ type: 'dive' } & Stamped)
  /** Plant your feet and put your arms out. */
  | ({ type: 'catch' } & Stamped)
  /** Start winding up a throw: the longer before it goes, the flatter and faster. */
  | ({ type: 'wind' } & Stamped)
  /** Throw the snowball at this point on the ground. */
  | ({ type: 'throw'; x: number; y: number } & Stamped);

// ---- server → client

/** 30 times a second while a round is on. Each player gets their own: `me` is theirs alone. */
export type SnapMessage = {
  type: 'snap';
  /** The simulation's clock, for interpolation: always `k` ticks, exactly. */
  simTimeMs: number;
  /** The game tick this snapshot is of. A ball's `t0` and `t1` count in these. */
  k: number;
  /** Countdown left before the round starts (0 once it has). */
  cd: number;
  /** Ticks of the round played so far (the count before it not included): the squeeze goes by it. */
  rt: number;
  bodies: BodySnap[];
  /** Null for someone who is only watching. */
  me: SelfSnap | null;
  /** Every snowball in the air, sent only to a screen that has just (re)joined; the rest hear of each as it is thrown. */
  balls?: BallSnap[];
  fx: Fx[];
};

export type ServerMessage = { type: 'welcome'; selfId: string; token: string } | { type: 'full' } | { type: 'state'; state: StateView } | SnapMessage;

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS]);
/** The commands that carry nothing but their stamp. */
const BARE = new Set(['dive', 'catch', 'wind']);

const axis = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= -1.01 && v <= 1.01;
/** A point on (or a little off) the court. */
const spot = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 5000;

/** Shape check for anything a socket sends. Deeper validation (who, which phase) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  if (BARE.has(m.type)) return isCount(m.seq) && isCount(m.tick);
  switch (m.type) {
    case 'settings':
      return (m.rounds === undefined || (ROUND_GOALS as readonly unknown[]).includes(m.rounds))
        && (m.botSkill === undefined || (BOT_SKILL_LEVELS as readonly unknown[]).includes(m.botSkill));
    case 'in':
      return axis(m.x) && axis(m.y) && isCount(m.seq) && isCount(m.tick);
    case 'throw':
      return spot(m.x) && spot(m.y) && isCount(m.seq) && isCount(m.tick);
    default:
      return isLobbyMessage(m);
  }
}
