import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { stampOf } from '@tggame/base/shared/stamp';
import { PretendLine } from '@tggame/base/testing/line';
import { seat } from '@tggame/base/testing/party';
import { Predictor, type Drawn } from '../client/src/predict';
import { Game } from '../server/src/game';
import { CAGE_MS, COUNTDOWN_MS, HEARTBEAT_MS, TICK_MS } from '../shared/src/constants';
import { houseOf } from '../shared/src/houses';
import { cmdOf, type CmdMessage, type SnapMessage } from '../shared/src/protocol';
import { DID_BONK, DID_DROP, DID_GRAB, DID_PLACE, lightAt, vacAt, type Cmd } from '../shared/src/sim';
import type { Fx } from '../shared/src/types';
import { put, seeded } from './helpers';

type Stick = { x: number; y: number };
const STILL: Stick = { x: 0, y: 0 };

/**
 * A real `Game` and a `Predictor` with base's pretend line between them. One `frame()` is a
 * sixtieth of a second for both ends. Three people, so that no bot does anything; we are the
 * first, and the other two do only what the test says.
 */
function rig(o: { lagMs: number; jitterMs?: number; seed?: number; night?: number; stalls?: [number, number][] }) {
  const seed = o.seed ?? 3;
  const g = new Game(seeded(seed));
  const { ids } = seat(g, 3);
  g.start(ids[0]);
  if (o.night) (g as unknown as { begin(n: number): void }).begin(o.night);
  const w = g.world!;
  const me = ids[0];
  const line = new PretendLine<CmdMessage, SnapMessage>({ lagMs: o.lagMs, jitterMs: o.jitterMs, seed: seed + 100 });
  for (const [a, b] of o.stalls ?? []) line.stall(a, b);
  let did = 0;
  const pred = new Predictor((d) => (did |= d));
  pred.reset(houseOf(o.night ?? 1, false));
  pred.seedLead(line.rttMs, 0);
  const buffer = new SnapshotBuffer<SnapMessage>();
  const fx: Fx[] = [];
  let stick: Stick = STILL;
  let sentAt = -1e9;
  let last: Drawn | null = null;
  /** The tick the others are drawn at, on our screen, and the light as it is there. */
  let seen = 0;
  let stir = -1;

  const sendCmd = (cmd: Cmd, edge: number): void => {
    const { k, ...rest } = cmd;
    line.up({ type: k, ...rest, ...pred.press(cmd, edge), v: Math.max(0, Math.floor(seen)) } as CmdMessage);
  };
  const frame = (want: Stick = stick, acts: Cmd[] = []): Drawn | null => {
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
      const br = buffer.bracket(now)!;
      seen = (br.a.simTimeMs + (br.b.simTimeMs - br.a.simTimeMs) * br.alpha) / TICK_MS;
      stir = br.a.stir < 0 ? -1 : br.a.stir + (seen - br.a.k) * TICK_MS;
      if (want.x !== stick.x || want.y !== stick.y || now - sentAt >= HEARTBEAT_MS) {
        [stick, sentAt] = [want, now];
        sendCmd({ k: 'in', ...want }, edge);
      }
      for (const a of acts) sendCmd(a, edge);
      drawn = pred.advance(edge, now);
      if (drawn) last = drawn;
    }
    for (const m of line.arrivedUp()) g.command(me, cmdOf(m), stampOf(m), m.v);
    g.step(TICK_MS);
    if (g.tick % 2 === 0 && g.live) {
      const fr = g.frame();
      const snap = fr && g.snapFor(me, fr);
      if (snap) line.down(snap);
    }
    line.tick();
    return drawn;
  };
  const run = (ms: number, want: Stick = stick): void => {
    for (let t = 0; t < ms - 1e-6; t += TICK_MS) frame(want);
  };
  return { g, w, me, ids, line, pred, fx, frame, run, get did() { return did; }, get last() { return last; }, get stir() { return stir; } };
}
type Rig = ReturnType<typeof rig>;
const LINE = { lagMs: 125, jitterMs: 20 };

/** Run about, into the walls and the furniture, with no two turns alike. */
function scurry(r: Rig, loops: number): void {
  for (let i = 0; i < loops; i++) {
    r.run(350, { x: 1, y: 0 });
    r.run(420, { x: -0.6, y: -0.8 });
    r.run(150, STILL);
    r.run(500, { x: 0.3, y: 0.95 });
    r.run(280, { x: -0.5, y: 0 });
  }
}

