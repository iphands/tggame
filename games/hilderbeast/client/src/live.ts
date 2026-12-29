/**
 * The round as it is right now: bodies, pills, chores and the clock, fed by `snap` messages.
 * Kept apart from the party store because it changes 30 times a second and nothing re-renders on
 * it; the play screen reads it every frame.
 */
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { Predictor } from './predict';
import { TICK_MS } from '../../shared/src/constants';
import type { SnapMessage } from '../../shared/src/protocol';
import type { BodySnap, Fx, SelfSnap } from '../../shared/src/types';

type BodyFrame = { simTimeMs: number; bodies: BodySnap[] };
/** Something a Beast heard: roughly where, how many were at it, and when (local clock). */
export type Noise = { x: number; y: number; k: number; at: number };

export const live = {
  buffer: new SnapshotBuffer<BodyFrame>(),
  /** The newest snapshot's sim time, and how many ticks of the round had been played by then. */
  simMs: 0,
  rt: 0,
  /** Countdown left, as of that snapshot. */
  cd: 0,
  /** Left until the Beast is let loose, as of that snapshot. */
  go: 0,
  /** Left of the Beast being winded, as of that snapshot. */
  w: 0,
  /** Left of a pause for a catch, as of that snapshot. */
  hold: 0,
  /** Our own energy and waits, or null while only watching. */
  me: null as SelfSnap | null,
  /** Bit `i` set while pill `i` is there. */
  pills: 0,
  /** Progress of each chore, 0 to 100. */
  tasks: [] as number[],
  noises: [] as Noise[],
  onEvent: null as ((e: Fx) => void) | null,
  /** What our own body did, the moment it is predicted (`DID_…` bits): the play screen makes the noise. */
  onDid: null as ((did: number) => void) | null,
  /** The server does not know where our controls are (a new connection): say so again, whatever they are. */
  resend: false,
  /** Our own body as the play screen draws it, for `scripts/lagcheck.mjs`. */
  own: { x: 0, y: 0, ready: false },
};

/** Our own body, carried ahead of the snapshots (`predict.ts`). */
export const pred = new Predictor((did) => live.onDid?.(did));

/** The sim time of a snapshot that would arrive right now: what the predictor stamps and draws against. null before the first. */
export const edgeNow = (now: number): number | null => live.buffer.simTime(now);

export function clearLive(): void {
  live.buffer.clear();
  live.cd = 0;
  live.rt = 0;
  live.simMs = 0;
  live.go = 0;
  live.w = 0;
  live.hold = 0;
  live.me = null;
  live.pills = 0;
  live.tasks = [];
  live.noises = [];
  live.own.ready = false;
  pred.reset();
}

export function onSnap(msg: SnapMessage): void {
  const now = performance.now();
  live.simMs = msg.simTimeMs;
  live.rt = msg.rt;
  live.cd = msg.cd;
  live.go = msg.go;
  live.w = msg.w;
  live.hold = msg.hold;
  live.me = msg.me;
  live.pills = msg.pl;
  live.tasks = msg.tk;
  live.buffer.push({ simTimeMs: msg.simTimeMs, bodies: msg.bodies }, now);
  // (after a stall several arrive together: the predictor keeps only the newest)
  pred.jitterMs = live.buffer.jitterMs;
  pred.onSnapshot(msg);
  for (const e of msg.fx) {
    if (e[0] === 'n') live.noises.push({ x: e[1], y: e[2], k: e[3], at: now });
    live.onEvent?.(e);
  }
}

/** How long the round still stands (a catch being shown, the count before it starts) at the sim time `edgeMs`, going by the newest snapshot. */
export function stillAt(edgeMs: number): number {
  return Math.max(0, Math.max(live.hold, live.cd) - Math.max(0, edgeMs - live.simMs));
}

/**
 * The round's own time at the sim time `edgeMs`, in ms: what the newest snapshot said, carried on
 * unless the round stands still. For a screen with no body of its own; whoever has one reads the
 * round's time off the predictor, which is ahead.
 */
export function roundAt(edgeMs: number): number {
  return live.rt * TICK_MS + Math.max(0, edgeMs - live.simMs - Math.max(live.hold, live.cd));
}
