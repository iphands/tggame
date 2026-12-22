/**
 * The round as the page knows it right now, fed by `snap` messages. Kept apart from the party
 * store because it changes 30 times a second and nothing re-renders on it; the play screen reads
 * it every frame.
 */
import { SnapshotBuffer, lerp } from '@tggame/base/client/interp';
import { TICK_MS } from '../../shared/src/constants';
import type { Air, Place } from '../../shared/src/sim';
import type { SnapMessage } from '../../shared/src/protocol';
import type { FleaSnap, Fx, HoseSnap, PetSnap } from '../../shared/src/types';
import { Predictor } from './predict';

type Shot = Pick<SnapMessage, 'simTimeMs' | 'pets' | 'fleas' | 'hose'>;

export type PetView = Place & { act: number; actMs: number; u: number; v: number; flags: number };
export type FleaView = { id: string; on: number; u: number; v: number; air: Air | null; flags: number };
export type View = { tick: number; pets: [PetView, PetView]; fleas: FleaView[]; hose: HoseSnap };

export const live = {
  buffer: new SnapshotBuffer<Shot>(),
  /** The newest snapshot, and when it arrived (local clock). */
  snap: null as SnapMessage | null,
  at: 0,
  fur: ['', ''] as [string, string],
  /** Things that happened, each with its tick: played when the others are drawn at it. */
  events: [] as { tick: number; e: Fx }[],
  /** What our own body did, the moment it is predicted. */
  onDid: null as ((did: number) => void) | null,
  /** The server does not know what we are holding (a new connection): say so again, whatever it is. */
  resend: false,
};

export const pred = new Predictor((did) => live.onDid?.(did));

/** The sim time of a snapshot that would arrive right now: what the predictor stamps and draws against. null before the first. */
export const edgeNow = (now: number): number | null => live.buffer.simTime(now);

export function clearLive(): void {
  live.buffer.clear();
  live.snap = null;
  live.events.length = 0;
  live.resend = true;
  pred.reset();
}

export function onSnap(msg: SnapMessage): void {
  const now = performance.now();
  live.snap = msg;
  live.at = now;
  if (msg.fur) live.fur = msg.fur;
  live.buffer.push(msg, now);
  for (const e of msg.fx) live.events.push({ tick: msg.k, e });
  if (live.events.length > 200) live.events.splice(0, live.events.length - 200);
  // (after a stall several arrive together: the predictor keeps only the newest)
  pred.jitterMs = live.buffer.jitterMs;
  pred.onSnapshot(msg);
}

/** Ms counted on from the newest snapshot, for the count and the clock. */
export const since = (now: number): number => (live.snap ? now - live.at : 0);

/** Everybody between the two snapshots that bracket the render time, and the tick that is. */
export function viewNow(now: number): View | null {
  const br = live.buffer.bracket(now);
  if (!br) return null;
  const { a, b, alpha } = br;
  const span = b.simTimeMs - a.simTimeMs;
  const petAt = (i: 0 | 1): PetView => {
    const p: PetSnap = a.pets[i];
    const q: PetSnap = b.pets[i];
    const far = Math.hypot(p[0] - q[0], p[1] - q[1]) > 200;
    const turn = Math.atan2(Math.sin(q[2] - p[2]), Math.cos(q[2] - p[2]));
    return {
      x: far ? q[0] : lerp(p[0], q[0], alpha), y: far ? q[1] : lerp(p[1], q[1], alpha), a: far ? q[2] : p[2] + turn * alpha,
      act: q[3], actMs: p[3] === q[3] && q[4] >= p[4] ? lerp(p[4], q[4], alpha) : q[4], u: q[5], v: q[6], flags: q[7],
    };
  };
  const was = new Map<string, FleaSnap>(a.fleas.map((f) => [f[0], f]));
  const fleas = b.fleas.map((q): FleaView => {
    const p = was.get(q[0]);
    const back = (1 - alpha) * span;
    if (q.length === 10) {
      const ms = q[8] - back;
      // it had not left yet at the moment drawn
      if (ms < 0 && p && p.length === 5) return { id: q[0], on: p[1], u: p[2], v: p[3], air: null, flags: p[4] };
      return { id: q[0], on: q[1], u: q[2], v: q[3], flags: q[4], air: { f: q[5], u: q[6], v: q[7], ms: Math.max(0, ms), total: q[9] } };
    }
    if (p && p.length === 10) {
      // it had not landed yet
      const ms = p[8] + alpha * span;
      if (ms < p[9] && p[1] === q[1]) return { id: q[0], on: p[1], u: p[2], v: p[3], flags: p[4], air: { f: p[5], u: p[6], v: p[7], ms, total: p[9] } };
    }
    const near = p && p.length === 5 && p[1] === q[1] && Math.hypot(p[2] - q[2], p[3] - q[3]) < 60;
    return { id: q[0], on: q[1], u: near ? lerp(p[2], q[2], alpha) : q[2], v: near ? lerp(p[3], q[3], alpha) : q[3], air: null, flags: q[4] };
  });
  const near = Math.hypot(a.hose[0] - b.hose[0], a.hose[1] - b.hose[1]) < 100;
  const hose = [...b.hose] as HoseSnap;
  if (near) [hose[0], hose[1]] = [lerp(a.hose[0], b.hose[0], alpha), lerp(a.hose[1], b.hose[1], alpha)];
  if (hose[4] >= 0) hose[4] = Math.max(0, hose[4] - (1 - alpha) * span);
  return { tick: lerp(a.simTimeMs, b.simTimeMs, alpha) / TICK_MS, pets: [petAt(0), petAt(1)], fleas, hose };
}
