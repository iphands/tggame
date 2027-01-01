import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { stampOf } from '@tggame/base/shared/stamp';
import { PretendLine } from '@tggame/base/testing/line';
import { seat } from '@tggame/base/testing/party';
import { Predictor, type Ctl, type Drawn } from '../client/src/predict';
import { Game } from '../server/src/game';
import { DID_BURST, DID_CREAK, DID_DASH } from '../shared/src/body';
import { BEAST_BOOST_MS, CUTSCENE_MS, ENERGY_MAX, F_BEAST, F_BOOST, F_CONVERT, F_DASH, F_HURT, F_WINDED, GHOST_SHOVE_MS, TICK_MS, TILE, TOUCH_R, WINDED_MS } from '../shared/src/constants';
import { T_CREAK } from '../shared/src/map';
import { MAP } from '../shared/src/maps';
import type { ClientMessage, SnapMessage } from '../shared/src/protocol';
import type { Fx, Mode } from '../shared/src/types';
import { place, seeded } from './helpers';

const NONE: Ctl = { x: 0, y: 0, boost: false, act: false };
const at = (c: number, r: number) => [(c + 0.5) * TILE, (r + 0.5) * TILE] as const;

type Opts = {
  /** One way, in ms, and how much more each message may take. */
  lagMs: number;
  jitterMs?: number;
  /** Which side we play. */
  as?: 'cousin' | 'beast';
  /** How many are in the round (the others stand where they are put). */
  n?: number;
  seed?: number;
  mode?: Mode;
};

/**
 * A real `Game` and a `Predictor` with base's pretend line between them. One `frame()` is a
 * sixtieth of a second for both ends. Our own body starts near the top of the Hall; everybody
 * else is put far away, with the Beast already out of its den.
 */
function rig(o: Opts) {
  const g = new Game(seeded(o.seed ?? 3), [MAP]);
  g.settings.map = 0;
  if (o.mode) g.settings.mode = o.mode;
  const { ids } = seat(g, o.n ?? 2);
  g.start(ids[0]);
  const w = g.world!;
  const me = o.as === 'beast' ? w.firstBeast : ids.find((id) => id !== w.firstBeast)!;
  const others = ids.filter((id) => id !== me);
  for (const b of w.bodies) b.heldMs = 0;
  const body = place(w, me, ...at(19, 10));
  // along the top of the Kitchen, where the floor is bare
  others.forEach((id, i) => place(w, id, ...at(2 + 2 * i, 1)));
  const line = new PretendLine<ClientMessage, SnapMessage>({ lagMs: o.lagMs, jitterMs: o.jitterMs, seed: (o.seed ?? 3) + 100 });
  const dids: number[] = [];
  const pred = new Predictor((did) => dids.push(did));
  pred.setRound(MAP, 1, w.exits);
  pred.seedLead(line.rttMs, 0);
  const buffer = new SnapshotBuffer<SnapMessage>();
  const truth = new Map<number, { x: number; y: number }>();
  const frames: Drawn[] = [];
  const fx: Fx[] = [];
  let ctl = NONE;

  const frame = (want: Ctl = ctl): Drawn | null => {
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
      if (want.x !== ctl.x || want.y !== ctl.y || want.boost !== ctl.boost || want.act !== ctl.act) {
        ctl = want;
        line.up({ type: 'in', x: ctl.x, y: ctl.y, b: ctl.boost ? 1 : 0, a: ctl.act ? 1 : 0, ...pred.press(ctl, edge) });
      }
      drawn = pred.advance(edge, now);
      if (drawn) frames.push(drawn);
    }
    // ---- the server's
    for (const m of line.arrivedUp()) if (m.type === 'in') g.input(me, m.x, m.y, m.b === 1, m.a === 1, stampOf(m));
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
  /** `ms` of frames with these controls. */
  const run = (ms: number, want: Ctl = ctl): Drawn | null => {
    let d: Drawn | null = null;
    for (let t = 0; t < ms - 1e-6; t += TICK_MS) d = frame(want);
    return d;
  };
  /** The furthest the body drawn was from where the server really had it at that moment, from frame `from` on. */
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
  return { buffer, g, w, me, others, body, line, pred, dids, frames, fx, frame, run, worstMiss };
}

