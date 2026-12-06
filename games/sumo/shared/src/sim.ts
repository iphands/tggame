/**
 * The rules both sides must agree on: the server runs them every tick, and the client predicts
 * its own body with the very same functions. Pure: no state beyond what it is given.
 */
import {
  ACCEL,
  BODY_MASS,
  BODY_R,
  DASH_IMPULSE,
  FEATHER_MASS,
  FEATHER_SCALE,
  FEATHER_SPEED,
  FRICTION,
  FLAG_FEATHER,
  FLAG_GREASE,
  FLAG_HEAVY,
  FLAG_OVER,
  GREASE_FRICTION,
  HEAVY_MASS,
  HEAVY_SCALE,
  MAX_SPEED,
  OVER_DASH,
} from './constants.js';

/** Everything the physics reads about a body: where it is, how it moves, where it heads. */
export type BodyState = {
  x: number;
  y: number;
  /** Velocity, world units per second. */
  vx: number;
  vy: number;
  /** The aim point: where this body is trying to head. */
  ax: number;
  ay: number;
};

/** Mass, friction and acceleration share for whatever a body is carrying right now. */
export function tuning(flags: number): { mass: number; friction: number; speed: number } {
  return {
    mass: BODY_MASS * (flags & FLAG_HEAVY ? HEAVY_MASS : flags & FLAG_FEATHER ? FEATHER_MASS : 1),
    friction: FRICTION * (flags & FLAG_GREASE ? GREASE_FRICTION : 1),
    speed: flags & FLAG_FEATHER ? FEATHER_SPEED : 1,
  };
}

/** How big a body with these flags is. */
export function bodyRadius(flags: number): number {
  return BODY_R * (flags & FLAG_HEAVY ? HEAVY_SCALE : flags & FLAG_FEATHER ? FEATHER_SCALE : 1);
}

/** Move a body towards its aim point for `dtS` seconds: accelerate, decay, cap, integrate. */
export function stepBody(b: BodyState, flags: number, dtS: number): void {
  const t = tuning(flags);
  const dx = b.ax - b.x;
  const dy = b.ay - b.y;
  const d = Math.hypot(dx, dy);
  if (d > 1) {
    const a = (ACCEL * t.speed * dtS) / d;
    b.vx += dx * a;
    b.vy += dy * a;
  }
  const damp = Math.exp(-t.friction * dtS);
  b.vx *= damp;
  b.vy *= damp;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > MAX_SPEED) {
    b.vx *= MAX_SPEED / sp;
    b.vy *= MAX_SPEED / sp;
  }
  b.x += b.vx * dtS;
  b.y += b.vy * dtS;
}

/** Lunge towards the aim point, `mult` times the usual impulse. False when there is nowhere to go. */
export function applyDash(b: BodyState, mult = 1): boolean {
  const dx = b.ax - b.x;
  const dy = b.ay - b.y;
  const d = Math.hypot(dx, dy);
  if (d <= 1) return false;
  const k = (DASH_IMPULSE * mult) / d;
  b.vx += dx * k;
  b.vy += dy * k;
  return true;
}

/**
 * Two bodies overlapping: push them apart by weight, then pass momentum along. Returns the
 * closing speed when they actually hit, and 0 when they were already separating.
 */
export function collideBodies(a: BodyState, b: BodyState, ra: number, rb: number, ma: number, mb: number, restitution: number): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const min = ra + rb;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return 0;
  const d = Math.sqrt(d2);
  const nx = d > 0.001 ? dx / d : 1;
  const ny = d > 0.001 ? dy / d : 0;
  const over = min - d;
  a.x -= nx * over * (mb / (ma + mb));
  a.y -= ny * over * (mb / (ma + mb));
  b.x += nx * over * (ma / (ma + mb));
  b.y += ny * over * (ma / (ma + mb));
  const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (closing >= 0) return 0;
  const j = (-(1 + restitution) * closing) / (1 / ma + 1 / mb);
  a.vx -= (j / ma) * nx;
  a.vy -= (j / ma) * ny;
  b.vx += (j / mb) * nx;
  b.vy += (j / mb) * ny;
  return -closing;
}

/** True when a body's centre has gone past the rim of a ring: it is falling. */
export const offRing = (x: number, y: number, cx: number, cy: number, r: number, margin: number): boolean =>
  Math.hypot(x - cx, y - cy) > r + margin;

/** Where body `i` of `n` starts: evenly spread on a ring inside the real one, facing in. */
export function startPos(i: number, n: number, cx: number, cy: number, ringR: number): { x: number; y: number } {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2;
  const ring = n === 1 ? 0 : ringR * 0.55;
  return { x: cx + Math.cos(a) * ring, y: cy + Math.sin(a) * ring };
}

/** The dash strength for a body: overcharged while it carries that power. */
export const dashMult = (flags: number): number => (flags & FLAG_OVER ? OVER_DASH : 1);
