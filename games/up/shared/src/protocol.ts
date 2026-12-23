import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';
import { isCount } from '@tggame/base/shared/stamp';
import type { Cmd } from './sim.js';
import type { CatSnap, SelfSnap, StateView } from './types.js';

/** With a stamp the server does the command on the tick it names; without one, as it arrives. */
type Stamped = { seq?: number; tick?: number };

// ---- client → server

export type CmdMessage =
  /** What is held down: 1 left, 2 right, 4 jump. */
  | ({ type: 'in'; b: number } & Stamped)
  | ({ type: 'drop' } & Stamped);
export type ClientMessage = LobbyMessage | CmdMessage;

// ---- server → client

/** 30 times a second while a round is on. Each player gets their own: `me` is theirs alone. */
export type SnapMessage = {
  type: 'snap';
  /** The simulation's clock, for interpolation: always `k` ticks, exactly. */
  simTimeMs: number;
  k: number;
  /** Ticks of the countdown still to go, and ms of the round. */
  cd: number;
  left: number;
  cats: CatSnap[];
  /** Null for someone who is only watching. */
  me: SelfSnap | null;
};
export type ServerMessage = { type: 'welcome'; selfId: string; token: string } | { type: 'full' } | { type: 'state'; state: StateView } | SnapMessage;

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS]);
export const isCmd = (m: { type: string }): m is CmdMessage => m.type === 'in' || m.type === 'drop';

/** A command as the rules take it, without its stamp. */
export const cmdOf = (m: CmdMessage): Cmd => (m.type === 'in' ? { k: 'in', b: m.b } : { k: 'drop' });

/** Shape check for anything a socket sends. Who may, and when, is the game's business. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  if (m.type === 'in' || m.type === 'drop') {
    if (!isCount(m.seq) || !isCount(m.tick)) return false;
    return m.type === 'drop' || (typeof m.b === 'number' && Number.isInteger(m.b) && m.b >= 0 && m.b < 8);
  }
  return isLobbyMessage(m);
}