/** Run about the Hall and out of it: every way, stops, both buttons. */
function dance(r: ReturnType<typeof rig>, loops: number): void {
  const moves: [number, Partial<Ctl>][] = [
    [400, { x: 1 }], [300, { x: 0.71, y: 0.71 }], [250, { y: 1, boost: true }], [120, {}], [500, { x: -1, boost: true }],
    [200, { x: -0.6, y: -0.8 }], [80, { act: true }], [350, { y: -1 }], [150, { x: 1, y: 0, act: true }], [300, { x: 0.3, y: 0.95, boost: true }],
  ];
  for (let i = 0; i < loops; i++) for (const [ms, c] of moves) r.run(ms, { ...NONE, ...c });
}

describe('our own body, carried ahead of a server a trip away', () => {
  it('is never put right on a steady line, and is drawn where the server will have it', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(500);
    dance(r, 3);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
    expect(r.frames.length).toBeGreaterThan(400);
    expect(Math.hypot(r.body.x - at(19, 10)[0], r.body.y - at(19, 10)[1])).toBeGreaterThan(60);
    // and it rides about a round trip ahead of the snapshots
    expect(r.pred.leadMs).toBeGreaterThan(260);
    expect(r.pred.leadMs).toBeLessThan(400);
    expect(r.pred.late).toBe(0);
  });

  it('next to the server does the same with almost no lead', () => {
    const r = rig({ lagMs: 8 });
    r.run(500);
    dance(r, 2);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
    expect(r.pred.leadMs).toBeLessThan(90);
  });

  it("a Cousin's boost comes on with the button, runs dry, and a pill fills it, all without a correction", () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.body.energy = 30;
    r.run(400);
    // a pill lies in the Hall, a few squares down and left of the start
    const pill = MAP.pills.reduce((a, b) => (Math.hypot(a.x - r.body.x, a.y - r.body.y) < Math.hypot(b.x - r.body.x, b.y - r.body.y) ? a : b));
    let boosted = 0;
    for (let i = 0; i < 400 && r.body.energy > 0; i++) if (r.frame({ x: 1, y: 0, boost: true, act: false })!.flags & F_BOOST) boosted++;
    expect(r.body.energy).toBe(0);
    expect(boosted).toBeGreaterThan(40);
    expect(r.frame()!.energy).toBe(0);
    // walk to the pill: straight at it, as the crow flies, until the server says it is taken
    for (let i = 0; i < 900 && !r.fx.some((e) => e[0] === 'p'); i++) {
      const d = r.frames[r.frames.length - 1];
      const [dx, dy] = [pill.x - d.x, pill.y - d.y];
      const far = Math.hypot(dx, dy);
      r.frame({ x: Math.round((dx / far) * 100) / 100, y: Math.round((dy / far) * 100) / 100, boost: false, act: false });
    }
    expect(r.fx.some((e) => e[0] === 'p')).toBe(true);
    r.run(300, NONE);
    expect(r.frames[r.frames.length - 1].energy).toBe(r.body.energy);
    expect(r.body.energy).toBeGreaterThan(0);
    expect(r.body.energy).toBeLessThanOrEqual(ENERGY_MAX);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
  });

  it("a Beast's burst and dash start the moment they are pressed, and each is told of once", () => {
    const r = rig({ lagMs: 125, jitterMs: 20, as: 'beast' });
    r.run(400, { ...NONE, x: 1 });
    const d = r.run(100, { x: 1, y: 0, boost: false, act: true })!;
    expect(d.flags & F_DASH).toBeTruthy();
    r.run(500, { ...NONE, x: -1 });
    const b = r.run(100, { x: -1, y: 0, boost: true, act: false })!;
    expect(b.flags & F_BOOST).toBeTruthy();
    r.run(BEAST_BOOST_MS + 300, { ...NONE, y: 1 });
    expect(r.frames[r.frames.length - 1].flags & (F_BOOST | F_DASH)).toBeFalsy();
    expect(r.frames[r.frames.length - 1].dashWaitMs).toBeGreaterThan(0);
    expect(r.dids.filter((x) => x & DID_DASH).length).toBe(1);
    expect(r.dids.filter((x) => x & DID_BURST).length).toBe(1);
    expect(r.fx.filter((e) => e[0] === 'l').length).toBe(1);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
  });

  it('wades through goo and limps off the spikes on the very ticks the server does', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    // spikes lie in the Library, up from the Hall: stand a Cousin beside them and walk across
    const spike = MAP.kind.findIndex((k) => k === 3);
    place(r.w, r.me, ((spike % MAP.cols) - 1.5) * TILE, (Math.floor(spike / MAP.cols) + 0.5) * TILE);
    r.run(400);
    let limped = 0;
    for (let i = 0; i < 60 * 8 && !limped; i++) {
      // back and forth over them until they come up underfoot
      const d = r.frame({ ...NONE, x: Math.floor(i / 45) % 2 ? -1 : 1 })!;
      if (d.flags & F_HURT) limped++;
    }
    expect(limped).toBe(1);
    r.run(600, NONE);
    expect(r.fx.some((e) => e[0] === 's')).toBe(true);
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
  });
});

