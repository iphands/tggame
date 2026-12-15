import { describe, expect, it } from 'vitest';
import {
  BODY_R,
  CATCH_MS,
  CATCH_WAIT_MS,
  CHARGE_MS,
  COURT_W,
  DIVE_MS,
  FLIGHT_MIN_MS,
  HALF_L,
  HIT_R,
  JAIL_D,
  JAIL_SCOOP_MS,
  MIN_HALF,
  RANGE,
  SCOOP_MS,
  SPEED,
  SQUEEZE_AFTER_MS,
  SQUEEZE_MS,
  TICK_MS,
  flightTicks,
  halfAt,
} from '../shared/src/constants';
import {
  DID_SCOOP,
  aimThrow,
  applyCmd,
  ballAt,
  boxOf,
  landsOn,
  newMover,
  peakOf,
  placeIn,
  startSpots,
  stepMover,
  type Flight,
  type Mover,
} from '../shared/src/sim';

const ticks = (ms: number): number => Math.round(ms / TICK_MS);
function run(b: Mover, ms: number, half = HALF_L): number {
  let did = 0;
  for (let i = 0; i < ticks(ms); i++) did |= stepMover(b, half);
  return did;
}

describe('the court', () => {
  it('holds its halves, then squeezes them in to the least, and no further', () => {
    expect(halfAt(0)).toBe(HALF_L);
    expect(halfAt(SQUEEZE_AFTER_MS)).toBe(HALF_L);
    expect(halfAt(SQUEEZE_AFTER_MS + SQUEEZE_MS / 2)).toBeCloseTo((HALF_L + MIN_HALF) / 2);
    expect(halfAt(SQUEEZE_AFTER_MS + SQUEEZE_MS)).toBe(MIN_HALF);
    expect(halfAt(1e9)).toBe(MIN_HALF);
  });

  it('keeps each team on its own side of the fence, and its prisoners behind the other back line', () => {
    const left = boxOf(0, false, HALF_L);
    expect(left.x1).toBeLessThan(0);
    expect(left.x0).toBeCloseTo(-HALF_L + BODY_R);
    const right = boxOf(1, false, HALF_L);
    expect(right.x0).toBeGreaterThan(0);
    const leftJail = boxOf(0, true, HALF_L);
    expect(leftJail.x0).toBeGreaterThan(HALF_L);
    expect(leftJail.x1).toBeLessThan(HALF_L + JAIL_D);
    const rightJail = boxOf(1, true, HALF_L);
    expect(rightJail.x1).toBeLessThan(-HALF_L);
  });

  it('starts every body on its own half, spread across it', () => {
    for (const team of [0, 1]) {
      const spots = startSpots(team, 8);
      const box = boxOf(team, false, HALF_L);
      for (const s of spots) {
        expect(s.x).toBeGreaterThanOrEqual(box.x0);
        expect(s.x).toBeLessThanOrEqual(box.x1);
        expect(Math.abs(s.y)).toBeLessThan(COURT_W / 2);
      }
      expect(new Set(spots.map((s) => s.y)).size).toBe(8);
    }
  });
});

