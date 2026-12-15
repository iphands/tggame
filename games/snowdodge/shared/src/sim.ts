/**
 * The rules both sides run: one body's tick, what a command does to it, where it may stand, and
 * the flight of a snowball. The server runs these for everybody; a client runs them for its own
 * body, from the newest snapshot through the commands it has sent since (`client/src/predict.ts`).
 *
 * Pure: no clocks, no chance. Time comes in as ticks.
 */
import {
  ACCEL,
  ARC_FLAT,
  ARC_PER_UNIT,
  BODY_R,
  CATCH_MS,
  CATCH_R,
  CATCH_WAIT_MS,
  CHARGE_MS,
  COURT_W,
  DIVE_MS,
  DIVE_SPEED,
  DIVE_WAIT_MS,
  HALF_L,
  HIT_R,
  JAIL_D,
  JAIL_SCOOP_MS,
  MIN_THROW,
  RANGE,
  SCOOP_MS,
  SCOOP_STILL,
  SPEED,
  TICK_MS,
  WIND_SLOW,
  flightTicks,
  sideOf,
} from './constants.js';

/** Everything one body's tick reads and writes. */
export type Mover = {
  team: 0 | 1;
  /** In the jail behind the other team's back line. */
  jailed: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The stick, cut to length 1. */
  ix: number;
  iy: number;
  /** Which way it faces (a unit vector). */
  fx: number;
  fy: number;
  /** Holding a snowball. */
  ball: boolean;
  /** How long it has stood still packing one. */
  scoopMs: number;
  /** Winding up a throw, and for how long (it charges up to `CHARGE_MS`). */
  winding: boolean;
  windMs: number;
  /** Left of a dive, the wait before the next (from the press), and its way. */
  diveMs: number;
  diveWaitMs: number;
  dx: number;
  dy: number;
  /** Left of a catch (feet planted, both arms out, hands empty), and the wait before the next (from the press). */
  catchMs: number;
  catchWaitMs: number;
};

/** What a player can do, each a stamped command: the stick, a dive, a catch, winding up, and the throw at a point. */
export type Cmd = { k: 'in'; x: number; y: number } | { k: 'dive' } | { k: 'catch' } | { k: 'wind' } | { k: 'throw'; x: number; y: number };

/** A throw: from, to (on the ground), its charge (0 to 1) and how many ticks it is in the air. */
export type Throw = { x0: number; y0: number; x1: number; y1: number; charge: number; ticks: number };

/** A snowball in the air: its throw, the ticks it left the hand and comes down on, and how high it goes. */
export type Flight = { x0: number; y0: number; x1: number; y1: number; t0: number; t1: number; peak: number };

// what a body did on a tick or with a command, for sounds and the predicted throw
export const DID_SCOOP = 1;
export const DID_THROW = 2;
export const DID_DIVE = 4;
export const DID_CATCH = 8;

// a body's bits, as sent in snapshots
export const F_TEAM1 = 1;
export const F_JAIL = 2;
export const F_BALL = 4;
export const F_WIND = 8;
export const F_DIVE = 16;
export const F_CATCH = 32;
export const F_SCOOP = 64;
/** Its player has dropped off and a bot is steering. */
export const F_AWAY = 128;

/** A body at rest, facing the fence. */
export function newMover(team: 0 | 1, x: number, y: number): Mover {
  return {
    team, jailed: false, x, y, vx: 0, vy: 0, ix: 0, iy: 0, fx: -sideOf(team), fy: 0, ball: false, scoopMs: 0, winding: false, windMs: 0,
    diveMs: 0, diveWaitMs: 0, dx: 0, dy: 0, catchMs: 0, catchWaitMs: 0,
  };
}

/** The box a body's centre is kept in: its own half (fence to back line), or its jail. */
export type Box = { x0: number; x1: number; y0: number; y1: number };

/** Where a body of `team` may stand when the halves are `half` deep. */
export function boxOf(team: number, jailed: boolean, half: number): Box {
  const y0 = -COURT_W / 2 + BODY_R;
  const y1 = COURT_W / 2 - BODY_R;
  const s = sideOf(team);
  if (!jailed) return s < 0 ? { x0: -half + BODY_R, x1: -BODY_R, y0, y1 } : { x0: BODY_R, x1: half - BODY_R, y0, y1 };
  // the jail is behind the other team's back line
  return s < 0 ? { x0: half + BODY_R * 0.5, x1: half + JAIL_D - BODY_R * 0.5, y0, y1 } : { x0: -half - JAIL_D + BODY_R * 0.5, x1: -half - BODY_R * 0.5, y0, y1 };
}

