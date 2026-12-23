import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { seat } from '@tggame/base/testing/party';
import { PretendLine } from '@tggame/base/testing/line';
import { AIM_LEASH, COUNTDOWN_MS, DASH_CD_MS, RING_R, SNAP_EVERY_TICKS, TICK_MS } from '../shared/src/constants';
import { applyDash, dashMult, stepBody } from '../shared/src/sim';
import type { BodySnap } from '../shared/src/types';
import type { ClientMessage, ServerMessage } from '../shared/src/protocol';
import { Game } from '../server/src/game';
import { noteEvent, predictBody, type SentEvent } from '../client/src/predict';
import { place, seeded } from './helpers';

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

// ---- the whole loop, on a pretend line

/** Both as in `client/src/screens/play.ts`: the jump threshold and how often an aim goes up. */
const SNAP_UNITS = 160;
const AIM_EVERY_MS = 33;

type Opts = {
  /** One way, in ms, and how much more each message may take. */
  lagMs: number;
  jitterMs?: number;
  /** Everything due in this stretch (ms of riding) arrives together at its end. */
  stall?: [number, number];
  /** The finger dashes now and then. */
  dash?: boolean;
  seed?: number;
};

/**
 * A real `Game`, base's pretend line, and the play screen's own loop on the far side: the newest
 * snapshot fed to a `SnapshotBuffer`, the body carried forward through the aims and dashes sent
 * since, the drawn body moved exactly as the server moves it. One frame is one tick for both ends,
 * on the line's clock. The rival is parked well away from where ours plays, so the only things
 * that can move ours are the messages the line carries.
 */