describe('our own mouse, with nothing in its hands', () => {
  it.each([0, 60, 125, 180])('is never put right on a steady line of %i ms', (lagMs) => {
    const r = rig({ lagMs, jitterMs: lagMs ? 20 : 0 });
    r.run(COUNTDOWN_MS + 400, STILL);
    scurry(r, 6);
    expect(r.pred.net).toMatchObject({ corrections: 0, cuts: 0 });
    expect(r.pred.late).toBe(0);
    r.run(600, STILL);
    const m = r.w.mice.get(r.me)!;
    expect(Math.hypot(r.last!.x - m.x, r.last!.y - m.y)).toBeLessThan(0.1);
  });
  it('is still a mouse past the point where base stops guessing (half a second there and back)', () => {
    const r = rig({ lagMs: 250, jitterMs: 20 });
    r.run(COUNTDOWN_MS + 400, STILL);
    scurry(r, 4);
    expect(r.pred.net).toMatchObject({ cuts: 0, big: 0 });
  });
  it('is where it was asked to be at once, not a round trip later', () => {
    const r = rig(LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    const from = r.last!.x;
    // (the lead is a round trip; what is pressed shows when the drawn tick gets there, which is now)
    r.run(100, { x: 1, y: 0 });
    expect(r.last!.x - from).toBeGreaterThan(12);
  });
  it('is not cut by stalls', () => {
    const stalls: [number, number][] = [];
    for (let t = 6000; t < 24_000; t += 4000) stalls.push([t, t + 300]);
    const r = rig({ ...LINE, stalls });
    r.run(COUNTDOWN_MS + 400, STILL);
    scurry(r, 9);
    expect(r.pred.net.cuts).toBe(0);
    expect(r.pred.net.worst).toBeLessThan(90);
  });
  it('is bowled over by the vacuum when its own screen says so, and nothing is put right', () => {
    const r = rig({ ...LINE, night: 3 });
    r.run(COUNTDOWN_MS + 400, STILL);
    const v = vacAt(r.w.house, r.g.tick + 180)!;
    put(r.w, r.me, v.x, v.y);
    r.run(400, STILL);
    const was = r.pred.net.corrections; // (the test itself put the mouse there)
    r.run(5000, STILL);
    expect(r.did & DID_BONK).toBeTruthy();
    expect(r.fx.some((e) => e[0] === 'n' && e[1] === 'bonk')).toBe(true);
    expect(r.pred.net.corrections).toBe(was);
  });
});

describe('carrying something alone', () => {
  it('is picked up, carried, put down and put in its place with nothing put right', () => {
    const r = rig(LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    const i = r.w.items.findIndex((x) => x.kind === 'cushion');
    const it = r.w.items[i];
    const s = r.w.house.slots.find((x) => x.id === 'soft')!;
    put(r.w, r.me, it.x - 50, it.y);
    r.run(500, STILL);
    const was = r.pred.net.corrections;
    r.frame(STILL, [{ k: 'grab', i }]);
    r.run(100, STILL);
    expect(r.last!.hold).toBe(i);
    expect(r.did & DID_GRAB).toBeTruthy();
    r.run(300, { x: -1, y: 0 });
    r.frame(STILL, [{ k: 'drop' }]);
    r.run(500, STILL);
    expect(r.did & DID_DROP).toBeTruthy();
    r.frame(STILL, [{ k: 'grab', i }]);
    r.run(300, STILL);
    const d = Math.hypot(s.x - it.x, s.y - it.y);
    r.run(6000, { x: (s.x - it.x) / d, y: (s.y - it.y) / d });
    expect(it.slot).toBeGreaterThanOrEqual(0);
    expect(r.did & DID_PLACE).toBeTruthy();
    expect(r.pred.net.corrections).toBe(was);
  });
  it('with others, only what they do next can be wrong, and it is counted apart', () => {
    const r = rig(LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    const i = r.w.items.findIndex((x) => x.kind === 'stool');
    const it = r.w.items[i];
    [r.me, r.ids[1]].forEach((id, n) => put(r.w, id, it.x - 45, it.y + n * 20));
    r.g.command(r.ids[1], { k: 'grab', i });
    r.run(500, STILL);
    const { corrections, cuts } = r.pred.net; // (the test itself put the mouse there)
    r.frame(STILL, [{ k: 'grab', i }]);
    r.run(600, STILL);
    for (const [x, y] of [[-1, 0], [0, -1], [-1, 0]]) {
      r.g.command(r.ids[1], { k: 'in', x, y });
      r.run(700, { x: -1, y: 0 });
    }
    expect(r.pred.net.shared).toBeGreaterThan(0);
    expect(r.pred.net).toMatchObject({ corrections, cuts, big: 0 });
  });
});

describe('the landing light, a round trip away', () => {
  /** Run about until the light comes on *on our own screen*, then stop this long after. */
  function freeze(afterMs: number): Rig {
    const r = rig(LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    for (const id of r.ids.slice(1)) put(r.w, id, 1300, 900); // (or they would let us out)
    let t = 0;
    let on = -1;
    while (t < 32_000 && (on < 0 || t - on < afterMs)) {
      r.frame({ x: t % 1000 < 500 ? 0.5 : -0.5, y: 0 });
      t += TICK_MS;
      if (on < 0 && lightAt(r.stir) === 'on') on = t;
    }
    expect(on).toBeGreaterThan(0);
    r.run(3500, STILL);
    return r;
  }
  const caught = (r: Rig): boolean => r.fx.some((e) => e[0] === 'n' && e[1] === 'spotted' && e[4] === r.me);
  it('does not catch us when we stopped in time on our own screen', () => expect(caught(freeze(150))).toBe(false));
  it('does when we did not', () => expect(caught(freeze(900))).toBe(true));
  it('and the cage, and being let out of it, are news and not wrong guesses', () => {
    const r = freeze(900);
    const m = r.w.mice.get(r.me)!;
    expect(m.cage).toBeGreaterThan(0);
    expect(r.last!.cage).toBeGreaterThan(0);
    expect(Math.hypot(r.last!.x + r.last!.errX - m.x, r.last!.y + r.last!.errY - m.y)).toBeLessThan(1);
    put(r.w, r.ids[1], m.x + 30, m.y);
    r.run(1500, { x: 0.6, y: 0 });
    expect(r.fx.some((e) => e[0] === 'f' && e[1] === r.me)).toBe(true);
    expect(r.last!.cage).toBe(0);
    expect(r.pred.net).toMatchObject({ corrections: 0, cuts: 0 });
  });
  it('the cage opens by itself on the tick we thought it would', () => {
    const r = freeze(900);
    r.run(CAGE_MS + 2000, { x: 0.6, y: 0 });
    expect(r.last!.cage).toBe(0);
    expect(r.pred.net).toMatchObject({ corrections: 0, cuts: 0 });
  });
});
