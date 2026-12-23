import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { stampOf } from '@tggame/base/shared/stamp';
import { PretendLine } from '@tggame/base/testing/line';
import { seat } from '@tggame/base/testing/party';
import { seeded } from '@tggame/base/testing/seeded';
import { Predictor, type Drawn } from '../client/src/predict';
import { Game } from '../server/src/game';
import { climb, newPlan } from '../shared/src/climb';
import { COUNTDOWN_MS, HEARTBEAT_MS, TICK_MS } from '../shared/src/constants';
import { cmdOf, type CmdMessage, type SnapMessage } from '../shared/src/protocol';
import { DID_JUMP, bitsOf, heightOf } from '../shared/src/sim';
import { build } from '../shared/src/tower';

/** A real `Game` and a real `Predictor` with base's pretend line between them. A `frame()` is a sixtieth of a second for both. */
function rig(o: { lagMs: number; jitterMs?: number; seed?: number; stalls?: [number, number][] }) {
  const g = new Game(seeded(o.seed ?? 3));
  const { ids: [me] } = seat(g, 2);
  g.start(me);
  const line = new PretendLine<CmdMessage, SnapMessage>({ lagMs: o.lagMs, jitterMs: o.jitterMs, seed: (o.seed ?? 3) + 100 });
  for (const [a, b] of o.stalls ?? []) line.stall(a, b);
  const r = { did: 0, last: null as Drawn | null, b: 0, used: 0 };
  const pred = new Predictor(build(g.tower), (d) => (r.did |= d));
  pred.seedLead(line.rttMs, 0);
  const buffer = new SnapshotBuffer<SnapMessage>();
  let sentAt = -1e9;
  const frame = (want: number, drop = false, paw = false): void => {
    const now = line.now;
    for (const s of line.arrivedDown()) {
      buffer.push(s, now);
      pred.jitterMs = buffer.jitterMs;
      pred.onSnapshot(s);
    }
    const edge = buffer.simTime(now);
    if (edge !== null) {
      if (want !== r.b || now - sentAt >= HEARTBEAT_MS) {
        [r.b, sentAt] = [want, now];
        line.up({ type: 'in', b: want, ...pred.press({ k: 'in', b: want }, edge) });
      }
      if (drop) line.up({ type: 'drop', ...pred.press({ k: 'drop' }, edge) });
      if (paw) line.up({ type: 'paw', ...pred.press({ k: 'paw' }, edge) });
      r.last = pred.advance(edge, now);
    }
    for (const m of line.arrivedUp()) g.command(me, cmdOf(m), stampOf(m));
    g.step(TICK_MS);
    if (g.tick % 2 === 0 && g.live) line.down(g.snapFor(me, g.frame()!));
    line.tick();
  };
  const run = (ms: number, want = r.b): void => {
    for (let t = 0; t < ms - 1e-6; t += TICK_MS) frame(want);
  };
  /** Climb by what our own page knows, as the lag run does. */
  const plan = newPlan();
  let pawed = -1e9;
  const up = (ms: number, paws = false): void => {
    for (let t = 0; t < ms && g.phase !== 'finale'; t += TICK_MS) {
      const { deck, cat } = pred.now;
      const on = cat && r.last && r.last.count <= 0;
      // (once, as a thumb would)
      const now = !!(on && paws && cat.item && line.now - pawed > 700);
      if (now) [pawed, r.used] = [line.now, r.used + 1];
      frame(on ? bitsOf(climb(deck, cat, plan)) : 0, false, now);
    }
  };
  return { g, me, line, pred, r, frame, run, up, cat: () => g.world!.climbers.get(me)!.cat };
}

describe('our own cat', () => {
  it.each([0, 60, 125, 180])('is never put right on a steady line of %i ms, all the way up', (lagMs) => {
    const t = rig({ lagMs, jitterMs: lagMs ? 20 : 0 });
    t.up(COUNTDOWN_MS + 75_000);
    expect(t.pred.net).toMatchObject({ corrections: 0, cuts: 0 });
    expect(t.pred.late).toBe(0);
    expect(t.g.world!.climbers.get(t.me)!.best).toBeGreaterThan(5000);
  });
  it.each([1, 2, 3, 4, 5, 6])('nor with everything that comes in a parcel, whatever the tower (seed %i)', (seed) => {
    const t = rig({ lagMs: 125, jitterMs: 20, seed });
    t.up(COUNTDOWN_MS + 3000, true);
    for (let i = 0; i < 12; i++) {
      // one thing after another, wherever it is just then
      t.cat().item ||= 1 + ((i + seed) % 5);
      t.up(5000, true);
    }
    expect(t.r.used).toBeGreaterThan(8);
    expect(t.pred.net).toMatchObject({ corrections: 0, cuts: 0 });
  });
  it('knows a boop from a wrong guess', () => {
    const t = rig({ lagMs: 125, jitterMs: 20 });
    t.up(COUNTDOWN_MS + 9000);
    const other = [...t.g.world!.climbers.values()].find((c) => c.id !== t.me)!;
    const mine = t.cat();
    mine.safe = 0;
    Object.assign(other.cat, { x: mine.x - 30, y: mine.y, face: 1, pawNext: 0, item: 0 });
    t.g.world!.command(other.id, { k: 'paw' }, true);
    expect(mine.hits).toBe(1);
    t.run(1500, 0);
    expect(t.pred.net.hits).toBeGreaterThan(0);
    expect(t.pred.net.corrections).toBe(0);
  });
  it('drops through a roof without being put right', () => {
    const t = rig({ lagMs: 125, jitterMs: 20 });
    t.up(COUNTDOWN_MS + 6000);
    const from = heightOf(t.cat());
    t.run(600, 0);
    t.frame(0, true);
    t.run(900, 0);
    expect(heightOf(t.cat())).toBeLessThan(from);
    expect(t.pred.net.corrections).toBe(0);
  });
  it('jumps at once, not a round trip later', () => {
    const t = rig({ lagMs: 125, jitterMs: 20 });
    t.run(COUNTDOWN_MS + 800, 0);
    const y = t.r.last!.y;
    t.r.did = 0;
    t.run(120, 4);
    expect(t.r.did & DID_JUMP).toBeTruthy();
    expect(y - t.r.last!.y).toBeGreaterThan(40);
  });
  it('is not cut by stalls, and is seldom put right by much', () => {
    const stalls: [number, number][] = [];
    for (let t = 6000; t < 45_000; t += 4000) stalls.push([t, t + 300]);
    const t = rig({ lagMs: 125, jitterMs: 20, stalls });
    t.up(COUNTDOWN_MS + 45_000);
    expect(t.pred.net.cuts).toBe(0);
    expect(t.pred.net.big).toBeLessThanOrEqual(stalls.length);
  });
  it('ends up where the server has it', () => {
    const t = rig({ lagMs: 125, jitterMs: 20 });
    t.up(COUNTDOWN_MS + 9000);
    t.run(1500, 0);
    const c = t.cat();
    if (!t.g.world!.deck.tower.ledges[c.platIdx].moves) expect(Math.hypot(t.r.last!.x - c.x, t.r.last!.y - c.y)).toBeLessThan(0.1);
    expect(t.pred.net.corrections).toBe(0);
  });
});
