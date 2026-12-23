import { describe, expect, it } from 'vitest';
import { Predictor, type Frame } from '../client/src/predict';
import { Game } from '../server/src/game';
import { COUNTDOWN_MS, PACE_SPEED, TICK_MS } from '../shared/src/constants';
import type { ClientMessage, ServerMessage } from '../shared/src/protocol';
import { PretendLine } from '@tggame/base/testing/line';
import { seat } from '@tggame/base/testing/party';
import { line, place, seeded } from './helpers';
import { FLAG_BRAKE, FLAG_BUST } from '../shared/src/constants';

const V = PACE_SPEED.normal;

type Leg = { cells: number; d: number };
/** A spiral inward from the top left: the cells ridden before each turn, and the way it turns. */
const SPIRAL: Leg[] = [
  { cells: 30, d: 1 }, { cells: 20, d: 2 }, { cells: 24, d: 3 }, { cells: 14, d: 0 }, { cells: 18, d: 1 }, { cells: 8, d: 2 }, { cells: 12, d: 3 }, { cells: 4, d: 0 },
];
/** The other rider's way round the rest of the floor. */
const LOOP: Leg[] = [{ cells: 25, d: 1 }, { cells: 10, d: 2 }, { cells: 60, d: 3 }, { cells: 8, d: 0 }, { cells: 30, d: 1 }];

type Opts = {
  /** One way, in ms, and how much more each message may take. */
  lagMs: number;
  jitterMs?: number;
  /** Everything due in this stretch (ms of riding) arrives together at its end. */
  stall?: [from: number, to: number];
  /** The other rider steers (or rides straight into the wall). */
  rival?: boolean;
  seed?: number;
};

/**
 * A real `Game` and a `Predictor` with base's pretend line between them. One `frame()` is a
 * sixtieth of a second for both ends.
 */
