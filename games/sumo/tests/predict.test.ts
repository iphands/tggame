import { describe, expect, it } from 'vitest';
import { TICK_MS } from '../shared/src/constants';
import { stepBody } from '../shared/src/sim';
import { noteEvent, predictBody, type SentEvent } from '../client/src/predict';

/**
 * A server a one-way trip of `lag` ms away: it moves the body every tick toward the newest aim
 * that has reached it, and its snapshots take as long to come back.
 */
function line(lag: number, script: (t: number) => { x: number; y: number }, endMs: number) {
  const body = { x: 600, y: 600, vx: 0, vy: 0, ax: 600, ay: 600 };
  const events: SentEvent[] = [];
  const snaps: { at: number; x: number; y: number; vx: number; vy: number }[] = []; // `at` = when it reaches the client
  let sentAt = -Infinity;
  for (let t = 0; t <= endMs; t += TICK_MS) {
    if (t - sentAt >= 33) {
      noteEvent(events, { at: t, ...script(t), dash: false });
      sentAt = t;
    }
    for (const e of events) if (e.at + lag <= t) (body.ax = e.x), (body.ay = e.y);
    stepBody(body, 0, TICK_MS / 1000);
    snaps.push({ at: t + lag, x: body.x, y: body.y, vx: body.vx, vy: body.vy });
  }
  return { events, snaps, body };
}

describe('carrying our body forward from a snapshot', () => {
  it('with nothing sent, the body is where the snapshot has it', () => {
    expect(predictBody({ x: 5, y: 6, vx: 0, vy: 0, flags: 0 }, 100, 250, [], 200)).toMatchObject({ x: 5, y: 6 });
  });

  it('lands where the server ends up, a quarter of a second of line away', () => {
    const lag = 125;
    // a finger sweeping in a circle: the aim never rests
    const script = (t: number) => ({ x: 600 + 300 * Math.cos(t / 400), y: 600 + 300 * Math.sin(t / 400) });
    const now = 3000;
    const { events, snaps } = line(lag, script, now + lag + 100);
    const seen = snaps.filter((s) => s.at <= now).pop()!;
    const guess = predictBody({ ...seen, flags: 0 }, seen.at, 2 * lag, events.filter((e) => e.at <= now), now);
    // the truth: the server's body once everything sent by `now` has arrived
    const truth = snaps.find((s) => s.at - lag >= now + lag)!;
    expect(Math.hypot(guess.x - truth.x, guess.y - truth.y)).toBeLessThan(12);
    // the stale snapshot itself is far behind that
    expect(Math.hypot(seen.x - truth.x, seen.y - truth.y)).toBeGreaterThan(60);
  });

  it('carries a dash forward', () => {
    // a dash sent a moment ago, towards the aim it still has
    const events: SentEvent[] = [{ at: 0, x: 700, y: 600, dash: true }];
    const p = predictBody({ x: 600, y: 600, vx: 0, vy: 0, flags: 0 }, 0, 0, events, 120);
    // the lunge pushed it towards the aim, and it kept moving there
    expect(p.x).toBeGreaterThan(600);
    expect(p.vx).toBeGreaterThan(0);
  });

  it('does not run away on a hopeless line', () => {
    const events: SentEvent[] = [{ at: 0, x: 2000, y: 600, dash: false }];
    const p = predictBody({ x: 0, y: 600, vx: 0, vy: 0, flags: 0 }, 100_000, 90_000, events, 100_000);
    // however old the line is, it is only carried forward by the cap
    expect(p.x).toBeLessThan(300);
  });

  it('keeps the aim still in force when forgetting old ones', () => {
    const events: SentEvent[] = [];
    noteEvent(events, { at: 0, x: 1, y: 1, dash: false });
    noteEvent(events, { at: 5000, x: 2, y: 2, dash: false });
    noteEvent(events, { at: 5033, x: 3, y: 3, dash: false });
    expect(events.map((e) => e.x)).toEqual([1, 2, 3].slice(-events.length));
    expect(events.length).toBeLessThanOrEqual(3);
    noteEvent(events, { at: 9000, x: 4, y: 4, dash: false });
    expect(events[0].x).toBe(3);
  });
});
