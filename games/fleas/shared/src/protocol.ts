import type { FleaSnap, Fx, HoseSnap, PetSnap, SelfSnap, StateView } from './types.js';
import type { Cmd } from './sim.js';
import { BOT_SKILL_LEVELS, TURNS, type BotSkill } from './constants.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';
import { isCount } from '@tggame/base/shared/stamp';

export type { Fx };

/**
 * A stamp on a command: with it the server does the command on the tick it names; without it, as
 * it arrives. `v` is the tick the others were drawn at on the player's screen when they made it.
 */
type Stamped = { seq?: number; tick?: number; v?: number };

// ---- client → server

/** The commands: a player steering an animal sends some, a flea others, and the game ignores the rest. */
export type CmdMessage =
  /** The stick, each axis within -1..1, meant in frame `f` (0 the world; 1, 2 along the cat's or the dog's own body, for a flea riding it). */
  | ({ type: 'in'; x: number; y: number; f: number } & Stamped)
  /** A flea starts or stops drinking. */
  | ({ type: 'sip'; on: boolean } & Stamped)
  /** A flea jumps to (x, y) in frame `f`. */
  | ({ type: 'jump'; x: number; y: number; f: number } & Stamped)
  /** The cat licks, or the dog nuzzles, this spot on its friend. */
  | ({ type: 'groom'; x: number; y: number } & Stamped)
  /** An animal scratches its own neck. */
  | ({ type: 'scratch' } & Stamped)
  /** The cat turns the tap. */
  | ({ type: 'tap' } & Stamped)
  /** The dog picks the hose up, or puts it down. */
  | ({ type: 'hose' } & Stamped);

export type ClientMessage =
  | LobbyMessage
  /** What the host picks in the lobby; ignored from anybody else, and once a match is on. */
  | { type: 'settings'; turns?: number; botSkill?: BotSkill }
  | CmdMessage;

// ---- server → client

/** 30 times a second while a round is on. Each player gets their own: `me` is theirs alone. */
export type SnapMessage = {
  type: 'snap';
  /** The simulation's clock, for interpolation: always `k` ticks, exactly. */
  simTimeMs: number;
  k: number;
  /** Countdown left before the round starts (0 once it has), and left of the round. */
  cd: number;
  left: number;
  /** How itchy the two are, and how much they can bear. */
  itch: number;
  cap: number;
  pets: [PetSnap, PetSnap];
  fleas: FleaSnap[];
  hose: HoseSnap;
  /** Null for someone who is only watching. */
  me: SelfSnap | null;
  /** How much is left in each patch of the cat's fur and the dog's, a digit each: sent when it changes. */
  fur?: [string, string];
  fx: Fx[];
};

export type ServerMessage = { type: 'welcome'; selfId: string; token: string } | { type: 'full' } | { type: 'state'; state: StateView } | SnapMessage;

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS]);
const CMDS = new Set(['in', 'sip', 'jump', 'groom', 'scratch', 'tap', 'hose']);

const axis = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= -1.01 && v <= 1.01;
/** A point in (or a little off) the yard, or on an animal. */
const spot = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 5000;
const frame = (v: unknown): boolean => v === 0 || v === 1 || v === 2;

export const isCmd = (m: { type: string }): m is CmdMessage => CMDS.has(m.type);

/** A command as the rules take it, without its stamp. */
export function cmdOf(m: CmdMessage): Cmd {
  switch (m.type) {
    case 'in':
    case 'jump':
      return { k: m.type, x: m.x, y: m.y, f: m.f };
    case 'groom':
      return { k: 'groom', x: m.x, y: m.y };
    case 'sip':
      return { k: 'sip', on: m.on };
    default:
      return { k: m.type };
  }
}

/** Shape check for anything a socket sends. Deeper validation (who, which phase) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  if (CMDS.has(m.type)) {
    if (!isCount(m.seq) || !isCount(m.tick) || !isCount(m.v)) return false;
    switch (m.type) {
      case 'in':
        return axis(m.x) && axis(m.y) && frame(m.f);
      case 'sip':
        return typeof m.on === 'boolean';
      case 'jump':
        return spot(m.x) && spot(m.y) && frame(m.f);
      case 'groom':
        return spot(m.x) && spot(m.y);
      default:
        return true;
    }
  }
  if (m.type === 'settings') {
    return (m.turns === undefined || (TURNS as readonly unknown[]).includes(m.turns))
      && (m.botSkill === undefined || (BOT_SKILL_LEVELS as readonly unknown[]).includes(m.botSkill));
  }
  return isLobbyMessage(m);
}