function rig(o: Opts) {
  const g = new Game(seeded(o.seed ?? 3));
  const { ids } = seat(g, 2);
  const [a, b] = ids;
  g.start(a);
  const w = g.world!;
  for (const k of w.bikes) w.occ[k.y * w.w + k.x] = 0;
  place(w, a, 6, 6, 0);
  place(w, b, 40, 30, 0);
  const pred = new Predictor();
  pred.selfId = a;
  const line = new PretendLine<ClientMessage, ServerMessage>({ lagMs: o.lagMs, jitterMs: o.jitterMs, seed: (o.seed ?? 3) + 100 });
  const rtt = line.rttMs;
  g.notePing(a, rtt);
  let rideFrom = -1;
  /** Path ridden (cells) by the server's bike at each tick's sim time. */
  const truth = new Map<number, number>();
  const frames: { f: Frame; path: number; now: number }[] = [];
  let sentArena = -1;
  let nextA = 0;
  let turnAtA = SPIRAL[0].cells;
  let nextB = 0;
  let turnAtB = LOOP[0].cells;
  let worstMiss = 0;

  const frame = (steer = true): Frame | null => {
    // ---- the client's sixtieth
    const now = line.now;
    for (const msg of line.arrivedDown()) {
      if (msg.type === 'arena') pred.onArena(msg);
      else if (msg.type === 'snap') pred.onSnap(msg, now);
    }
    let f = pred.frame(now, rtt);
    const own = pred.own;
    if (steer && own && nextA < SPIRAL.length && own.odo >= turnAtA - 1) {
      const t = pred.turn(SPIRAL[nextA].d, now, rtt);
      if (t) {
        line.up(t);
        nextA++;
        turnAtA += SPIRAL[nextA]?.cells ?? 0;
        f = pred.frame(now, rtt);
      }
    }
    if (f?.me && pred.own) {
      const path = pred.own.odo + Math.min(1, pred.own.p);
      frames.push({ f, path, now });
      // the server's bike at that same sim time, once it has got there
      const tick = f.tipMs / TICK_MS;
      const t0 = truth.get(Math.floor(tick));
      const t1 = truth.get(Math.floor(tick) + 1);
      if (t0 !== undefined && t1 !== undefined) worstMiss = Math.max(worstMiss, Math.abs(path - (t0 + (t1 - t0) * (tick - Math.floor(tick)))));
    }
    // ---- the server's
    for (const m of line.arrivedUp()) {
      if (m.type === 'turn') g.turn(a, m.d, m.at, m.seq, m.t);
      else if (m.type === 'bust') g.bust(a, m.t);
      else if (m.type === 'brake') g.brake(a, m.on, m.t, m.seq);
    }
    const rb = w.bike(b)!;
    if (o.rival !== false && rb.alive && nextB < LOOP.length && rb.odo >= turnAtB - 1 && rb.queue.length === 0) {
      w.turn(b, LOOP[nextB].d);
      nextB++;
      turnAtB += LOOP[nextB]?.cells ?? 0;
    }
    const before = g.tick;
    g.step(TICK_MS);
    if (g.phase === 'play' && rideFrom < 0) {
      rideFrom = now;
      if (o.stall) line.stall(rideFrom + o.stall[0], rideFrom + o.stall[1]);
    }
    const mine = w.bike(a)!;
    truth.set(Math.round(g.simTimeMs / TICK_MS), mine.odo + mine.p);
    if (g.tick !== before && g.tick % 2 === 0 && g.live) {
      const you = g.youFor(a);
      const snap = { ...(you ? { you } : {}), ...g.snapshot()! };
      if (sentArena !== g.roundSeq) {
        sentArena = g.roundSeq;
        line.down(g.arenaMessage()!, snap);
      } else line.down(snap);
    }
    line.tick();
    return f;
  };
  /** Press a turn right now, whatever the plan says. */
  const turnNow = (d: number): void => {
    const t = pred.turn(d, line.now, rtt);
    if (t) line.up(t);
  };
  const bustNow = (): void => {
    const m = pred.bust(line.now, rtt);
    if (m) line.up(m);
  };
  const brakeNow = (on: boolean): void => {
    const m = pred.brake(on, line.now, rtt);
    if (m) line.up(m);
  };
  const run = (ms: number, steer = true): void => {
    for (let t = 0; t < ms; t += TICK_MS) frame(steer);
  };
  /** The server's sim clock is at this many ticks when the truth is compared. */
  return { g, w, a, b, pred, frame, run, turnNow, bustNow, brakeNow, frames, worstMiss: () => worstMiss, now: () => line.now };
}

