/**
 * One tick of riding, as the server runs it and as the client replays it: speed (boost,
 * brake, slipstream), reaching the next cell, and what is found there. Pure: the floor is passed in, and
 * whoever calls decides what a crash, a claimed cell or a corner means to them (`Hooks`).
 */
import {
  BOOST_GAIN,
  BOOST_SECONDS,
  BRAKE_GAIN,
  BRAKE_MAX,
  BRAKE_RELEASE,
  BRAKE_SECONDS,
  BUST_COST,
  BUST_MS,
  ENERGY_REFILL_SECONDS,
  EXTRA_DECAY,
  EXTRA_MAX,
  SKID_CELLS,
  SKID_PING_MAX_MS,
  SKID_REFILL_MS,
  SLIP_GAIN,
  SLIP_REACH,
  TICK_HZ,
  TICK_MS,
  TURN_LEAD_MIN_CELLS,
  TURN_LEAD_MS,
  TURN_QUEUE_SERVER,
} from './constants.js';
import { DX, DY, arriveAndTurn, isDue, queueTurn, type Rider } from './sim.js';
import type { How } from './types.js';

/** What a cell holds: 0 for nothing, `WALL`, or 1 + the index of the bike whose line runs through it. */
export const WALL = 255;

/** The brake pressed or let go, from this sim time on. */
export type Brake = { on: boolean; t: number };

export type Bike = Rider & {
  /** Its place in `Floor.bikes`; cells of its line hold `idx + 1`. */
  idx: number;
  alive: boolean;
  /** The bar, 0 to 1. */
  energy: number;
  /** Speed above the pace (or, braking, below it), as a share of it. */
  extra: number;
  /** Cells per second right now; 0 while standing. */
  speed: number;
  boosting: boolean;
  /** The brake is held; and the presses and releases still to come, in order. */
  braking: boolean;
  brakes: Brake[];
  /** Left of the buster. */
  bustMs: number;
  /** The sim time the buster is to go off at, or 0. */
  bustAt: number;
  slipping: boolean;
  /** The tick it last arrived in a cell. */
  arrivedAt: number;
  /** The cell count at its newest corner, and how many cells in a row it has laid line in since it last crossed one. */
  cornerOdo: number;
  fresh: number;
  /** A turn this late (in ms) is still taken where it was made. */
  lateMs: number;
  /** Ridden on by guesswork (a client's idea of where a rival is headed): it lays no line and is in nobody's way. */
  ghost?: boolean;
  /** How long it has been held at the face of something, in ms; 0 while it rides. */
  heldMs: number;
  /** What is left of its skid, 0 to 1, and how long a whole one is. */
  skid: number;
  skidMs: number;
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
  /** Ticks stepped so far, and the sim time at the end of the one being stepped. */
  tick: number;
  now: number;
};