describe('a creaky board', () => {
  it('creaks the moment we step on it, once, and the Beasts hear it', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    const i = [...MAP.kind].findIndex((k) => k === T_CREAK);
    place(r.w, r.me, ((i % MAP.cols) - 0.4) * TILE, (Math.floor(i / MAP.cols) + 0.5) * TILE);
    r.run(500);
    let server = 0;
    for (let t = 0; t < 50; t++) {
      r.frame({ ...NONE, x: 1 });
      if (r.body.creakMs > 0 && !server) server = t;
      if (r.dids.some((d) => d & DID_CREAK) && !server) server = -1; // heard here before it happened there
    }
    expect(r.dids.filter((d) => d & DID_CREAK).length).toBe(1);
    expect(r.body.creakMs).toBeGreaterThan(0);
    expect(server).toBe(-1);
    expect(r.pred.net.corrections).toBe(0);
  });
});

describe('when the line misbehaves', () => {
  it('a stick held steady rides on through a stall untouched', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.run(600, { ...NONE, x: -1 });
    r.line.stall(r.line.now + 100, r.line.now + 400);
    r.run(1500, { ...NONE, x: -1 });
    expect(r.pred.net.corrections).toBe(0);
    expect(r.worstMiss(30)).toBeLessThan(0.5);
  });

  it('a dash tapped inside a stall still happens, and the body is right again soon after', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, as: 'beast' });
    r.run(600, { ...NONE, x: 1 });
    r.line.stall(r.line.now + 100, r.line.now + 400);
    r.run(150, { ...NONE, x: 1 });
    r.run(50, { x: 1, y: 0, boost: false, act: true }); // down and up again while nothing gets through
    r.run(900, { ...NONE, x: 1 });
    expect(r.fx.filter((e) => e[0] === 'l').length).toBe(1);
    expect(r.pred.late).toBeGreaterThan(0);
    expect(r.pred.net.worst).toBeLessThan(120);
    const settled = r.frames.length;
    r.run(800, { ...NONE, x: 1 });
    expect(r.worstMiss(settled)).toBeLessThan(0.5);
  });

  it('controls that come late are said to be late, and the lead grows', () => {
    const r = rig({ lagMs: 125 });
    r.run(500, { ...NONE, x: 1 });
    r.pred.leadMs = 150; // far too little for this line
    r.run(200, { ...NONE, y: 1 });
    r.run(200, { ...NONE, x: -1 });
    r.run(600, { ...NONE, y: -1 });
    expect(r.pred.late).toBeGreaterThan(0);
    expect(r.pred.leadMs).toBeGreaterThan(250);
    const settled = r.frames.length;
    const before = r.pred.net.corrections;
    r.run(300, { ...NONE, x: 1 });
    r.run(600, { ...NONE, y: 1 });
    expect(r.pred.net.corrections).toBe(before);
    expect(r.worstMiss(settled)).toBeLessThan(0.5);
  });
});

