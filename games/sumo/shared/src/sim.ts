/**
 * The rules both sides must agree on: the server runs them every tick, and the client predicts
 * its own body with the very same functions. Pure: no state beyond what it is given.
 */
import {
  ACCEL,
  BLAST_MAX,
  BLAST_MIN,
  BODY_MASS,
  BODY_R,
  CHARGE_REF,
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
  KNOCKBACK_RULE,
  MAX_SPEED,
  OVER_DASH,
  type Knockback,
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

/**
 * A body meeting a fixed bumper: pushed clear of it, and — when it arrives faster than `minPop` —
 * fired back along the normal with the bumper's own kick added on top, the way a pinball bumper
 * puts energy into the ball. A graze (slower than `minPop`, or already separating) only gets pushed
 * clear and stopped against the bumper, so a body can lean on one or slide along it. Returns the
 * pop: the closing speed when the bumper fired, 0 otherwise.
 */
export function collideBumper(b: BodyState, bx: number, by: number, br: number, r: number, restitution: number, kick: number, minPop: number): number {
  const dx = b.x - bx;
  const dy = b.y - by;
  const min = br + r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return 0;
  const d = Math.sqrt(d2);
  // the normal, from the bumper's middle out to the body
  const nx = d > 0.001 ? dx / d : 1;
  const ny = d > 0.001 ? dy / d : 0;
  const over = min - d;
  b.x += nx * over;
  b.y += ny * over;
  const closing = -(b.vx * nx + b.vy * ny); // positive when the body drives into the bumper
  if (closing >= minPop) {
    // the pop: the normal component reverses, springier than a bump between bodies, and the
    // bumper adds its own kick on top
    b.vx += ((1 + restitution) * closing + kick) * nx;
    b.vy += ((1 + restitution) * closing + kick) * ny;
    // capped, so no pop can fling a body faster than the fastest dash
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      b.vx *= MAX_SPEED / sp;
      b.vy *= MAX_SPEED / sp;
    }
    return closing;
  }
  if (closing > 0) {
    // a graze: stopped against the bumper, sliding along it, like the rim's wall during the countdown
    b.vx += closing * nx;
    b.vy += closing * ny;
  }
  return 0;
}

/** True when a body's centre has gone past the rim of a ring: it is falling. */
export const offRing = (x: number, y: number, cx: number, cy: number, r: number, margin: number): boolean =>
  Math.hypot(x - cx, y - cy) > r + margin;

// ---- knockback: how a bump is shared out, per the mode the host picked

/** The ring as the knockback rules see it: where its middle is, and how big it is right now. */
export type Ring = { cx: number; cy: number; r: number };

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n);

/** How planted a body is: 1 at the middle of the ring, 0 at the rim or beyond. */
export function centreShare(x: number, y: number, ring: Ring): number {
  return ring.r > 0 ? clamp01(1 - Math.hypot(x - ring.cx, y - ring.cy) / ring.r) : 0;
}

/** How hard a body drives along `nx,ny` — towards the other body — over `ref`: 0 to 1. */
export function chargeShare(vx: number, vy: number, nx: number, ny: number, ref: number = CHARGE_REF): number {
  return ref > 0 ? clamp01((vx * nx + vy * ny) / ref) : 0;
}

/** How springy a mode's bumps are. */
export const restitutionOf = (mode: Knockback): number => KNOCKBACK_RULE[mode].restitution;

/**
 * The mass multiplier each body brings to an exchange, for a mode. An advantage is worth mass: the
 * body holding the better one is heavier, so the same bump shoves the other harder and pushes it
 * back less. Only the *difference* counts — two bodies equally planted, or equally quick, trade the
 * usual bump — and Classic has no advantage to weigh at all.
 */
export function knockMasses(mode: Knockback, a: BodyState, b: BodyState, ring: Ring): { a: number; b: number } {
  const rule = KNOCKBACK_RULE[mode];
  const weight = rule.centre + rule.charge;
  if (!rule.anchor || !rule.edge || !weight) return { a: 1, b: 1 };
  // the line from a to b: a charges along it, b charges against it
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const nx = d > 0.001 ? dx / d : 1;
  const ny = d > 0.001 ? dy / d : 0;
  // what each body holds, 0 to 1: how planted it is, and how hard it drives into the other
  const holds = (o: BodyState, sign: number): number =>
    (rule.centre * centreShare(o.x, o.y, ring) + rule.charge * chargeShare(o.vx, o.vy, nx * sign, ny * sign)) / weight;
  const edge = (holds(a, 1) - holds(b, -1)) / rule.edge;
  return { a: 1 + rule.anchor * clamp01(edge), b: 1 + rule.anchor * clamp01(-edge) };
}

/**
 * A mode's extra shove, once two bodies have met: `speed` is what `collideBodies` handed back (the
 * closing speed, so 0 when they were only resting against each other). Blast turns a hard hit into
 * a small explosion — equal and opposite, and capped, so no bump can invent momentum.
 */
export function applyShove(mode: Knockback, a: BodyState, b: BodyState, speed: number): void {
  const rule = KNOCKBACK_RULE[mode];
  if (!rule.shove || speed < BLAST_MIN) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const nx = d > 0.001 ? dx / d : 1;
  const ny = d > 0.001 ? dy / d : 0;
  const k = Math.min(BLAST_MAX, rule.shove * speed);
  a.vx -= k * nx;
  a.vy -= k * ny;
  b.vx += k * nx;
  b.vy += k * ny;
}

/** Where body `i` of `n` starts: evenly spread on a ring inside the real one, facing in. */
export function startPos(i: number, n: number, cx: number, cy: number, ringR: number): { x: number; y: number } {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2;
  const ring = n === 1 ? 0 : ringR * 0.55;
  return { x: cx + Math.cos(a) * ring, y: cy + Math.sin(a) * ring };
}

/** The dash strength for a body: overcharged while it carries that power. */
export const dashMult = (flags: number): number => (flags & FLAG_OVER ? OVER_DASH : 1);
