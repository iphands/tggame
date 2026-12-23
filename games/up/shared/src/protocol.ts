import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';
import { isCount } from '@tggame/base/shared/stamp';
import { LOOKS } from './constants.js';
import type { Cmd } from './sim.js';
import type { Rope } from './tower.js';
import type { CatSnap, Fx, SelfSnap, StateView } from './types.js';

/** With a stamp the server does the command on the tick it names; without one, as it arrives. */
type Stamped = { seq?: number; tick?: number };

// ---- client → server

export type CmdMessage =
  /** What is held down: 1 left, 2 right, 4 jump. */
  | ({ type: 'in'; b: number } & Stamped)
  | ({ type: 'drop' } & Stamped)
  /** Use what is in the paws; with nothing in them, boop. `seen`: the tick everybody else was drawn at. */
  | ({ type: 'paw'; seen?: number } & Stamped);
export type ClientMessage =
  | LobbyMessage
  | CmdMessage
  /** What my cat looks like. */
  | { type: 'look'; n: number }
  /** The host: with boxes, or without. */
  | { type: 'boxes'; on: boolean };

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
  /** Ticks since the round was decided, or -1. */
  out: number;
  cats: CatSnap[];
  /** Null for someone who is only watching. */
  me: SelfSnap | null;
  /** Biscuits stood on (ledge, and the tick it gives way), yarn hanging about, and parcels that are gone just now. */
  crumbs: [number, number][];
  ropes: Rope[];
  gone: number[];
  /** What has happened since the last one. */
  fx: Fx[];
};
export type ServerMessage = { type: 'welcome'; selfId: string; token: string } | { type: 'full' } | { type: 'state'; state: StateView } | SnapMessage;

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS]);
export const isCmd = (m: { type: string }): m is CmdMessage => m.type === 'in' || m.type === 'drop' || m.type === 'paw';

/** A command as the rules take it, without its stamp. */
export const cmdOf = (m: CmdMessage): Cmd => (m.type === 'in' ? { k: 'in', b: m.b } : m.type === 'paw' ? { k: 'paw', ...(m.seen === undefined ? {} : { seen: m.seen }) } : { k: 'drop' });

const whole = (v: unknown, below: number): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < below;

/** Shape check for anything a socket sends. Who may, and when, is the game's business. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  if (m.type === 'look') return whole(m.n, LOOKS);
  if (m.type === 'boxes') return typeof m.on === 'boolean';
  if (m.type === 'in' || m.type === 'drop' || m.type === 'paw') {
    if (!isCount(m.seq) || !isCount(m.tick)) return false;
    if (m.type === 'paw') return isCount(m.seen);
    return m.type === 'drop' || whole(m.b, 8);
  }
  return isLobbyMessage(m);
}
