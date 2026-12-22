/**
 * The night as the page knows it right now, fed by `snap` messages. Kept apart from the party
 * store because it changes 30 times a second and nothing re-renders on it; the play screen reads
 * it every frame.
 */
import { SnapshotBuffer, lerp } from '@tggame/base/client/interp';
import { TICK_MS } from '../../shared/src/constants';
import type { SnapMessage } from '../../shared/src/protocol';
import type { Fx, MouseSnap, PetSnap, PrizeSnap } from '../../shared/src/types';
import { Predictor } from './predict';

type Shot = Pick<SnapMessage, 'simTimeMs' | 'mice' | 'items' | 'pets' | 'prize' | 'stir' | 'open' | 'pads'>;

export type PetView = { x: number; y: number; a: number; up: number; act: number; actMs: number; need: number };
export type MouseView = { id: string; x: number; y: number; hold: number; flags: number; cage: number };
export type ItemView = { x: number; y: number; slot: number };
export type View = { tick: number; mice: MouseView[]; items: ItemView[]; pets: [PetView, PetView]; prize: { x: number; y: number; up: number; state: number }; stir: number; open: number; pads: number[] };

export const live = {
  buffer: new SnapshotBuffer<Shot>(),
  /** The newest snapshot, and when it arrived (local clock). */
  snap: null as SnapMessage | null,
  at: 0,
  /** Things that happened, each with its tick: played when the others are drawn at it. */
  events: [] as { tick: number; e: Fx }[],
  /** What our own mouse did, the moment it is predicted. */
  onDid: null as ((did: number) => void) | null,
  /** The server does not know what we are doing (a new connection): say so again. */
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
  // (further than anything goes between two snapshots: it was put there)
  const mix = (p: number, q: number, far: boolean): number => (far ? q : lerp(p, q, alpha));
  const petAt = (i: 0 | 1): PetView => {
    const p: PetSnap = a.pets[i];
    const q: PetSnap = b.pets[i];
    const far = Math.hypot(p[0] - q[0], p[1] - q[1]) > 150;
    const turn = Math.atan2(Math.sin(q[2] - p[2]), Math.cos(q[2] - p[2]));
    return { x: mix(p[0], q[0], far), y: mix(p[1], q[1], far), a: far ? q[2] : p[2] + turn * alpha, up: mix(p[3], q[3], far), act: q[4], actMs: p[4] === q[4] ? mix(p[5], q[5], false) : q[5], need: q[6] };
  };
  const was = new Map<string, MouseSnap>(a.mice.map((m) => [m[0], m]));
  const mice = b.mice.map((q): MouseView => {
    const p = was.get(q[0]) ?? q;
    const far = Math.hypot(p[1] - q[1], p[2] - q[2]) > 90;
    return { id: q[0], x: mix(p[1], q[1], far), y: mix(p[2], q[2], far), hold: q[3], flags: q[4], cage: q[5] ?? 0 };
  });
  const items = b.items.map((q, i): ItemView => {
    const p = a.items[i] ?? q;
    return { x: mix(p[0], q[0], false), y: mix(p[1], q[1], false), slot: q[2] };
  });
  const pz: PrizeSnap = a.prize;
  const qz: PrizeSnap = b.prize;
  const prize = { x: mix(pz[0], qz[0], false), y: mix(pz[1], qz[1], false), up: mix(pz[2], qz[2], false), state: qz[3] };
  // counted back from the newer of the two, so that what the light looks like is what this tick is
  const stir = b.stir >= 0 ? (a.stir >= 0 || b.stir - (1 - alpha) * span >= 0 ? b.stir - (1 - alpha) * span : -1) : a.stir >= 0 ? a.stir + alpha * span : -1;
  return { tick: lerp(a.simTimeMs, b.simTimeMs, alpha) / TICK_MS, mice, items, pets: [petAt(0), petAt(1)], prize, stir, open: b.open, pads: b.pads };
}