describe('a body', () => {
  it('runs the way the stick points, at its speed', () => {
    const b = newMover(0, -300, 0);
    applyCmd(b, { k: 'in', x: 0, y: 1 }, true);
    run(b, 1000);
    expect(b.vy).toBeCloseTo(SPEED, 0);
    expect(b.y).toBeGreaterThan(SPEED * 0.8);
  });

  it('cuts a stick longer than one to length one', () => {
    const b = newMover(0, -300, 0);
    applyCmd(b, { k: 'in', x: 1, y: 1 }, true);
    expect(Math.hypot(b.ix, b.iy)).toBeCloseTo(1);
  });

  it('cannot cross the fence, the back line or the sideline', () => {
    const b = newMover(0, -100, 0);
    applyCmd(b, { k: 'in', x: 1, y: 0 }, true);
    run(b, 2000);
    expect(b.x).toBeCloseTo(-BODY_R);
    applyCmd(b, { k: 'in', x: -1, y: 0 }, true);
    run(b, 4000);
    expect(b.x).toBeCloseTo(-HALF_L + BODY_R);
    applyCmd(b, { k: 'in', x: 0, y: -1 }, true);
    run(b, 4000);
    expect(b.y).toBeCloseTo(-COURT_W / 2 + BODY_R);
  });

  it('is pushed in by the squeeze', () => {
    const b = newMover(1, HALF_L - BODY_R, 0);
    run(b, 100, MIN_HALF);
    expect(b.x).toBeCloseTo(MIN_HALF - BODY_R);
  });

  it('packs a snowball by standing still with empty hands, and only then', () => {
    const b = newMover(0, -300, 0);
    expect(run(b, SCOOP_MS - 50)).toBe(0);
    expect(b.ball).toBe(false);
    expect(run(b, 100) & DID_SCOOP).toBe(DID_SCOOP);
    expect(b.ball).toBe(true);
    // moving stops the packing, and starts it again from nothing
    const c = newMover(0, -300, 0);
    run(c, SCOOP_MS - 50);
    applyCmd(c, { k: 'in', x: 0, y: 1 }, true);
    run(c, 50);
    applyCmd(c, { k: 'in', x: 0, y: 0 }, true);
    run(c, 100);
    expect(c.ball).toBe(false);
  });

  it('packs slower in jail, where the snow is trodden flat', () => {
    const b = newMover(0, 0, 0);
    b.jailed = true;
    placeIn(b, HALF_L);
    run(b, SCOOP_MS + 50);
    expect(b.ball).toBe(false);
    run(b, JAIL_SCOOP_MS - SCOOP_MS);
    expect(b.ball).toBe(true);
  });

  it('winds up while holding a ball, slower on its feet, and charges up to full', () => {
    const b = newMover(0, -300, 0);
    applyCmd(b, { k: 'wind' }, true);
    expect(b.winding).toBe(false); // nothing to wind up with
    b.ball = true;
    applyCmd(b, { k: 'wind' }, true);
    applyCmd(b, { k: 'in', x: 0, y: 1 }, true);
    run(b, CHARGE_MS + 300);
    expect(b.windMs).toBe(CHARGE_MS);
    expect(b.vy).toBeLessThan(SPEED * 0.6);
  });

  it('throws only with a ball and only once the round is on, and the hands are empty after', () => {
    const b = newMover(0, -300, 0);
    expect(applyCmd(b, { k: 'throw', x: 200, y: 0 }, true).thr).toBeNull();
    b.ball = true;
    expect(applyCmd(b, { k: 'throw', x: 200, y: 0 }, false).thr).toBeNull();
    const { thr } = applyCmd(b, { k: 'throw', x: 200, y: 0 }, true);
    expect(thr).not.toBeNull();
    expect(thr!.x0).toBe(-300);
    expect(thr!.x1).toBeCloseTo(200);
    expect(b.ball).toBe(false);
  });

  it('dives fast the way the stick points, then waits before the next', () => {
    const b = newMover(0, -300, 0);
    applyCmd(b, { k: 'dive' }, false);
    expect(b.diveMs).toBe(0); // not in the count
    applyCmd(b, { k: 'in', x: 0, y: -1 }, true);
    applyCmd(b, { k: 'dive' }, true);
    run(b, DIVE_MS);
    expect(b.y).toBeLessThan(-150);
    const at = b.y;
    applyCmd(b, { k: 'dive' }, true);
    run(b, DIVE_MS);
    expect(at - b.y).toBeLessThan(140); // just running: no second dive yet
  });

  it('plants its feet to catch, dropping what it held, and waits before the next', () => {
    const b = newMover(0, -300, 0);
    b.ball = true;
    b.winding = true;
    applyCmd(b, { k: 'catch' }, false);
    expect(b.catchMs).toBe(0); // not in the count
    applyCmd(b, { k: 'in', x: 0, y: 1 }, true);
    applyCmd(b, { k: 'catch' }, true);
    expect(b.catchMs).toBe(CATCH_MS);
    expect(b.ball).toBe(false);
    expect(b.winding).toBe(false);
    run(b, CATCH_MS - 30);
    expect(Math.abs(b.vy)).toBeLessThan(1);
    run(b, 60);
    expect(b.catchMs).toBe(0);
    applyCmd(b, { k: 'catch' }, true);
    expect(b.catchMs).toBe(0); // still waiting
    run(b, CATCH_WAIT_MS);
    applyCmd(b, { k: 'catch' }, true);
    expect(b.catchMs).toBe(CATCH_MS);
  });

  it('is put in the middle of its jail strip, or of its half, keeping its y', () => {
    const b = newMover(0, -300, 120);
    b.jailed = true;
    placeIn(b, HALF_L);
    expect(b.x).toBeCloseTo(HALF_L + JAIL_D / 2);
    expect(b.y).toBe(120);
    b.jailed = false;
    placeIn(b, HALF_L);
    expect(b.x).toBeLessThan(0);
  });
});

describe('a snowball', () => {
  it('goes no further than the range, and a little way at least', () => {
    const far = aimThrow(0, 0, 5000, 0, 1, 0, 0);
    expect(far.x1).toBeCloseTo(RANGE);
    const near = aimThrow(0, 0, 0, 0, 0, 1, 0);
    expect(near.y1).toBeGreaterThan(0);
    expect(near.x1).toBeCloseTo(0);
  });

  it('flies longer the further it goes, and a charged one is quicker and flatter', () => {
    expect(flightTicks(800, 0)).toBeGreaterThan(flightTicks(300, 0));
    expect(flightTicks(800, 1)).toBeLessThan(flightTicks(800, 0));
    expect(flightTicks(0, 1) * TICK_MS).toBeGreaterThanOrEqual(FLIGHT_MIN_MS - TICK_MS);
    const lob = { x0: 0, y0: 0, x1: 800, y1: 0, charge: 0 };
    expect(peakOf({ ...lob, charge: 1 })).toBeLessThan(peakOf(lob));
  });

  it('rises and comes down on its landing spot at t1', () => {
    const f: Flight = { x0: 0, y0: 0, x1: 600, y1: 300, t0: 100, t1: 160, peak: 200 };
    expect(ballAt(f, 100)).toEqual({ x: 0, y: 0, h: 0, k: 0 });
    const mid = ballAt(f, 130);
    expect(mid.x).toBeCloseTo(300);
    expect(mid.h).toBeCloseTo(200);
    const end = ballAt(f, 400);
    expect(end.x).toBe(600);
    expect(end.h).toBe(0);
  });

  it('lands on whoever is within its splash and their own size', () => {
    expect(landsOn(0, 0, HIT_R + BODY_R - 1, 0)).toBe(true);
    expect(landsOn(0, 0, HIT_R + BODY_R + 1, 0)).toBe(false);
  });
});
