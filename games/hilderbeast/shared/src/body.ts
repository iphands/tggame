/**
 * One body, for one tick: the stick, the boosts, the timers that hold it still, the floor under
 * it. The server runs this for everybody and adds what only it can know (catches, bumps, chores,
 * who is told what); a client runs the very same for its own body, ahead of the server, from
 * what the last snapshot said of it (`SelfSnap`). So anything these functions read must travel in
 * that snapshot, and a change to how a body moves goes here, never in one side only.
 *
 * Pure: time is the tick, and nothing here knows of any other body.
 */
import {
  BEAST_BOOST_COOLDOWN_MS,
  BEAST_BOOST_MS,
  CREAK_EVERY_MS,
  DASH_COOLDOWN_MS,
  DASH_MS,
  ENERGY_DRAIN_PER_S,
  ENERGY_MAX,
  ENERGY_TO_START,
  EXIT_R,
  F_BEAST,
  F_BOOST,
  F_CONVERT,
  F_DASH,
  F_FLUNG,
  F_GHOST,
  F_HELD,
  F_HURT,
  F_OUT,
  F_PORTAL,
  F_SLOW,
  F_WINDED,
  HURT_MS,
  PILL_R,
  SPIKE_ENERGY,
  TICK_MS,
  TILE,
} from './constants.js';
import { SPIKES_UP, T_CREAK, T_GOO, T_SPIKE, kindAt, spikesAt, type GameMap, type Spot } from './map.js';
import { moveBody, speedOf, unit } from './sim.js';
import type { Role } from './types.js';

/** What of a body its own movement reads and writes. */
export type Mover = {
  role: Role;
  x: number;
  y: number;
  /** The way it faces: the last way it moved. */
  fx: number;
  fy: number;
  /** The controls in force: stick, boost button, action button. */
  ix: number;
  iy: number;
  boostHeld: boolean;
  actHeld: boolean;
  /**
   * A button went down since the last tick. Noted the moment the controls arrive, so a tap that
   * is down and up again between two ticks (a quick thumb, or a stall letting both go at once)
   * still counts; and seen by one tick only.
   */
  boostTap: boolean;
  actTap: boolean;
  /** A Cousin's energy. */
  energy: number;
  /** True while a boost is on (either role). */
  boosting: boolean;
  /** A Beast's burst: time left of it, and time until the next one. */
  boostMs: number;
  boostWaitMs: number;
  /** A Beast's dash: time left of it, and time until the next one. */
  dashMs: number;
  dashWaitMs: number;
  /** Time left frozen while turning into a Beast. */
  convertMs: number;
  /** Time left out of sight between two Beast doors. */
  portalMs: number;
  /** Time left held in the den. */
  heldMs: number;
  /** Time left winded by a catch or a ghost's bump (Escape): slow, and no boosts. It runs on in the air. */
  windedMs: number;
  /** A Cousin in goo right now. */
  slow: boolean;
  /** Time left limping after the spikes; while it lasts they cannot hurt again. */
  hurtMs: number;
  /** Time until this Cousin can set off another creaky board. */
  creakMs: number;
  /** Thrown by a bump: time left in the air, and how fast it is going each way. */
  flingMs: number;
  flingX: number;
  flingY: number;
  /** Got out: no longer in the house. */
  out: boolean;
  /** Caught in Escape: a ghost. Roams through walls and touches nothing. */
  ghost: boolean;
};

/** The house and the round's speed setting. */
export type Ground = { readonly map: GameMap; readonly pace: number };

/** What a tick did to a body that somebody may want to hear of (bits). */
/** A Beast began its dash, or its burst. */
export const DID_DASH = 1;
export const DID_BURST = 2;
/** A Cousin's boost came on; or the button went down with too little in the tank. */
export const DID_BOOST = 4;
export const DID_EMPTY = 8;
/** It finished turning into a Beast; it came out of a Beast door. */
export const DID_TURNED = 16;
export const DID_ARRIVED = 32;
/** The spikes got it. */
export const DID_HURT = 64;
/** It was free to steer this tick (not held, turning, thrown, or a ghost). */
export const DID_STEER = 128;
/** A board creaked under it, and the Beasts heard. */
export const DID_CREAK = 256;

/** Take a player's controls. The stick is cut down to length 1. */
export function applyControls(b: Mover, x: number, y: number, boost: boolean, act: boolean): void {
  const u = unit(x, y);
  b.ix = u.x;
  b.iy = u.y;
  if (boost && !b.boostHeld) b.boostTap = true;
  if (act && !b.actHeld) b.actTap = true;
  b.boostHeld = boost;
  b.actHeld = act;
}

/** May this body act on its own right now? */
export function isFree(b: Mover): boolean {
  return !b.out && b.convertMs <= 0 && b.portalMs <= 0 && b.heldMs <= 0 && b.flingMs <= 0;
}

/** The `F_…` bits a body's own state gives it: what `speedOf` reads, and what everyone may see of it. */
export function moverFlags(b: Mover): number {
  let f = 0;
  if (b.role === 'beast') f |= F_BEAST;
  if (b.boosting && (b.role === 'beast' || b.ix !== 0 || b.iy !== 0)) f |= F_BOOST;
  if (b.dashMs > 0) f |= F_DASH;
  if (b.convertMs > 0) f |= F_CONVERT;
  if (b.portalMs > 0) f |= F_PORTAL;
  if (b.heldMs > 0) f |= F_HELD;
  if (b.windedMs > 0) f |= F_WINDED;
  if (b.out) f |= F_OUT;
  if (b.ghost) f |= F_GHOST;
  if (b.flingMs > 0) f |= F_FLUNG;
  if (b.slow) f |= F_SLOW;
  if (b.hurtMs > 0 && b.role === 'cousin' && !b.ghost) f |= F_HURT;
  return f;
}