function rig(o: Opts) {
  const g = new Game(seeded(o.seed ?? 3));
  const { ids } = seat(g, 2);
  const [a] = ids;
  g.start(a);
  const w = g.world!;
  place(w, ids[1], 900, 600); // parked, aiming at itself: it never moves, and never meets ours
  const wire = new PretendLine<ClientMessage, ServerMessage>({ lagMs: o.lagMs, jitterMs: o.jitterMs, seed: (o.seed ?? 3) + 100 });
  const buf = new SnapshotBuffer<{ simTimeMs: number; bodies: BodySnap[] }>();
  const sentEvents: SentEvent[] = [];
  const self = { x: 0, y: 0, vx: 0, vy: 0, ready: false };
  let selfFlags = 0;
  let stampedAt = 0;
  let lastAimAt = -Infinity;
  let sentX = Infinity;
  let sentY = Infinity;
  let lastSnapTick = -Infinity;
  let nextDashAt = COUNTDOWN_MS + 1200;
  let corrections = 0;
  let fell = false;
  let grabbed = 0;
  let dashed = 0;
  /** Where the server's body was, by tick. */
  const truth = new Map<number, { x: number; y: number }>();
  /** What the forecast said, and how far the drawn body was from it. */
  const samples: { now: number; ahead: { x: number; y: number }; off: number }[] = [];

  /** The finger: a slow sweep of the left half of the ring, far from the parked rival. */
  const aimAt = (t: number): { x: number; y: number } => {
    const p = (Math.max(0, t - COUNTDOWN_MS) / 2500) * Math.PI * 2;
    return { x: 350 + 140 * Math.cos(p), y: 600 + 240 * Math.sin(p) };
  };

  /** Would a lunge from here stay off the rim? A dash carries the body ~250 units past its aim. */
  const safeDash = (m: { x: number; y: number; vx: number; vy: number }): boolean => {
    const p = { ...m };
    for (let t = 0; t < 800; t += TICK_MS) {
      stepBody(p, selfFlags, TICK_MS / 1000);
      if (Math.hypot(p.x - 600, p.y - 600) > RING_R - 30) return false;
    }
    return true;
  };

  let stallAt = 0;

  const frame = (): void => {
    const now = wire.now;
    // ---- the client's tick
    for (const msg of wire.arrivedDown()) {
      buf.push({ simTimeMs: msg.simTimeMs, bodies: msg.bodies }, now);
      stampedAt = now;
      for (const fx of msg.fx) {
        if (fx[0] === 'ko' && fx[1] === a) fell = true;
        if (fx[0] === 'grab' && fx[2] === a) grabbed++;
        if (fx[0] === 'dash' && fx[1] === a) dashed++;
      }
    }
    const latest = buf.latest?.bodies.find((x) => x[0] === a);
    if (latest) {
      const ahead = predictBody({ x: latest[1], y: latest[2], vx: latest[3], vy: latest[4], flags: latest[7] }, stampedAt, wire.rttMs, sentEvents, now);
      const off = Math.hypot(ahead.x - self.x, ahead.y - self.y);
      if (self.ready && off > SNAP_UNITS) corrections++;
      if (!self.ready || off > SNAP_UNITS) {
        self.x = ahead.x;
        self.y = ahead.y;
        self.vx = latest[3];
        self.vy = latest[4];
        if (!self.ready) {
          self.ready = true;
          sentEvents.length = 0;
        }
      }
      selfFlags = latest[7];
      // the finger, leashed to the drawn body as base's steer.ts leashes it
      let aim = aimAt(now);
      const dx = aim.x - self.x;
      const dy = aim.y - self.y;
      const d = Math.hypot(dx, dy);
      if (d > AIM_LEASH) aim = { x: self.x + (dx / d) * AIM_LEASH, y: self.y + (dy / d) * AIM_LEASH };
      // the drawn body moves exactly as the server moves it, then closes on the forecast
      const m = { x: self.x, y: self.y, vx: self.vx, vy: self.vy, ax: aim.x, ay: aim.y };
      stepBody(m, selfFlags, TICK_MS / 1000);
      self.x = m.x;
      self.y = m.y;
      self.vx = m.vx;
      self.vy = m.vy;
      const pull = Math.min(1, (TICK_MS / 1000) * 8);
      self.x += (ahead.x - self.x) * pull;
      self.y += (ahead.y - self.y) * pull;
      samples.push({ now, ahead: { x: ahead.x, y: ahead.y }, off });
      // what goes up: an aim every 33 ms or so when it moved, and a dash now and then
      if (now - lastAimAt >= AIM_EVERY_MS && (Math.abs(aim.x - sentX) > 0.5 || Math.abs(aim.y - sentY) > 0.5)) {
        lastAimAt = now;
        const x = Math.round(aim.x * 10) / 10;
        const y = Math.round(aim.y * 10) / 10;
        sentX = x;
        sentY = y;
        wire.up({ type: 'aim', x, y });
        noteEvent(sentEvents, { at: now, x, y, dash: false });
      }
      if (o.dash && g.phase === 'play' && now >= nextDashAt && latest[8] === 1) {
        const dm = { x: self.x, y: self.y, vx: self.vx, vy: self.vy, ax: aim.x, ay: aim.y };
        if (applyDash(dm, dashMult(selfFlags)) && safeDash(dm)) {
          nextDashAt = now + DASH_CD_MS;
          wire.up({ type: 'dash' });
          noteEvent(sentEvents, { at: now, x: aim.x, y: aim.y, dash: true });
        }
      }
    }
    // ---- the server's tick
    for (const m of wire.arrivedUp()) {
      if (m.type === 'aim') g.aim(a, m.x, m.y);
      else if (m.type === 'dash') g.dash(a);
    }
    g.step(TICK_MS);
    const sb = w.body(a);
    if (sb && (g.phase === 'countdown' || g.phase === 'play')) truth.set(Math.round(w.t / TICK_MS), { x: sb.x, y: sb.y });
    if (g.phase === 'play' && !stallAt) {
      stallAt = now;
      if (o.stall) wire.stall(stallAt + o.stall[0], stallAt + o.stall[1]);
    }
    if (g.live && g.tick - lastSnapTick >= SNAP_EVERY_TICKS) {
      lastSnapTick = g.tick;
      wire.down(g.snapshot()!);
    }
    wire.tick();
  };

  /** The server's body, interpolated, at line time `t`. */
  const at = (t: number): { x: number; y: number } | null => {
    const k = Math.round(t / TICK_MS);
    const p = truth.get(k);
    const q = truth.get(k + 1);
    if (!p || !q) return null;
    const f = (t - k * TICK_MS) / TICK_MS;
    return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
  };

  const run = (ms: number): void => {
    for (let t = 0; t < ms; t += TICK_MS) frame();
  };
  return { g, w, a, run, samples, at, arrivalMs: o.lagMs + (o.jitterMs ?? 0), corrections: () => corrections, fell: () => fell, grabbed: () => grabbed, dashed: () => dashed, self, wire };
}

