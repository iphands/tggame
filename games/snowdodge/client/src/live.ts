/**
 * The round as the page knows it right now: bodies, the snowballs in the air and the countdown,
 * fed by `snap` messages. Kept apart from the party store because it changes 30 times a second
 * and nothing re-renders on it; the play screen reads it every frame.
 */
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { Predictor, type Did } from './predict';
import { TICK_MS } from '../../shared/src/constants';
import type { Flight } from '../../shared/src/sim';
import type { SnapMessage } from '../../shared/src/protocol';
import type { BallSnap, BodySnap, Fx } from '../../shared/src/types';

type BodyFrame = { simTimeMs: number; bodies: BodySnap[] };

/** A snowball as the page knows it. */
export type BallView = Flight & {
  /** The server's id; a ball of ours it has not yet told of is under minus its command's `seq`. */
  id: number;
  owner: string;
  seq: number;
  team: 0 | 1;
  /** For a ball of ours: when it left the hand (local clock), and how much longer its flight is drawn, so it comes down where the others are drawn. */
  thrownAt: number;
  stretchMs: number;
  /** What the server said became of it, once it has. */
  end: null | { kind: 'h' | 'c' | 'l'; who: string };
};

export const live = {
  buffer: new SnapshotBuffer<BodyFrame>(),
  /** The newest snapshot's tick, and the countdown and play it had. */
  k: 0,
  cd: 0,
  rt: 0,
  /** When the newest snapshot arrived (local clock). */
  at: 0,
  /** The newest snapshot's view of our own body, or null while only watching. */
  meSeen: false,
  balls: new Map<number, BallView>(),
  /** Things that happened, for the play screen's sounds and flashes. */
  onEvent: null as ((e: Fx) => void) | null,
  /** What our own body did, the moment it is predicted. */
  onDid: null as ((d: Did) => void) | null,
  /** The server does not know where our stick is (a new connection): say so again, whatever it is. */
  resend: false,
  /** Who we are, so our own throws are known when the server tells of them. */
  selfId: '',
  /** What our own screen saw, over the whole visit (for the net graph and the lag run). */
  tally: { caught: 0, missedCatch: 0, hitsOnUs: 0, thrown: 0 },
};

/** Our own body, carried ahead of the snapshots (`predict.ts`). */
export const pred = new Predictor((d) => live.onDid?.(d));

/** The sim time of a snapshot that would arrive right now: what the predictor stamps and draws against. null before the first. */
export const edgeNow = (now: number): number | null => live.buffer.simTime(now);

/** A ball of ours, the moment it is predicted: drawn at once, and taken over by the server's when that comes. */
export function ownThrow(f: Flight, seq: number, team: 0 | 1, stretchMs: number): void {
  live.balls.set(-seq, { ...f, id: -seq, owner: live.selfId, seq, team, thrownAt: performance.now(), stretchMs, end: null });
}

function addBall(s: BallSnap): void {
  const [id, owner, seq, x0, y0, x1, y1, t0, t1, peak] = s;
  if (live.balls.has(id)) return;
  const team = teamOfOwner(owner);
  const mine = owner === live.selfId && seq > 0 ? live.balls.get(-seq) : undefined;
  if (mine) {
    // the server's word on a ball we already drew: its numbers, our clock for drawing it
    live.balls.delete(-seq);
    live.balls.set(id, { ...mine, id, x0, y0, x1, y1, t0, t1, peak });
    return;
  }
  live.balls.set(id, { id, owner, seq, x0, y0, x1, y1, t0, t1, peak, team, thrownAt: 0, stretchMs: 0, end: null });
}

/** A ball's team, from where its thrower stands in the newest snapshot. */
function teamOfOwner(owner: string): 0 | 1 {
  const b = live.buffer.latest?.bodies.find((o) => o[0] === owner);
  return b && b[3] & 1 ? 1 : 0;
}

export function clearLive(): void {
  live.buffer.clear();
  live.k = 0;
  live.cd = 0;
  live.rt = 0;
  live.meSeen = false;
  live.balls.clear();
  pred.reset();
}

export function onSnap(msg: SnapMessage): void {
  const now = performance.now();
  live.k = msg.k;
  live.cd = msg.cd;
  live.rt = msg.rt;
  live.at = now;
  live.meSeen = !!msg.me;
  live.buffer.push({ simTimeMs: msg.simTimeMs, bodies: msg.bodies }, now);
  if (msg.balls) for (const s of msg.balls) addBall(s);
  for (const e of msg.fx) {
    if (e[0] === 'b') addBall(e.slice(1) as BallSnap);
    else {
      const ball = live.balls.get(e[1]);
      if (ball) ball.end = { kind: e[0], who: e[0] === 'l' ? '' : e[2] };
    }
    live.onEvent?.(e);
  }
  // (after a stall several arrive together: the predictor keeps only the newest)
  pred.jitterMs = live.buffer.jitterMs;
  pred.onSnapshot(msg);
  // a throw of ours the server has done, and not told of: it never left our hand there
  if (msg.me) {
    for (const [key, b] of live.balls) if (key < 0 && b.seq <= msg.me.ack) live.balls.delete(key);
  }
  // balls long down are forgotten
  for (const [key, b] of live.balls) if (b.t1 < msg.k - 120) live.balls.delete(key);
}

/** Countdown left before the round starts, counted on from the newest snapshot. */
export function countdownLeft(now: number, aheadMs = 0): number {
  return live.cd > 0 ? Math.max(0, live.cd - (now - live.at) - aheadMs) : 0;
}

/** The newest snapshot's tick, carried on to now. */
export const tickNow = (now: number): number => live.k + (now - live.at) / TICK_MS;