export type Hooks<B extends Bike = Bike> = {
  /** The bike's skid ran out: it is out. `by` is whose line (or nose) it was, if anybody's. */
  crash(b: B, by: B | null, how: How): void;
  /** It took a turn on arriving in the cell it is now in. */
  turned(b: B): void;
  /** It laid a cell of line. */
  claimed?(b: B): void;
  /** A turn that came late took it off this cell again, which is now empty. */
  freed?(b: B, cell: number): void;
  /** Busting, it rode into a cell of somebody else's line, which stays theirs. */
  crossed?(b: B, cell: number): void;
  /** Its buster went off. */
  busted?(b: B): void;
  /** It was held, and got away. */
  released?(b: B): void;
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

/** Spend half a bar on passing through lines for a moment. False when it cannot. */
export function setOff(b: Bike): boolean {
  if (b.bustMs > 0 || b.energy < BUST_COST) return false;
  b.energy -= BUST_COST;
  b.bustMs = BUST_MS;
  return true;
}

/**
 * The brake was pressed or let go `ticks` ago and is only heard of now (it sat in a stall): put the
 * bike where it would be had it been heard in time, as a late turn is. The bike is taken to have
 * ridden steadily since. Going back it frees cells it laid itself, and never rounds a corner.
 */
function makeGood<B extends Bike>(f: Floor<B>, b: B, ticks: number, hooks: Hooks<B>): void {
  const dt = TICK_MS / 1000;
  const was = b.extra;
  // what the bar did in each of those ticks, to be undone
  const did = b.braking ? (b.energy > 0 ? -dt / BRAKE_SECONDS : 0) : b.boosting ? 0 : dt / ENERGY_REFILL_SECONDS;
  for (let i = ticks; i > 0; i--) {
    while (b.brakes.length && f.now - i * TICK_MS >= b.brakes[0].t - 2) b.braking = b.brakes.shift()!.on;
    if (b.braking && b.energy > 0) {
      b.energy = Math.max(0, b.energy - did - dt / BRAKE_SECONDS);
      b.extra = Math.max(-BRAKE_MAX, b.extra - BRAKE_GAIN * dt);
    } else {
      b.energy = Math.min(1, b.energy - did + (b.braking || b.boosting ? 0 : dt / ENERGY_REFILL_SECONDS));
      if (b.extra < 0) b.extra = Math.min(0, b.extra + BRAKE_RELEASE * dt);
    }
    b.p += (b.extra - was) * f.base * dt;
  }
  while (b.p < 0 && b.odo > b.cornerOdo && b.fresh > 0) {
    const cell = b.y * f.w + b.x;
    if (f.occ[cell] === b.idx + 1) {
      f.occ[cell] = 0;
      hooks.freed?.(b, cell);
    }
    b.x -= DX[b.dir];
    b.y -= DY[b.dir];
    b.odo--;
    b.fresh--;
    b.p += 1;
  }
  b.p = Math.max(0, b.p);
}

/** The bar, the speed it buys or takes off, and the buster running down. */
function power<B extends Bike>(f: Floor<B>, b: B, dt: number, hooks: Hooks<B>): void {
  if (b.bustMs > 0) b.bustMs -= dt * 1000;
  if (b.bustAt && f.now >= b.bustAt - 2) {
    b.bustAt = 0;
    if (setOff(b)) hooks.busted?.(b);
  }
  if (b.brakes.length && b.speed > 0 && b.heldMs <= 0) {
    const late = Math.floor((Math.min(b.lateMs, f.now - b.brakes[0].t) + 2) / TICK_MS);
    if (late > 0) makeGood(f, b, late, hooks);
  }
  while (b.brakes.length && f.now >= b.brakes[0].t - 2) b.braking = b.brakes.shift()!.on;
  // standing at a wall earns nothing and costs nothing
  if (b.heldMs > 0) return;
  b.skid = Math.min(1, b.skid + (dt * 1000) / SKID_REFILL_MS);
  let gain = 0;
  // both held: the brake wins, and only the brake is paid for
  const braking = b.braking && b.energy > 0;
  if (braking) b.energy = Math.max(0, b.energy - dt / BRAKE_SECONDS);
  else if (b.boosting && b.energy > 0) {
    b.energy = Math.max(0, b.energy - dt / BOOST_SECONDS);
    gain += BOOST_GAIN;
  } else if (!b.boosting && !b.braking) b.energy = Math.min(1, b.energy + dt / ENERGY_REFILL_SECONDS);
  b.slipping = f.slip && besideALine(f, b);
  if (b.slipping) {
    gain += SLIP_GAIN;
    hooks.slipped?.(b);
  }
  if (braking) b.extra = Math.max(-BRAKE_MAX, b.extra - BRAKE_GAIN * dt);
  else if (b.extra < 0) b.extra = Math.min(0, b.extra + (BRAKE_RELEASE + gain) * dt);
  else b.extra = gain > 0 ? Math.min(EXTRA_MAX, b.extra + gain * dt) : Math.max(0, b.extra - EXTRA_DECAY * dt);
  b.speed = f.base * (1 + b.extra);
}

/** How long a whole skid is for a bike at this pace whose rider is this far away. */
export const skidFor = (base: number, pingMs: number): number => (SKID_CELLS * 1000) / base + Math.min(SKID_PING_MAX_MS, Math.max(0, pingMs));

function release<B extends Bike>(b: B, hooks: Hooks<B>): void {
  if (b.heldMs <= 0) return;
  b.heldMs = 0;
  hooks.released?.(b);
}

/** Another bike that wants the very cell this one does, or has its nose in it: neither may have it. */
function rivalFor<B extends Bike>(f: Floor<B>, b: B, what: number, nx: number, ny: number): B | null {
  if (what === WALL) return null;
  if (what) {
    const o = f.bikes[what - 1];
    return o !== b && o.alive && o.x === nx && o.y === ny && (o.dir + 2) % 4 === b.dir ? o : null;
  }
  for (const o of f.bikes) if (o !== b && o.alive && !o.ghost && o.p >= 1 && o.bustMs <= 0 && o.x + DX[o.dir] === nx && o.y + DY[o.dir] === ny) return o;
  return null;
}

/** Ride into the next cell, unless something is there. True when the bike moved or turned. */
function arrive<B extends Bike>(f: Floor<B>, b: B, hooks: Hooks<B>): boolean {
  const nx = b.x + DX[b.dir];
  const ny = b.y + DY[b.dir];
  const what = cellAt(f, nx, ny);
  if (what === WALL || (b.bustMs <= 0 && (what || rivalFor(f, b, what, nx, ny)))) {
    // a turn that is waiting is taken here, in front of it
    const t = b.queue[0];
    if (!t || t.at > b.odo + 1 || (!isDue(t, f.now) && b.skid > 0)) return false;
    b.queue.shift();
    // how long it has stood here, to the very moment, whatever tick that fell in
    const stood = b.heldMs + ((b.p - 1) / b.speed) * 1000;
    b.dir = t.d;
    b.cornerOdo = b.odo;
    // (no better that way: it is still held, and its skid goes on running out)
    if (b.bustMs > 0 || !cellAt(f, b.x + DX[b.dir], b.y + DY[b.dir])) {
      // from the middle of the cell, and as far on as it would be had the turn not come late
      const since = t.t === undefined ? stood : Math.min(stood, Math.max(0, f.now - t.t));
      b.p = (Math.min(b.lateMs, since) / 1000) * b.speed;
      release(b, hooks);
    }
    hooks.turned(b);
    return true;
  }
  release(b, hooks);
  b.p -= 1;
  b.x = nx;
  b.y = ny;
  b.arrivedAt = f.tick;
  if (b.ghost) b.fresh = 0;
  else if (!what) {
    f.occ[ny * f.w + nx] = b.idx + 1;
    b.fresh++;
    hooks.claimed?.(b);
  } else {
    b.fresh = 0;
    if (what !== b.idx + 1) hooks.crossed?.(b, ny * f.w + nx);
  }
  if (arriveAndTurn(b, f.now)) {
    b.cornerOdo = b.odo;
    hooks.turned(b);
  }
  return true;
}

/** A held bike with nothing left of its skid is out; two held by each other go together, when both are done. */
function settle<B extends Bike>(f: Floor<B>, b: B, hooks: Hooks<B>): void {
  const nx = b.x + DX[b.dir];
  const ny = b.y + DY[b.dir];
  const what = cellAt(f, nx, ny);
  const o = rivalFor(f, b, what, nx, ny);
  if (o) {
    if (o.heldMs > 0 && o.skid > 0) return;
    hooks.crash(o, b, 'headon');
    return hooks.crash(b, o, 'headon');
  }
  if (what === WALL) return hooks.crash(b, null, 'wall');
  if (!what) return; // it has just come free
  const by = f.bikes[what - 1];
  hooks.crash(b, by, by === b ? 'own' : 'line');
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
  if (((k + b.p) / b.speed) * 1000 + b.heldMs > b.lateMs) return false;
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
  // the time it was held is riding it would have done
  b.p += k + (b.heldMs / 1000) * b.speed;
  b.dir = d;
  hooks.turned(b);
  release(b, hooks);
  return true;
}

/** Ask for a turn in the `at`-th cell (0: the next one), be it ahead of the bike or just behind it. False when refused. */
export function bookTurn<B extends Bike>(f: Floor<B>, b: B, d: number, at: number, hooks: Hooks<B>, t?: number): boolean {
  if (t === undefined && at > 0 && at <= b.odo && !b.queue.length && takeBack(f, b, d, at, hooks)) return true;
  const reach = Math.max(TURN_LEAD_MIN_CELLS, Math.ceil(((b.speed || f.base) * TURN_LEAD_MS) / 1000));
  return queueTurn(b, d, at, reach, TURN_QUEUE_SERVER, t) > 0;
}

/**
 * Every bike still riding moves on by one tick; `f.tick` is the tick being stepped. A client
 * replaying up to a moment between two ticks ends on a shorter step (`dt`, in seconds).
 */
export function stepBikes<B extends Bike>(f: Floor<B>, hooks: Hooks<B>, dt = 1 / TICK_HZ): void {
  // everybody moves before anybody arrives, so that two bikes into one cell are seen to be two
  for (const b of f.bikes) {
    if (!b.alive) continue;
    power(f, b, dt, hooks);
    b.p += b.speed * dt;
  }
  for (const b of f.bikes) {
    if (!b.alive) continue;
    while (b.p >= 1 && arrive(f, b, hooks));
    if (b.p < 1) continue;
    const ms = Math.max(0.001, ((b.p - 1) / b.speed) * 1000);
    b.p = 1;
    b.heldMs += ms;
    b.skid = Math.max(0, b.skid - ms / b.skidMs);
  }
  for (const b of f.bikes) if (b.alive && b.heldMs > 0 && b.p >= 1 && b.skid <= 0) settle(f, b, hooks);
}
