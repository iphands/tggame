import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { stampOf } from '@tggame/base/shared/stamp';
import { PretendLine } from '@tggame/base/testing/line';
import { seat } from '@tggame/base/testing/party';
import { Predictor, type Did, type Drawn } from '../client/src/predict';
import { Game } from '../server/src/game';
import { BODY_R, COUNTDOWN_MS, HEARTBEAT_MS, SCOOP_MS, TICK_MS } from '../shared/src/constants';
import { DID_THROW, type Cmd } from '../shared/src/sim';
import type { ClientMessage, SnapMessage } from '../shared/src/protocol';
import type { Fx } from '../shared/src/types';
import { seeded } from './helpers';

type Stick = { x: number; y: number };
const STILL: Stick = { x: 0, y: 0 };

type Opts = { lagMs: number; jitterMs?: number; seed?: number; stalls?: [number, number][] };

/** What `index.ts` does with a message: the same commands, stamped. */
function dispatch(g: Game, id: string, m: ClientMessage): void {
  const stamp = stampOf(m as { seq?: number; tick?: number });
  if (m.type === 'in' || m.type === 'throw') g.command(id, { k: m.type, x: m.x, y: m.y }, stamp);
  else if (m.type === 'dive' || m.type === 'catch' || m.type === 'wind') g.command(id, { k: m.type }, stamp);
}

/**
 * A real `Game` and a `Predictor` with base's pretend line between them. One `frame()` is a
 * sixtieth of a second for both ends. We are team 0; the other side is one player who stands
 * still unless the test moves them by hand.
 */
function rig(o: Opts) {
  const g = new Game(seeded(o.seed ?? 3));
  const { ids } = seat(g, 2);
  g.start(ids[0]);
  const [me, foe] = ids;
  const w = g.world!;
  const body = w.body(me)!;
  const line = new PretendLine<ClientMessage, SnapMessage>({ lagMs: o.lagMs, jitterMs: o.jitterMs, seed: (o.seed ?? 3) + 100 });
  for (const [a, b] of o.stalls ?? []) line.stall(a, b);
  const dids: Did[] = [];
  const pred = new Predictor((d) => dids.push(d));
  pred.seedLead(line.rttMs, 0);
  const buffer = new SnapshotBuffer<SnapMessage>();
  const truth = new Map<number, { x: number; y: number }>();
  const frames: Drawn[] = [];
  const fx: Fx[] = [];
  let stick: Stick = STILL;
  let sentAt = -1e9;
  let last: Drawn | null = null;

  const send = (cmd: Cmd, edge: number): void => {
    const stamp = pred.press(cmd, edge);
    line.up((cmd.k === 'in' || cmd.k === 'throw' ? { type: cmd.k, x: cmd.x, y: cmd.y, ...stamp } : { type: cmd.k, ...stamp }) as ClientMessage);
  };

  const frame = (want: Stick = stick, acts: Cmd[] = []): Drawn | null => {
    // ---- the client's sixtieth
    const now = line.now;
    for (const snap of line.arrivedDown()) {
      buffer.push(snap, now);
      pred.jitterMs = buffer.jitterMs;
      pred.onSnapshot(snap);
      fx.push(...snap.fx);
    }
    const edge = buffer.simTime(now);
    let drawn: Drawn | null = null;
    if (edge !== null) {
      const every = last && !last.jailed && last.live ? HEARTBEAT_MS : 1000;
      if (want.x !== stick.x || want.y !== stick.y || now - sentAt >= every) {
        stick = want;
        sentAt = now;
        send({ k: 'in', ...want }, edge);
      }
      for (const a of acts) send(a, edge);
      drawn = pred.advance(edge, now);
      if (drawn) frames.push((last = drawn));
    }
    // ---- the server's
    for (const m of line.arrivedUp()) dispatch(g, me, m);
    g.step(TICK_MS);
    truth.set(g.tick, { x: body.x, y: body.y });
    if (g.tick % 2 === 0 && g.live) {
      const f = g.frame();
      const snap = f && g.snapFor(me, f);
      if (snap) line.down(snap);
    }
    line.tick();
    return drawn;
  };
  /** `ms` of frames with this stick. */
  const run = (ms: number, want: Stick = stick): Drawn | null => {
    let d: Drawn | null = null;
    for (let t = 0; t < ms - 1e-6; t += TICK_MS) d = frame(want);
    return d;
  };
  /** The furthest our kid drawn was from where the server really had it at that moment, from frame `from` on. */
  const worstMiss = (from = 0): number => {
    let worst = 0;
    for (const d of frames.slice(from)) {
      const t0 = truth.get(Math.floor(d.tick));
      const t1 = truth.get(Math.floor(d.tick) + 1);
      if (!t0 || !t1) continue;
      const k = d.tick - Math.floor(d.tick);
      worst = Math.max(worst, Math.hypot(d.x - (t0.x + (t1.x - t0.x) * k), d.y - (t0.y + (t1.y - t0.y) * k)));
    }
    return worst;
  };
  return { g, w, me, foe, body, line, pred, dids, frames, fx, frame, run, worstMiss, get last() { return last; } };
}

type Rig = ReturnType<typeof rig>;

/** Run about our half: every way, stops, dives, packing a ball, winding up and throwing it. */
function dance(r: Rig, loops: number): void {
  for (let i = 0; i < loops; i++) {
    r.run(400, { x: 1, y: 0 });
    r.run(300, { x: 0.71, y: 0.71 });
    r.frame({ x: 0, y: -1 }, [{ k: 'dive' }]);
    r.run(250);
    r.run(SCOOP_MS + 150, STILL);
    r.frame(STILL, [{ k: 'wind' }]);
    r.run(350, { x: -1, y: 0 });
    r.frame({ x: -1, y: 0 }, [{ k: 'throw', x: 300, y: -100 }]);
    r.run(300, { x: -0.6, y: -0.8 });
    r.frame(STILL, [{ k: 'catch' }]);
    r.run(400, { x: 0, y: 1 });
    r.run(150, STILL);
  }
}

