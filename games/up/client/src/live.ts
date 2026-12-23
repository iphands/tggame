/** The tower as the page knows it right now, fed by `snap` messages; the play screen reads it every frame. */
import { SnapshotBuffer, lerp } from '@tggame/base/client/interp';
import { TICK_MS } from '../../shared/src/constants';
import type { SnapMessage } from '../../shared/src/protocol';
import { TOWER } from '../../shared/src/tower';
import { C_AWAY, C_LEFT, C_RUN } from '../../shared/src/types';
import { Predictor } from './predict';

export type CatView = { id: string; x: number; y: number; vy: number; left: boolean; run: boolean; away: boolean; on: number };
export type View = { tick: number; cats: CatView[] };

export const live = {
  buffer: new SnapshotBuffer<SnapMessage>(),
  snap: null as SnapMessage | null,
  /** What our own cat did, the moment it is predicted. */
  onDid: null as ((did: number) => void) | null,
  /** The server does not know what we are holding (a new connection): say so again. */
  resend: false,
};
export const pred = new Predictor(TOWER, (did) => live.onDid?.(did));

/** The sim time of a snapshot that would arrive right now: what the predictor stamps and draws against. null before the first. */
export const edgeNow = (now: number): number | null => live.buffer.simTime(now);

export function clearLive(): void {
  live.buffer.clear();
  live.snap = null;
  live.resend = true;
  pred.reset();
}

export function onSnap(msg: SnapMessage): void {
  live.snap = msg;
  live.buffer.push(msg, performance.now());
  // (after a stall several arrive together: the predictor keeps only the newest)
  pred.jitterMs = live.buffer.jitterMs;
  pred.onSnapshot(msg);
}

/** Everybody between the two snapshots that bracket the render time, and the tick that is. */
export function viewNow(now: number): View | null {
  const br = live.buffer.bracket(now);
  if (!br) return null;
  const { a, b, alpha } = br;
  const was = new Map(a.cats.map((c) => [c[0], c]));
  const span = Math.max(1, b.simTimeMs - a.simTimeMs) / 1000;
  const cats = b.cats.map((q): CatView => {
    const p = was.get(q[0]) ?? q;
    const far = Math.hypot(p[1] - q[1], p[2] - q[2]) > 220; // (it was put there)
    return { id: q[0], x: far ? q[1] : lerp(p[1], q[1], alpha), y: far ? q[2] : lerp(p[2], q[2], alpha), vy: far ? 0 : (q[2] - p[2]) / span, left: (q[3] & C_LEFT) !== 0, run: (q[3] & C_RUN) !== 0, away: (q[3] & C_AWAY) !== 0, on: q[4] };
  });
  return { tick: lerp(a.simTimeMs, b.simTimeMs, alpha) / TICK_MS, cats };
}