describe('the lead', () => {
  it('that started too long (a stall among the first pings) is given back within seconds', () => {
    const r = rig({ lagMs: 125, jitterMs: 20 });
    r.pred.leadMs = 500;
    // a player walking about: three turns a second or so
    for (let k = 0; k < 60; k++) r.run(330, { ...NONE, x: k % 2 ? 1 : -1 });
    expect(r.pred.leadMs).toBeLessThan(350);
    expect(r.pred.late).toBe(0);
  });
});

describe('what our own body cannot know ahead', () => {
  it('a catch elsewhere: it stands where the server stopped it, and sets off again without a jump', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, n: 4 });
    const beast = r.w.beasts()[0];
    const other = r.w.cousins().find((c) => c.id !== r.me)!;
    r.run(700, { ...NONE, x: 1 });
    place(r.w, other.id, beast.x + 10, beast.y);
    r.run(600, { ...NONE, x: 1 });
    const held = r.frames[r.frames.length - 1];
    expect(held.stillMs).toBeGreaterThan(CUTSCENE_MS - 1200);
    expect(Math.hypot(held.x - r.body.x, held.y - r.body.y)).toBeLessThan(0.5);
    const before = r.pred.net.corrections;
    const from = r.frames.length;
    r.run(CUTSCENE_MS + 800, { ...NONE, x: 1 });
    expect(r.frames[r.frames.length - 1].stillMs).toBe(0);
    expect(r.pred.net.corrections).toBe(before);
    // from standing to walking, never more than a walking step in a frame
    for (let i = from + 1; i < r.frames.length; i++) expect(Math.hypot(r.frames[i].x - r.frames[i - 1].x, r.frames[i].y - r.frames[i - 1].y)).toBeLessThan(5);
    expect(r.worstMiss(r.frames.length - 30)).toBeLessThan(0.5);
  });

  it('our own catch: frozen while it turns into a Beast, then steered as one', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, n: 4 });
    const beast = r.w.beasts()[0];
    r.run(500, { ...NONE, x: 1 });
    place(r.w, beast.id, r.body.x + 10, r.body.y);
    r.run(CUTSCENE_MS + 400, { ...NONE, x: 1 });
    expect(r.body.role).toBe('beast');
    r.run(2500, { ...NONE, x: -1 });
    const d = r.frames[r.frames.length - 1];
    expect(d.flags & F_BEAST).toBeTruthy();
    expect(d.flags & F_CONVERT).toBeFalsy();
    expect(r.worstMiss(r.frames.length - 30)).toBeLessThan(0.5);
    const before = r.pred.net.corrections;
    dance(r, 1);
    expect(r.pred.net.corrections).toBe(before);
  });
});