/** Where a body is put when it goes to jail, or comes back from it: the middle of the strip, or the middle of its half. Keeps its y. */
export function placeIn(b: Mover, half: number): void {
  const box = boxOf(b.team, b.jailed, half);
  b.x = b.jailed ? (box.x0 + box.x1) / 2 : sideOf(b.team) * half * 0.55;
  b.y = Math.min(box.y1, Math.max(box.y0, b.y));
  b.vx = b.vy = 0;
  b.diveMs = 0;
  b.catchMs = 0;
  b.winding = false;
  b.windMs = 0;
  b.scoopMs = 0;
}

/** Where `n` bodies of a team start a round. */
export function startSpots(team: number, n: number): { x: number; y: number }[] {
  const s = sideOf(team);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const y = (COURT_W - 2 * BODY_R - 40) * ((i + 0.5) / n - 0.5);
    // a little stagger, so a big team is not one straight line
    const x = s * HALF_L * (i % 2 ? 0.62 : 0.42);
    out.push({ x, y });
  }
  return out;
}

/** The charge a throw made now would have. */
export const chargeOf = (b: Mover): number => (b.winding ? Math.min(1, b.windMs / CHARGE_MS) : 0);

/** A throw from (x0, y0) at the point (tx, ty), cut to the range; one at the thrower's feet goes a short way the way they face. */
export function aimThrow(x0: number, y0: number, tx: number, ty: number, fx: number, fy: number, charge: number): Throw {
  let dx = tx - x0;
  let dy = ty - y0;
  let d = Math.hypot(dx, dy);
  if (d < 1) {
    dx = fx;
    dy = fy;
    d = 1;
  }
  const len = Math.min(RANGE, Math.max(MIN_THROW, d));
  const x1 = x0 + (dx / d) * len;
  const y1 = y0 + (dy / d) * len;
  return { x0, y0, x1, y1, charge, ticks: flightTicks(len, charge) };
}

/** The top of a throw's arc. */
export function peakOf(t: { x0: number; y0: number; x1: number; y1: number; charge: number }): number {
  const d = Math.hypot(t.x1 - t.x0, t.y1 - t.y0);
  return Math.max(30, d * ARC_PER_UNIT * (1 - ARC_FLAT * t.charge));
}

/** Where a ball is at tick `t` (fractions allowed): over which point, how high, and how far through its flight (0 to 1). */
export function ballAt(f: Flight, t: number): { x: number; y: number; h: number; k: number } {
  const k = Math.min(1, Math.max(0, (t - f.t0) / Math.max(1, f.t1 - f.t0)));
  return { x: f.x0 + (f.x1 - f.x0) * k, y: f.y0 + (f.y1 - f.y0) * k, h: 4 * f.peak * k * (1 - k), k };
}

/** Does a ball coming down at (x1, y1) land on a body at (x, y)? */
export const landsOn = (x1: number, y1: number, x: number, y: number): boolean => Math.hypot(x - x1, y - y1) <= HIT_R + BODY_R;
/** Could a body at (x, y) catch it, close enough to its middle? */
export const catchable = (x1: number, y1: number, x: number, y: number): boolean => Math.hypot(x - x1, y - y1) <= CATCH_R;

/** What a command did: its `DID_…` bits, and the throw it made. */
export type Applied = { did: number; thr: Throw | null };
const NOTHING: Applied = { did: 0, thr: null };

/**
 * Do one command. `live`: the round is on (in the count before it, only the stick and winding up
 * do anything).
 */