describe('our own bike, ridden ahead of a server a trip away', () => {
  it('is never put back on a steady line, and is drawn where the server will have it', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(COUNTDOWN_MS + 9000);
    const bike = r.w.bike(r.a)!;
    expect(bike.alive).toBe(true);
    expect(bike.turns).toBe(SPIRAL.length);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss()).toBeLessThan(0.05);
    expect(r.frames.length).toBeGreaterThan(400);
    // and it rides about a round trip ahead of the snapshots
    expect(r.pred.leadMs).toBeGreaterThan(270);
    expect(r.pred.leadMs).toBeLessThan(380);
  });

  it('turns in the very cells the server does', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(COUNTDOWN_MS + 9000);
    const f = r.frames[r.frames.length - 1].f;
    const drawn = [...f.me!.pts, ...f.me!.more];
    const real = r.w.bike(r.a)!.pts;
    // the server is a little behind: its corners are the first of ours
    expect(drawn.slice(0, real.length)).toEqual(real);
    expect(drawn.length).toBe(2 + 2 * SPIRAL.length);
  });

  it('next to the server does the same with almost no lead', () => {
    const r = rig({ lagMs: 8 });
    r.run(COUNTDOWN_MS + 9000);
    expect(r.w.bike(r.a)!.turns).toBe(SPIRAL.length);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss()).toBeLessThan(0.05);
    expect(r.pred.leadMs).toBeLessThan(80);
  });

  it('sets off on its own clock, without a lurch', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(COUNTDOWN_MS + 1500, false);
    const go = r.g.snapshot()!.simTimeMs; // long past: only to know the sim clock runs
    expect(go).toBeGreaterThan(COUNTDOWN_MS);
    let moved = 0;
    for (let i = 1; i < r.frames.length; i++) {
      const step = r.frames[i].path - r.frames[i - 1].path;
      const dt = (r.frames[i].now - r.frames[i - 1].now) / 1000;
      // never faster than the pace allows (the clock may lean a tenth), never backwards
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(V * dt * 1.15 + 0.01);
      if (step > 0) moved++;
    }
    expect(moved).toBeGreaterThan(60);
    expect(r.pred.net.corrections).toBe(0);
  });

  it('rides on through a stall, and takes only the newest of what then arrives together', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, stall: [1000, 1300] });
    r.run(COUNTDOWN_MS + 3500, false);
    // straight on the whole time: 15 cells a second, stall or not
    for (let i = 1; i < r.frames.length; i++) expect(r.frames[i].path - r.frames[i - 1].path).toBeLessThan(0.4);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss()).toBeLessThan(0.3);
  });

  it('turns where it was turned even when the turn sat in a stall', () => {
    // the first turn is made about 1.9 s in, and gets stuck on its way
    const r = rig({ lagMs: 125, jitterMs: 20, stall: [1900, 2200] });
    r.run(COUNTDOWN_MS + 9000);
    const bike = r.w.bike(r.a)!;
    expect(bike.alive).toBe(true);
    expect(bike.pts.slice(0, 8)).toEqual([6, 6, 36, 6, 36, 26, 12, 26]);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.pred.net.late).toBeGreaterThan(0);
  });

  it('stands at a wall it meets, and a turn made there saves it without a correction', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    const bike = r.w.bike(r.a)!;
    r.run(COUNTDOWN_MS, false);
    let f: Frame | null = null;
    for (let i = 0; i < 600 && !f?.me?.held; i++) f = r.frame(false);
    expect(f!.me!.held).toBe(true);
    for (let i = 0; i < 6; i++) f = r.frame(false); // a tenth of a second to notice
    expect(f!.me!.held).toBe(true);
    r.turnNow(1);
    for (let i = 0; i < 60; i++) f = r.frame(false);
    expect(bike.alive).toBe(true);
    expect(bike.dir).toBe(1);
    expect(f!.me!.held).toBe(false);
    expect(r.pred.net.corrections).toBe(0);
  });

  it('busts through a line in one go, glowing exactly as long as it works', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, rival: false });
    place(r.w, r.b, 20, 12, 1);
    r.w.bike(r.b)!.pts = [20, 0];
    line(r.w, r.b, 20, 0, 20, 12);
    r.run(COUNTDOWN_MS, false);
    while ((r.pred.own?.odo ?? 0) < 12) r.frame(false);
    r.bustNow();
    let glow = 0;
    for (let i = 0; i < 80; i++) {
      const f = r.frame(false)!;
      expect(f.me!.held).toBe(false);
      if (f.me!.flags & FLAG_BUST) glow++;
    }
    expect(r.w.bike(r.a)!.x).toBeGreaterThan(21);
    expect(glow * TICK_MS).toBeGreaterThan(660);
    expect(glow * TICK_MS).toBeLessThan(740);
    expect(r.pred.net.corrections).toBe(0);
  });

  it('brakes at once, and where the server will brake, also in a short tap', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(COUNTDOWN_MS + 700, false);
    const pace = (): number => {
      const [p, q] = r.frames.slice(-2);
      return (q.path - p.path) / ((q.now - p.now) / 1000);
    };
    r.brakeNow(true);
    let f = r.frame(false)!;
    f = r.frame(false)!;
    expect(f.me!.flags & FLAG_BRAKE).toBe(FLAG_BRAKE);
    // long before the server has heard of it
    for (let i = 0; i < 12; i++) r.frame(false);
    expect(pace()).toBeLessThan(V * 0.6);
    for (let i = 0; i < 12; i++) r.frame(false);
    r.brakeNow(false);
    r.brakeNow(false);
    r.run(800, false);
    for (let tap = 0; tap < 3; tap++) {
      r.brakeNow(true);
      for (let i = 0; i < 4; i++) r.frame(false);
      r.brakeNow(false);
      r.run(150, false);
    }
    r.run(500, false);
    const bike = r.w.bike(r.a)!;
    expect(bike.alive).toBe(true);
    expect(bike.energy).toBeLessThan(0.8);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss()).toBeLessThan(0.1);
  });

  it('brakes where it was braked even when the press, or the release, sat in a stall', () => {
    for (const stall of [[950, 1250], [1100, 1400], [1250, 1550]] as [number, number][]) {
      const r = rig({ lagMs: 125, jitterMs: 20, stall });
      r.run(COUNTDOWN_MS + 1000, false);
      r.brakeNow(true);
      r.run(350, false);
      r.brakeNow(false);
      r.run(900, false);
      expect(r.w.bike(r.a)!.alive).toBe(true);
      expect(r.w.bike(r.a)!.energy).toBeLessThan(0.95);
      expect(r.pred.net.corrections, `stall at ${stall[0]}`).toBeLessThanOrEqual(1);
      expect(r.pred.net.worstCells).toBeLessThan(0.5);
    }
  });

  it('brakes from the first tick when it was held while the bikes stood', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(COUNTDOWN_MS - 1000, false);
    r.brakeNow(true);
    r.run(1500, false);
    expect(r.w.bike(r.a)!.braking).toBe(true);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss()).toBeLessThan(0.1);
  });

  it('knows which way is back, whatever turn is booked', () => {
    const r = rig({ lagMs: 125 });
    r.run(COUNTDOWN_MS + 500, false);
    expect([0, 1, 2, 3].filter((d) => r.pred.isBack(d))).toEqual([2]);
    r.turnNow(1);
    expect([0, 1, 2, 3].filter((d) => r.pred.isBack(d))).toEqual([3]);
  });

  it('stays where it was drawn when the round is decided', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, rival: false });
    // the other rider rides into the wall; ours circles on
    r.run(COUNTDOWN_MS + 1000);
    let f: Frame | null = null;
    for (let i = 0; i < 400 && r.w.bike(r.b)!.alive; i++) f = r.frame();
    expect(r.w.bike(r.b)!.alive).toBe(false);
    for (let i = 0; i < 20; i++) f = r.frame();
    const before = r.frames[r.frames.length - 30];
    const [x, y] = [f!.me!.x, f!.me!.y];
    for (let i = 0; i < 30; i++) f = r.frame();
    expect([f!.me!.x, f!.me!.y]).toEqual([x, y]);
    // it stopped ahead of where it was a moment before the end, not behind it
    expect(r.frames[r.frames.length - 1].path).toBeGreaterThanOrEqual(before.path);
    expect(f!.bikes.map((k) => k.id)).toEqual([r.a]);
  });
});

describe('the other riders', () => {
  it('are drawn where they are known to be, with the way ahead of them laid out to our own time', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(COUNTDOWN_MS + 1000);
    const f = r.frame()!;
    const rival = f.bikes.find((k) => k.id === r.b)!;
    expect(rival.mine).toBe(false);
    expect(rival.ahead).toEqual([]);
    // about a round trip of riding lies between the bike and the far end
    const stretch = Math.abs(rival.tipX - rival.x) + Math.abs(rival.tipY - rival.y);
    expect(stretch).toBeGreaterThan(V * 0.25);
    expect(stretch).toBeLessThan(V * 0.42);
    expect(f.tipMs - f.edgeMs).toBeCloseTo(r.pred.leadMs, -1);
  });
});