describe('our own body, played against a real game a trip away', () => {
  const playMs = 9000;

  it('is never put back on a slow, uneven line, and the forecast lands where the server will be', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(COUNTDOWN_MS + playMs);
    expect(r.fell()).toBe(false);
    expect(r.grabbed()).toBe(0); // the seed keeps our path clear of the power-ups
    expect(r.corrections()).toBe(0);
    // every forecast against where the server will actually be: one way on, everything sent by
    // then having reached it, and a few ticks of slack for the frame the messages land on
    let worst = 0;
    for (const s of r.samples) {
      const target = s.now + r.arrivalMs + 3 * TICK_MS;
      if (s.now < COUNTDOWN_MS + 300 || target + 3 * TICK_MS > COUNTDOWN_MS + playMs) continue;
      const t = r.at(target)!;
      worst = Math.max(worst, Math.hypot(s.ahead.x - t.x, s.ahead.y - t.y));
    }
    expect(worst).toBeLessThan(45);
    // you are in the future: the drawn body is well ahead of where the server is right now
    const sb = r.w.body(r.a)!;
    expect(Math.hypot(r.self.x - sb.x, r.self.y - sb.y)).toBeGreaterThan(25);
  });

  it('is next to the server on a LAN line', () => {
    const r = rig({ lagMs: 8 });
    r.run(COUNTDOWN_MS + playMs);
    expect(r.fell()).toBe(false);
    expect(r.grabbed()).toBe(0);
    expect(r.corrections()).toBe(0);
    let worst = 0;
    for (const s of r.samples) {
      const target = s.now + r.arrivalMs + 3 * TICK_MS;
      if (s.now < COUNTDOWN_MS + 300 || target + 3 * TICK_MS > COUNTDOWN_MS + playMs) continue;
      const t = r.at(target)!;
      worst = Math.max(worst, Math.hypot(s.ahead.x - t.x, s.ahead.y - t.y));
    }
    expect(worst).toBeLessThan(15);
  });

  it('rides on through a stall, taking only the newest of what arrives together', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, stall: [800, 1100] });
    r.run(COUNTDOWN_MS + playMs);
    expect(r.fell()).toBe(false);
    expect(r.grabbed()).toBe(0);
    // a held line may put the body back a time or two; it must not run away
    expect(r.corrections()).toBeLessThanOrEqual(2);
    // and once the bunch has been taken, the forecast lands where the server will be again
    let worst = 0;
    for (const s of r.samples) {
      if (s.now < COUNTDOWN_MS + 2000 || s.now + r.arrivalMs + 6 * TICK_MS > COUNTDOWN_MS + playMs) continue;
      const t = r.at(s.now + r.arrivalMs + 3 * TICK_MS)!;
      worst = Math.max(worst, Math.hypot(s.ahead.x - t.x, s.ahead.y - t.y));
    }
    expect(worst).toBeLessThan(45);
  });

  it('carries a dash across the line, and the lunge lands where the server gives it', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, dash: true });
    r.run(COUNTDOWN_MS + 6000);
    expect(r.fell()).toBe(false);
    expect(r.dashed()).toBeGreaterThan(0); // the server really did dash
    expect(r.corrections()).toBe(0);
  });
});