/** Past the count into the round, standing still. */
function begin(r: Rig): void {
  r.run(COUNTDOWN_MS + 400, STILL);
}

describe('our own kid, carried ahead of a server a trip away', () => {
  it('is never put right on a steady line, and is drawn where the server will have it', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    begin(r);
    dance(r, 3);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
    expect(r.frames.length).toBeGreaterThan(400);
    // and it rides about a round trip ahead of the snapshots
    expect(r.pred.leadMs).toBeGreaterThan(260);
    expect(r.pred.leadMs).toBeLessThan(420);
    expect(r.pred.late).toBe(0);
  });

  it('next to the server does the same with almost no lead', () => {
    const r = rig({ lagMs: 8 });
    begin(r);
    dance(r, 2);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
    expect(r.pred.leadMs).toBeLessThan(90);
  });

  it('is put right only a little through a stall, and never slides far', () => {
    const stalls: [number, number][] = [];
    for (let t = 6000; t < 30_000; t += 4000) stalls.push([t, t + 300]);
    const r = rig({ lagMs: 125, jitterMs: 20, stalls });
    begin(r);
    dance(r, 4);
    expect(r.pred.net.corrections).toBeLessThanOrEqual(stalls.length);
    expect(r.pred.net.worst).toBeLessThan(4 * BODY_R);
  });
});

describe('a throw', () => {
  it('leaves our hand at once, on the very flight the server gives it', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    begin(r);
    r.run(SCOOP_MS + 200, STILL);
    expect(r.last?.ball).toBe(true);
    r.frame(STILL, [{ k: 'wind' }]);
    r.run(300, { x: 0, y: 1 });
    r.frame({ x: 0, y: 1 }, [{ k: 'throw', x: 250, y: 120 }]);
    r.run(2 * TICK_MS);
    const mine = r.dids.find((d) => d.did & DID_THROW);
    expect(mine?.flight).toBeTruthy();
    // it was drawn the frame after the press, a round trip before the server's word
    r.run(400);
    const told = r.fx.find((e) => e[0] === 'b');
    expect(told).toBeTruthy();
    const [, , owner, seq, , , x1, y1, t0, t1] = told as Extract<Fx, ['b', ...unknown[]]>;
    expect(owner).toBe(r.me);
    expect(seq).toBe(mine!.seq);
    expect(t0).toBe(mine!.flight!.t0);
    expect(t1).toBe(mine!.flight!.t1);
    expect(x1).toBeCloseTo(mine!.flight!.x1, 0);
    expect(y1).toBeCloseTo(mine!.flight!.y1, 0);
  });
});

describe('a ball coming down on us', () => {
  /** The other side lobs a ball where we stand; we see it, and react `leadMs` before it lands on our own clock. */
  function incoming(o: Opts, react: (r: Rig) => void, leadMs: number) {
    const r = rig(o);
    begin(r);
    const foe = r.w.body(r.foe)!;
    foe.ball = true;
    r.g.command(r.foe, { k: 'throw', x: r.body.x, y: r.body.y });
    const ball = r.w.balls[0];
    // wait until it is that close to landing as our own screen draws it
    for (let i = 0; i < 400; i++) {
      const d = r.frame(STILL);
      if (d && r.fx.some((e) => e[0] === 'b') && (ball.t1 - d.tick) * TICK_MS <= leadMs) break;
    }
    react(r);
    r.run(1500, r.last ? undefined : STILL);
    return { r, ball };
  }

  it('is caught when CATCH was pressed in time on our screen, on a steady line', () => {
    const { r, ball } = incoming({ lagMs: 125, jitterMs: 20 }, (r) => r.frame(STILL, [{ k: 'catch' }]), 120);
    expect(r.fx.some((e) => e[0] === 'c' && e[1] === ball.id && e[2] === r.me)).toBe(true);
    expect(r.body.jailed).toBe(false);
    expect(r.w.body(r.foe)!.jailed).toBe(true);
  });

  it('is caught when CATCH was pressed in time on our screen, even when a stall holds the press back', () => {
    let pressedAt = 0;
    const { r, ball } = incoming(
      { lagMs: 125, jitterMs: 20, stalls: [[0, 0]] },
      (r) => {
        pressedAt = r.line.now;
        // the line stalls from the press on: it reaches the server late
        r.line.stall(pressedAt, pressedAt + 300);
        r.frame(STILL, [{ k: 'catch' }]);
      },
      120,
    );
    expect(pressedAt).toBeGreaterThan(0);
    expect(r.fx.some((e) => e[0] === 'c' && e[1] === ball.id && e[2] === r.me)).toBe(true);
    expect(r.body.jailed).toBe(false);
  });

  it('misses when we ran out from under it in time on our screen', () => {
    const { r, ball } = incoming({ lagMs: 125, jitterMs: 20 }, (r) => r.run(450, { x: 0, y: 1 }), 450);
    expect(r.fx.some((e) => e[0] === 'l' && e[1] === ball.id)).toBe(true);
    expect(r.body.jailed).toBe(false);
  });

  it('hits when we stood under it', () => {
    const { r, ball } = incoming({ lagMs: 125, jitterMs: 20 }, () => {}, 300);
    expect(r.fx.some((e) => e[0] === 'h' && e[1] === ball.id && e[2] === r.me)).toBe(true);
    expect(r.body.jailed).toBe(true);
  });
});