/** Move a body by one tick. Returns `DID_…` bits. */
export function stepMover(b: Mover, g: Ground): number {
  if (b.out) return 0;
  const dtS = TICK_MS / 1000;
  if (b.heldMs > 0) b.heldMs -= TICK_MS;
  if (b.windedMs > 0) b.windedMs -= TICK_MS;
  if (b.boostWaitMs > 0) b.boostWaitMs -= TICK_MS;
  if (b.dashWaitMs > 0) b.dashWaitMs -= TICK_MS;
  if (b.convertMs > 0) {
    b.convertMs -= TICK_MS;
    return b.convertMs <= 0 ? DID_TURNED : 0;
  }
  if (b.portalMs > 0) {
    b.portalMs -= TICK_MS;
    return b.portalMs <= 0 ? DID_ARRIVED : 0;
  }
  if (b.heldMs > 0) return 0;

  // thrown by a bump (the ghost back through the walls, the Beast away until a wall stops her):
  // it goes where it was thrown, whatever the stick says
  if (b.flingMs > 0) {
    b.flingMs -= TICK_MS;
    moveBody(b, b.flingX * dtS, b.flingY * dtS, g.map, b.ghost);
    return 0;
  }
  if (b.ghost) {
    // otherwise a ghost only drifts: no boosts, no doors, and walls are nothing to it
    if (b.ix !== 0 || b.iy !== 0) {
      const d = Math.hypot(b.ix, b.iy);
      b.fx = b.ix / d;
      b.fy = b.iy / d;
      const speed = speedOf(F_GHOST, g.pace);
      moveBody(b, b.ix * speed * dtS, b.iy * speed * dtS, g.map, true);
    }
    return 0;
  }

  let did = DID_STEER;
  const moving = b.ix !== 0 || b.iy !== 0;
  if (b.role === 'beast') {
    // the burst
    if (b.boostMs > 0) {
      b.boostMs -= TICK_MS;
      if (b.boostMs <= 0) b.boosting = false;
    } else if (b.boostTap && b.boostWaitMs <= 0 && b.windedMs <= 0) {
      b.boosting = true;
      b.boostMs = BEAST_BOOST_MS;
      b.boostWaitMs = BEAST_BOOST_COOLDOWN_MS;
      did |= DID_BURST;
    }
    // the dash: the smaller boost, on the action button
    if (b.dashMs > 0) b.dashMs -= TICK_MS;
    else if (b.actTap && b.dashWaitMs <= 0 && b.windedMs <= 0) {
      b.dashMs = DASH_MS;
      b.dashWaitMs = DASH_COOLDOWN_MS;
      did |= DID_DASH;
    }
  } else {
    if (b.boosting) {
      if (!b.boostHeld || b.energy <= 0 || b.hurtMs > 0) b.boosting = false;
    } else if (b.boostHeld && b.energy >= ENERGY_TO_START && b.hurtMs <= 0) {
      b.boosting = true;
      if (moving) did |= DID_BOOST;
    } else if (b.boostTap) did |= DID_EMPTY;
    // standing still with the button down costs nothing
    if (b.boosting && moving) b.energy = Math.max(0, b.energy - ENERGY_DRAIN_PER_S * dtS);
  }

  if (moving) {
    const d = Math.hypot(b.ix, b.iy);
    b.fx = b.ix / d;
    b.fy = b.iy / d;
  }
  const speed = speedOf(moverFlags(b), g.pace);
  if (moving && speed > 0) moveBody(b, b.ix * speed * dtS, b.iy * speed * dtS, g.map);
  return did;
}

/**
 * What the floor does to a body standing on it, at round time `timeMs`: the limp wears off, goo
 * slows a Cousin, spikes that are up hurt one, a creaky board gives a moving one away. Beasts and
 * ghosts are spared. Returns `DID_HURT` or `DID_CREAK` when it did.
 */
export function stepFloor(b: Mover, g: Ground, timeMs: number): number {
  if (b.hurtMs > 0) b.hurtMs -= TICK_MS;
  if (b.creakMs > 0) b.creakMs -= TICK_MS;
  if (b.role !== 'cousin' || b.ghost || !isFree(b)) {
    b.slow = false;
    return 0;
  }
  const kind = kindAt(g.map, b.x, b.y);
  b.slow = kind === T_GOO;
  if (kind === T_CREAK && b.creakMs <= 0 && (b.ix !== 0 || b.iy !== 0)) {
    b.creakMs = CREAK_EVERY_MS;
    return DID_CREAK;
  }
  if (kind !== T_SPIKE || b.hurtMs > 0 || spikesAt(timeMs, Math.floor(b.x / TILE), Math.floor(b.y / TILE)) !== SPIKES_UP) return 0;
  b.hurtMs = HURT_MS;
  b.energy = Math.max(0, b.energy - SPIKE_ENERGY);
  b.boosting = false;
  return DID_HURT;
}

/** The tick is over: a press that nothing took is gone. Called every tick, also while the round stands still. */
export function endTick(b: Mover): void {
  b.boostTap = b.actTap = false;
}

/** Would this body take a pill lying there? A full Cousin leaves it for someone else. */
export function wantsPill(b: Mover, pill: Spot): boolean {
  return b.role === 'cousin' && !b.out && !b.ghost && b.energy < ENERGY_MAX && Math.hypot(pill.x - b.x, pill.y - b.y) <= PILL_R;
}

/** Is this Cousin touching one of these open exits? */
export function atExit(b: Mover, ways: readonly Spot[]): boolean {
  return b.role === 'cousin' && !b.out && !b.ghost && ways.some((e) => Math.hypot(e.x - b.x, e.y - b.y) <= EXIT_R);
}