export function applyCmd(b: Mover, c: Cmd, live: boolean): Applied {
  switch (c.k) {
    case 'in': {
      const d = Math.hypot(c.x, c.y);
      const k = d > 1 ? 1 / d : 1;
      b.ix = c.x * k;
      b.iy = c.y * k;
      return NOTHING;
    }
    case 'dive': {
      if (!live || b.diveMs > 0 || b.diveWaitMs > 0 || b.catchMs > 0) return NOTHING;
      const d = Math.hypot(b.ix, b.iy);
      if (d > 0.05) {
        b.dx = b.ix / d;
        b.dy = b.iy / d;
      } else {
        b.dx = b.fx;
        b.dy = b.fy;
      }
      b.diveMs = DIVE_MS;
      b.diveWaitMs = DIVE_MS + DIVE_WAIT_MS;
      b.winding = false;
      b.windMs = 0;
      return { did: DID_DIVE, thr: null };
    }
    case 'catch': {
      // both hands out: whatever was in them is dropped
      if (!live || b.catchWaitMs > 0 || b.diveMs > 0) return NOTHING;
      b.catchMs = CATCH_MS;
      b.catchWaitMs = CATCH_WAIT_MS;
      b.ball = false;
      b.winding = false;
      b.windMs = 0;
      b.scoopMs = 0;
      return { did: DID_CATCH, thr: null };
    }
    case 'wind': {
      if (!b.ball || b.winding) return NOTHING;
      b.winding = true;
      b.windMs = 0;
      return NOTHING;
    }
    case 'throw': {
      if (!live || !b.ball) return NOTHING;
      const thr = aimThrow(b.x, b.y, c.x, c.y, b.fx, b.fy, chargeOf(b));
      b.ball = false;
      b.winding = false;
      b.windMs = 0;
      b.scoopMs = 0;
      const d = Math.hypot(thr.x1 - thr.x0, thr.y1 - thr.y0) || 1;
      b.fx = (thr.x1 - thr.x0) / d;
      b.fy = (thr.y1 - thr.y0) / d;
      return { did: DID_THROW, thr };
    }
  }
}

/** One tick of a body, in a court whose halves are `half` deep. Returns what it did (`DID_SCOOP`). */
export function stepMover(b: Mover, half: number): number {
  const dt = TICK_MS / 1000;
  let did = 0;
  b.diveMs = Math.max(0, b.diveMs - TICK_MS);
  b.diveWaitMs = Math.max(0, b.diveWaitMs - TICK_MS);
  b.catchMs = Math.max(0, b.catchMs - TICK_MS);
  b.catchWaitMs = Math.max(0, b.catchWaitMs - TICK_MS);

  if (b.diveMs > 0) {
    b.vx = b.dx * DIVE_SPEED;
    b.vy = b.dy * DIVE_SPEED;
  } else {
    const sp = b.catchMs > 0 ? 0 : SPEED * (b.winding ? WIND_SLOW : 1);
    const k = Math.min(1, ACCEL * dt);
    b.vx += (b.ix * sp - b.vx) * k;
    b.vy += (b.iy * sp - b.vy) * k;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const box = boxOf(b.team, b.jailed, half);
  if (b.x < box.x0 || b.x > box.x1) {
    b.x = Math.min(box.x1, Math.max(box.x0, b.x));
    b.vx = 0;
  }
  if (b.y < box.y0 || b.y > box.y1) {
    b.y = Math.min(box.y1, Math.max(box.y0, b.y));
    b.vy = 0;
  }
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 30) {
    b.fx = b.vx / sp;
    b.fy = b.vy / sp;
  }

  // a snowball is packed by standing still with empty hands
  if (!b.ball && b.diveMs <= 0 && b.catchMs <= 0 && b.ix === 0 && b.iy === 0 && sp < SCOOP_STILL) {
    b.scoopMs += TICK_MS;
    if (b.scoopMs >= (b.jailed ? JAIL_SCOOP_MS : SCOOP_MS)) {
      b.ball = true;
      b.scoopMs = 0;
      did |= DID_SCOOP;
    }
  } else b.scoopMs = 0;

  if (b.winding) b.windMs = Math.min(CHARGE_MS, b.windMs + TICK_MS);
  return did;
}

/** A body's bits, for snapshots. */
export function moverFlags(b: Mover): number {
  return (
    (b.team === 1 ? F_TEAM1 : 0) |
    (b.jailed ? F_JAIL : 0) |
    (b.ball ? F_BALL : 0) |
    (b.winding ? F_WIND : 0) |
    (b.diveMs > 0 ? F_DIVE : 0) |
    (b.catchMs > 0 ? F_CATCH : 0) |
    (b.scoopMs > 0 ? F_SCOOP : 0)
  );
}