describe("a catch, on the Beast's own screen", () => {
  it("a ghost's bump: once she has heard of it, she lands dizzy and gets going again without another correction", () => {
    const r = rig({ lagMs: 125, jitterMs: 20, as: 'beast', n: 4, mode: 'escape' });
    r.run(700, NONE);
    const ghost = place(r.w, r.others[0], r.body.x + 20, r.body.y);
    ghost.ghost = true;
    r.w.settle(ghost);
    // long enough to hear of it, and still in the air or dizzy there
    r.run(GHOST_SHOVE_MS + 100, NONE);
    expect(r.body.windedMs).toBeGreaterThan(0);
    const from = r.frames.length;
    const before = r.pred.net.corrections;
    r.run(2000, { x: 0, y: 1, boost: false, act: false });
    expect(r.w.flags(r.body) & F_WINDED).toBe(0);
    expect(r.frames[r.frames.length - 1].flags & F_WINDED).toBe(0);
    expect(r.pred.net.corrections).toBe(before);
    expect(r.worstMiss(from)).toBeLessThan(0.5);
  });
  it('a ghost in the way of her dash: she dashes on, without a correction', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, as: 'beast', n: 4, mode: 'escape' });
    r.run(700, NONE);
    const before = r.pred.net.corrections;
    // (a ghost that touches her before the dash would bump her: it is put there as the dash begins on the server)
    const ghost = place(r.w, r.others[0], r.body.x, r.body.y + 600);
    ghost.ghost = true;
    r.w.settle(ghost);
    for (let i = 0; i < 60; i++) {
      r.run(TICK_MS, { x: 0, y: 1, boost: false, act: true });
      if (r.body.dashMs > 0 && ghost.bumpWaitMs <= 0) r.w.settle(place(r.w, ghost.id, r.body.x, r.body.y + 20));
    }
    expect(ghost.bumpWaitMs).toBeGreaterThan(0);
    expect(r.w.flags(r.body) & F_WINDED).toBe(0);
    expect(r.pred.net.corrections).toBe(before);
  });
  it('in Escape leaves her winded there as on the server, and lets her go again without a correction', () => {
    const r = rig({ lagMs: 125, jitterMs: 20, as: 'beast', n: 4, mode: 'escape' });
    r.run(700, NONE);
    r.w.settle(place(r.w, r.others[0], r.body.x + 10, r.body.y));
    r.run(CUTSCENE_MS + 500, NONE);
    expect(r.w.catches).toHaveLength(1);
    const from = r.frames.length;
    const before = r.pred.net.corrections;
    // pushing on all the while, with both buttons: slow to begin with, then off she goes
    r.run(WINDED_MS / 2, { x: -1, y: 0, boost: true, act: true });
    expect(r.frames[r.frames.length - 1].flags & F_WINDED).toBeTruthy();
    expect(r.frames[r.frames.length - 1].flags & (F_BOOST | F_DASH)).toBe(0);
    r.run(WINDED_MS, { x: 1, y: 0, boost: false, act: false });
    expect(r.frames[r.frames.length - 1].flags & F_WINDED).toBeFalsy();
    expect(r.pred.net.corrections).toBe(before);
    expect(r.worstMiss(from)).toBeLessThan(0.5);
  });

  for (const lagMs of [2, 60, 125]) {
    it(`comes as the two touch there (${2 * lagMs} ms away)`, () => {
      const r = rig({ lagMs, jitterMs: lagMs > 2 ? 20 : 0, as: 'beast', n: 3 });
      r.g.notePing(r.me, r.line.rttMs);
      const cousin = place(r.w, r.others[0], r.body.x - 190, r.body.y);
      r.w.settle(cousin);
      r.run(700, NONE);
      // she stands, and a Cousin runs past her
      r.g.input(cousin.id, 1, 0, false, false);
      const gaps: { tick: number; gap: number }[] = [];
      let caught = -1;
      for (let i = 0; i < 160; i++) {
        const now = r.line.now;
        const own = r.frame(NONE);
        const br = r.buffer.bracket(now);
        const a = br?.a.bodies.find((o) => o[0] === cousin.id);
        const b = br?.b.bodies.find((o) => o[0] === cousin.id);
        if (own && br && a && b) gaps.push({ tick: own.tick, gap: Math.hypot(a[1] + (b[1] - a[1]) * br.alpha - own.x, b[2] - own.y) });
        if (caught < 0 && cousin.role === 'beast') caught = r.g.tick;
      }
      expect(caught).toBeGreaterThan(0);
      const then = gaps.reduce((p, q) => (Math.abs(q.tick - caught) < Math.abs(p.tick - caught) ? q : p));
      expect(Math.abs(then.gap - TOUCH_R)).toBeLessThan(10);
    });
  }
});
