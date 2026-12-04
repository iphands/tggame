/**
 * One tick of riding, as the server runs it and as the client replays it: speed (boost,
 * slipstream), reaching the next cell, and what is found there. Pure: the floor is passed in, and
 * whoever calls decides what a crash, a claimed cell or a corner means to them (`Hooks`).
 */
import {
  BOOST_GAIN,
  BOOST_SECONDS,
  ENERGY_REFILL_SECONDS,
  EXTRA_DECAY,
  EXTRA_MAX,
  SLIP_GAIN,
  SLIP_REACH,
  TICK_HZ,
  TURN_LEAD_MIN_CELLS,
  TURN_LEAD_MS,
  TURN_QUEUE_SERVER,
} from './constants.js';
import { DX, DY, arriveAndTurn, queueTurn, type Rider } from './sim.js';
import type { How } from './types.js';

/** What a cell holds: 0 for nothing, `WALL`, or 1 + the index of the bike whose line runs through it. */
export const WALL = 255;

export type Bike = Rider & {
  /** Its place in `Floor.bikes`; cells of its line hold `idx + 1`. */
  idx: number;
  alive: boolean;
  /** The bar, 0 to 1. */
  energy: number;
  /** Speed above the pace, as a share of it. */
  extra: number;
  /** Cells per second right now; 0 while standing. */
  speed: number;
  boosting: boolean;
  /** Left of the buster. */
  bustMs: number;
  slipping: boolean;
  /** The tick it last arrived in a cell. */
  arrivedAt: number;
  /** The cell count at its newest corner, and how many cells in a row it has laid line in since it last crossed one. */
  cornerOdo: number;
  fresh: number;
  /** A turn this late (in ms) is still taken where it was made. */
  lateMs: number;
};

export type Floor<B extends Bike = Bike> = {
  readonly w: number;
  readonly h: number;
  /** What every cell holds. */
  readonly occ: Uint8Array;
  readonly bikes: B[];
  /** The pace, in cells per second. */
  readonly base: number;
  /** Riding beside somebody else's line speeds a bike up. */
  readonly slip: boolean;
  /** Ticks stepped so far. */
  tick: number;
};

export type Hooks<B extends Bike = Bike> = {
  /** The bike went into something: `by` is whose line (or nose) it was, if anybody's. */
  crash(b: B, by: B | null, how: How): void;
  /** It took a turn on arriving in the cell it is now in. */
  turned(b: B): void;
  /** It laid a cell of line. */
  claimed?(b: B): void;
  /** A turn that came late took it off this cell again, which is now empty. */
  freed?(b: B, cell: number): void;
  /** Busting, it rode into a cell of somebody else's line, which stays theirs. */
  crossed?(b: B, cell: number): void;
  /** It spent this tick beside somebody else's line. */
  slipped?(b: B): void;
};

/** What is in a cell; everything beyond the floor is wall. */
export function cellAt(f: Floor, x: number, y: number): number {
  return x < 0 || y < 0 || x >= f.w || y >= f.h ? WALL : f.occ[y * f.w + x];
}

/** Somebody else's line within reach on either side. A wall, or the rider's own line, blocks the view. */
export function besideALine(f: Floor, b: Bike): boolean {
  for (const side of [1, 3]) {
    const d = (b.dir + side) % 4;
    for (let k = 1; k <= SLIP_REACH; k++) {
      const what = cellAt(f, b.x + DX[d] * k, b.y + DY[d] * k);
      if (!what) continue;
      if (what !== WALL && what !== b.idx + 1) return true;
      break;
    }
  }
  return false;
}

/** The bar, the extra speed it buys, and the buster running down. */
function power<B extends Bike>(f: Floor<B>, b: B, dt: number, hooks: Hooks<B>): void {
  let gain = 0;
  if (b.boosting && b.energy > 0) {
    b.energy = Math.max(0, b.energy - dt / BOOST_SECONDS);
    gain += BOOST_GAIN;
  } else if (!b.boosting) b.energy = Math.min(1, b.energy + dt / ENERGY_REFILL_SECONDS);
  b.slipping = f.slip && besideALine(f, b);
  if (b.slipping) {
    gain += SLIP_GAIN;
    hooks.slipped?.(b);
  }
  b.extra = gain > 0 ? Math.min(EXTRA_MAX, b.extra + gain * dt) : Math.max(0, b.extra - EXTRA_DECAY * dt);
  b.speed = f.base * (1 + b.extra);
  if (b.bustMs > 0) b.bustMs -= dt * 1000;
}

