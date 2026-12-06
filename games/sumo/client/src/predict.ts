/**
 * Where the server will have our body once everything we have sent has reached it.
 *
 * A snapshot shows the body as it was a trip ago, heading for an aim point that was already a
 * trip old when the server got it: a whole round trip behind the finger. Leaning the drawn body
 * toward that snapshot drags it back wherever the line is slow. Instead the body is carried
 * forward from the snapshot through the aims and dashes sent since, each for as long as the
 * server will have followed it, with the very rules the server moves it by.
 */
import { TICK_MS } from '../../shared/src/constants';
import { applyDash, dashMult, stepBody, type BodyState } from '../../shared/src/sim';

/** Something sent to the server: an aim point, and whether a dash went with it. */
export type SentEvent = { at: number; x: number; y: number; dash: boolean };

/** Never carry a body forward by more than this: beyond it the line is too poor to guess across. */
const MAX_AHEAD_MS = 600;
/** How long sent events are kept. */
const KEEP_MS = 1500;

/** Note an event as sent, and forget the ones too old to matter (bar the one still in force then). */
export function noteEvent(events: SentEvent[], ev: SentEvent): void {
  events.push(ev);
  while (events.length > 1 && events[1].at <= ev.at - KEEP_MS) events.shift();
}

/**
 * @param snap where the newest snapshot has the body, and how it was moving
 * @param snapAt when that snapshot arrived (local clock, ms)
 * @param rttMs the round trip to the server
 * @param events what was sent, oldest first
 * @param now the local clock right now (ms)
 */
export function predictBody(
  snap: { x: number; y: number; vx: number; vy: number; flags: number },
  snapAt: number,
  rttMs: number,
  events: readonly SentEvent[],
  now: number,
): BodyState {
  const m: BodyState = { x: snap.x, y: snap.y, vx: snap.vx, vy: snap.vy, ax: snap.x, ay: snap.y };
  if (!events.length) return m;
  // the snapshot knows of everything we sent up to a round trip (and a tick) before it arrived
  let t = Math.max(snapAt - rttMs - TICK_MS, now - MAX_AHEAD_MS);
  let i = 0;
  while (i + 1 < events.length && events[i + 1].at <= t) i++;
  while (t < now) {
    const until = i + 1 < events.length ? Math.min(now, events[i + 1].at) : now;
    m.ax = events[i].x;
    m.ay = events[i].y;
    if (events[i].dash) applyDash(m, dashMult(snap.flags));
    while (t < until) {
      const step = Math.min(TICK_MS, until - t);
      stepBody(m, snap.flags, step / 1000);
      t += step;
    }
    i++;
  }
  return m;
}
