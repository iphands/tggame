import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { stampOf } from '@tggame/base/shared/stamp';
import { PretendLine } from '@tggame/base/testing/line';
import { seat } from '@tggame/base/testing/party';
import { Predictor, type Drawn, type DrawnFlea, type DrawnPet } from '../client/src/predict';
import { Game } from '../server/src/game';
import { CAT, COUNTDOWN_MS, DOG, FLEA_R, HEARTBEAT_MS, LICK_MS, TICK_MS } from '../shared/src/constants';
import { DID_GROOM, DID_JUMP, GRASS, type Cmd } from '../shared/src/sim';
import { cmdOf, type CmdMessage, type SnapMessage } from '../shared/src/protocol';
import type { Fx } from '../shared/src/types';
import { put, seeded, stand } from './helpers';

type Stick = { x: number; y: number };
const STILL: Stick = { x: 0, y: 0 };

/**
 * A real `Game` and a `Predictor` with base's pretend line between them. One `frame()` is a
 * sixtieth of a second for both ends. Three people: the cat, the dog, and a flea; `role` is
 * which of them we are. The bots are taken out, and the other two do only what the test says.
 */
function rig(role: 'cat' | 'flea', o: { lagMs: number; jitterMs?: number; seed?: number; stalls?: [number, number][] }) {
  const seed = o.seed ?? 3;
  const g = new Game(seeded(seed));
  const { ids } = seat(g, 3);
  g.start(ids[0]);
  const w = g.world!;
  for (const p of [...g.players.values()]) if (p.bot) w.remove(p.id);
  const me = role === 'cat' ? w.pair[CAT] : ids.find((id) => !w.pair.includes(id))!;
  const line = new PretendLine<CmdMessage, SnapMessage>({ lagMs: o.lagMs, jitterMs: o.jitterMs, seed: seed + 100 });
  for (const [a, b] of o.stalls ?? []) line.stall(a, b);
  let did = 0;
  const pred = new Predictor((d) => (did |= d));
  pred.seedLead(line.rttMs, 0);
  const buffer = new SnapshotBuffer<SnapMessage>();
  const fx: Fx[] = [];
  let stick: Stick = STILL;
  let frameWas = -1;
  let sentAt = -1e9;
  let last: Drawn | null = null;
  /** The tick the others are drawn at, on our screen. */
  let seen = 0;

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
      const f = last?.r === 'flea' ? last.on : role === 'cat' ? GRASS : -1;
      if (f >= 0 && (want.x !== stick.x || want.y !== stick.y || f !== frameWas || now - sentAt >= HEARTBEAT_MS)) {
        [stick, frameWas, sentAt] = [want, f, now];
        sendCmd({ k: 'in', ...want, f }, edge);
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
  return { g, w, me, line, pred, fx, frame, run, get did() { return did; }, get last() { return last; }, get seen() { return seen; } };
}
type Rig = ReturnType<typeof rig>;
const LINE = { lagMs: 125, jitterMs: 20 };

/** Crawl about a back, drinking, hopping, off onto the grass and back on. */
function antics(r: Rig, loops: number): void {
  for (let i = 0; i < loops; i++) {
    r.run(350, { x: 1, y: 0 });
    r.run(200, { x: -0.6, y: 0.8 });
    r.frame(STILL, [{ k: 'sip', on: true }]);
    r.run(500, STILL);
    r.frame(STILL, [{ k: 'sip', on: false }]);
    const b = r.last as DrawnFlea;
    r.frame(STILL, [{ k: 'jump', f: b.on, x: b.u - 60, y: b.v }]);
    r.run(1400, { x: 0, y: -1 });
  }
}

describe('our own flea, on an animal that will not keep still', () => {
  const wander = (r: Rig): void => {
    r.w.pets[CAT].ix = 0.7;
    r.w.pets[DOG].iy = -0.7;
  };
  it('is never put right on a steady line, whatever the animal does', () => {
    const r = rig('flea', LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    wander(r);
    antics(r, 4);
    expect(r.did & DID_JUMP).toBeTruthy();
    expect(r.pred.net.corrections).toBe(0);
    expect(r.pred.late).toBe(0);
  });
  it('is put right by less than its own width through stalls', () => {
    const stalls: [number, number][] = [];
    for (let t = 6000; t < 24_000; t += 4000) stalls.push([t, t + 300]);
    const r = rig('flea', { ...LINE, stalls });
    r.run(COUNTDOWN_MS + 400, STILL);
    wander(r);
    antics(r, 6);
    // a turn held up by a stall is done late, and settles in over a few snapshots: how far is what shows
    expect(r.pred.net.big).toBe(0);
    expect(r.pred.net.worst).toBeLessThan(FLEA_R);
  });
  it('lands a jump on an animal that has run on since it was aimed', () => {
    const r = rig('flea', LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    stand(r.w, CAT, 0, 0, 0);
    put(r.w, r.me, GRASS, -20, 170);
    r.run(600, STILL);
    r.w.pets[CAT].ix = 1;
    r.run(200, STILL);
    r.frame(STILL, [{ k: 'jump', f: 1, x: 0, y: 30 }]);
    r.run(1200);
    expect(r.w.bug(r.me)!.on).toBe(1);
    expect(r.pred.net.corrections).toBe(1); // (the test itself put the flea there)
  });
});

describe('a lick coming down on us', () => {
  /** The cat licks where we stand; `react` when our own screen shows it `leadMs` from landing. */
  function licked(react: (r: Rig) => void, leadMs: number): Rig {
    const r = rig('flea', LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    stand(r.w, DOG, 0, 0, 0);
    stand(r.w, CAT, 0, 155, -Math.PI / 2);
    put(r.w, r.me, 2, 20, 0);
    r.run(1000, STILL);
    r.g.command(r.w.pair[CAT], { k: 'groom', x: 0, y: 0 });
    const lands = r.g.tick + Math.round(LICK_MS / TICK_MS);
    for (let i = 0; i < 200 && (lands - r.seen) * TICK_MS > leadMs; i++) r.frame(STILL);
    react(r);
    r.run(1200);
    return r;
  }
  it('misses when we had crawled out before it landed on our screen', () => {
    // 14 units to go, at 78 a second: 180 ms. We start 300 ms before it lands, as we see it.
    const r = licked((q) => q.run(300, { x: 1, y: 0 }), 300);
    expect(r.w.bug(r.me)!.on).toBe(2);
    expect(r.fx.some((e) => e[0] === 's')).toBe(true);
    expect(r.pred.net.corrections).toBe(1);
  });
  it('takes us when we stayed', () => {
    const r = licked(() => {}, 300);
    expect(r.w.bug(r.me)!.on).toBe(GRASS);
    expect(r.fx.some((e) => e[0] === 'k' && e[1] === r.me)).toBe(true);
  });
});

describe('our own animal', () => {
  it('walks, turns and licks with nothing put right', () => {
    const r = rig('cat', LINE);
    r.run(COUNTDOWN_MS + 400, STILL);
    for (let i = 0; i < 3; i++) {
      r.run(500, { x: 1, y: 0 });
      r.run(400, { x: 0, y: 1 });
      r.run(300, { x: -0.7, y: -0.7 });
      r.frame(STILL, [{ k: 'groom', x: 5, y: 5 }]);
      r.run(LICK_MS + 300, STILL);
      r.frame(STILL, [{ k: 'scratch' }]);
      r.run(900, STILL);
    }
    expect(r.did & DID_GROOM).toBeTruthy();
    expect(r.pred.net.corrections).toBe(0);
    const d = r.last as DrawnPet;
    expect(Math.hypot(d.x - r.w.pets[CAT].x, d.y - r.w.pets[CAT].y)).toBeLessThan(0.5);
  });
});
