import type { Fx, ItemSnap, MouseSnap, PetSnap, PrizeSnap, SelfSnap, StateView } from './types.js';
import type { Cmd } from './sim.js';
import { LEVELS, NIGHTS_CHOICES, type Level } from './constants.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';
import { isCount } from '@tggame/base/shared/stamp';

/**
 * A stamp on a command: with it the server does the command on the tick it names; without it, as
 * it arrives. `v` is the tick the player's screen was showing when they made it.
 */
type Stamped = { seq?: number; tick?: number; v?: number };

// ---- client → server

export type CmdMessage =
  /** The stick, each axis within -1..1. */
  | ({ type: 'in'; x: number; y: number } & Stamped)
  /** Take hold of thing number `i`. */
  | ({ type: 'grab'; i: number } & Stamped)
  | ({ type: 'drop' } & Stamped);

export type ClientMessage =
  | LobbyMessage
  /** What the host picks in the lobby; ignored from anybody else, and once a match is on. */
  | { type: 'settings'; nights?: number; level?: Level }
  | CmdMessage;

// ---- server → client

/** 30 times a second while a night is on. Each player gets their own: `me` is theirs alone. */
export type SnapMessage = {
  type: 'snap';
  /** The simulation's clock, for interpolation: always `k` ticks, exactly. */
  simTimeMs: number;
  k: number;
  /** Countdown left before the night starts (0 once it has), and left of the night. */
  cd: number;
  left: number;
  /** 0 to 100. */
  noise: number;
  /** Ms since somebody stirred upstairs: -1 when nobody has (`lightAt` in `sim.ts`). */
  stir: number;
  mice: MouseSnap[];
  items: ItemSnap[];
  pets: [PetSnap, PetSnap];
  prize: PrizeSnap;
  /** How many mice stand on each pad, and which doors are open (a bit each). */
  pads: number[];
  open: number;
  /** A digit for each piece of cheese: 1 while it is there. */
  cheese: string;
  /** How it ended, once it has; the picture runs on for a moment. */
  end?: string;
  /** Null for someone who is only watching. */
  me: SelfSnap | null;
  fx: Fx[];
};

export type ServerMessage = { type: 'welcome'; selfId: string; token: string } | { type: 'full' } | { type: 'state'; state: StateView } | SnapMessage;

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS]);
const CMDS = new Set(['in', 'grab', 'drop']);
const axis = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= -1.01 && v <= 1.01;

export const isCmd = (m: { type: string }): m is CmdMessage => CMDS.has(m.type);

/** A command as the rules take it, without its stamp. */
export function cmdOf(m: CmdMessage): Cmd {
  if (m.type === 'in') return { k: 'in', x: m.x, y: m.y };
  return m.type === 'grab' ? { k: 'grab', i: m.i } : { k: 'drop' };
}

/** Shape check for anything a socket sends. Deeper validation (who, which phase) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  if (CMDS.has(m.type)) {
    if (!isCount(m.seq) || !isCount(m.tick) || !isCount(m.v)) return false;
    if (m.type === 'in') return axis(m.x) && axis(m.y);
    return m.type === 'drop' || (typeof m.i === 'number' && Number.isInteger(m.i) && m.i >= 0 && m.i < 64);
  }
  if (m.type === 'settings') {
    return (m.nights === undefined || (NIGHTS_CHOICES as readonly unknown[]).includes(m.nights)) && (m.level === undefined || (LEVELS as readonly unknown[]).includes(m.level));
  }
  return isLobbyMessage(m);
}