/** The bike reaches the next cell: crash, or claim it and take any waiting turn. */
function arrive<B extends Bike>(f: Floor<B>, b: B, hooks: Hooks<B>): void {
  const nx = b.x + DX[b.dir];
  const ny = b.y + DY[b.dir];
  const what = cellAt(f, nx, ny);
  if (what === WALL) return hooks.crash(b, null, 'wall');
  if (what && b.bustMs <= 0) {
    const other = f.bikes[what - 1];
    // two bikes into one cell, nose to nose or in the same instant: both go, and nobody gets the credit
    const headOn = other !== b && other.alive && other.x === nx && other.y === ny && (other.arrivedAt === f.tick || (other.dir + 2) % 4 === b.dir);
    if (headOn) {
      hooks.crash(other, b, 'headon');
      return hooks.crash(b, other, 'headon');
    }
    return hooks.crash(b, other, other === b ? 'own' : 'line');
  }
  b.x = nx;
  b.y = ny;
  b.arrivedAt = f.tick;
  if (!what) {
    f.occ[ny * f.w + nx] = b.idx + 1;
    b.fresh++;
    hooks.claimed?.(b);
  } else {
    b.fresh = 0;
    if (what !== b.idx + 1) hooks.crossed?.(b, ny * f.w + nx);
  }
  if (arriveAndTurn(b)) {
    b.cornerOdo = b.odo;
    hooks.turned(b);
  }
}

/**
 * A turn for a cell the bike has already left: take the bike back there, turn it, and let it ride
 * the same distance the new way (on the next step, so a second turn right behind this one is in
 * time). Only this bike moves, only along the straight it is on, and only over cells it laid
 * itself. Nobody who hit the line it takes back is brought back. False when it is too late.
 */
function takeBack<B extends Bike>(f: Floor<B>, b: B, d: number, at: number, hooks: Hooks<B>): boolean {
  const k = b.odo - at;
  if ((b.dir + d) % 2 === 0 || at <= b.cornerOdo || k > b.fresh || b.speed <= 0) return false;
  if (((k + b.p) / b.speed) * 1000 > b.lateMs) return false;
  for (let i = 0; i < k; i++) {
    const cell = b.y * f.w + b.x;
    if (f.occ[cell] === b.idx + 1) {
      f.occ[cell] = 0;
      hooks.freed?.(b, cell);
    }
    b.x -= DX[b.dir];
    b.y -= DY[b.dir];
  }
  b.odo = b.cornerOdo = at;
  b.fresh -= k;
  b.p += k;
  b.dir = d;
  hooks.turned(b);
  return true;
}

/** Ask for a turn in the `at`-th cell (0: the next one), be it ahead of the bike or just behind it. False when refused. */
export function bookTurn<B extends Bike>(f: Floor<B>, b: B, d: number, at: number, hooks: Hooks<B>): boolean {
  if (at > 0 && at <= b.odo && !b.queue.length && takeBack(f, b, d, at, hooks)) return true;
  const reach = Math.max(TURN_LEAD_MIN_CELLS, Math.ceil(((b.speed || f.base) * TURN_LEAD_MS) / 1000));
  return queueTurn(b, d, at, reach, TURN_QUEUE_SERVER) > 0;
}

/**
 * Every bike still riding moves on by one tick; `f.tick` is the tick being stepped. A client
 * replaying up to a moment between two ticks ends on a shorter step (`dt`, in seconds).
 */
export function stepBikes<B extends Bike>(f: Floor<B>, hooks: Hooks<B>, dt = 1 / TICK_HZ): void {
  for (const b of f.bikes) {
    if (!b.alive) continue;
    power(f, b, dt, hooks);
    b.p += b.speed * dt;
    while (b.alive && b.p >= 1) {
      b.p -= 1;
      arrive(f, b, hooks);
    }
  }
}
