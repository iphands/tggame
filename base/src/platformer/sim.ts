/**
 * The parts of the platformers' simulation that are the same in both, word for word. Pure: no
 * clock, no chance. The server runs these and so does each client's prediction, so a change here
 * changes both sides of both games at once.
 */
import { PHYS } from './constants.js';

export type Input = { left: boolean; right: boolean; jump: boolean };

export const NO_INPUT: Input = { left: false, right: false, jump: false };

/**
 * Everything about a body that the movement step reads and writes. A player's own copy of this
 * is sent to them unrounded (see `SelfCore` in `protocol.ts`), so a field added here is a field
 * the prediction is given.
 */
export type MoveState = {
  x: number; // top-left of the body box
  y: number;
  vx: number;
  vy: number;
  face: 1 | -1;
  grounded: boolean;
  platIdx: number;
  coyoteMs: number;
  jumpBufferMs: number;
  prevJump: boolean;
  /** Rising from a jump (releasing jump cuts it short). Pads and hits are not cuttable. */
  cuttable: boolean;
  airJumpsLeft: number;
  dropFrom: number;
  dropUntil: number;
  prevBottom: number;
  /** In hitstun until this sim ms (reduced control, no speed clamp). */
  launchUntil: number;
  /** Speed clamp skipped until this sim ms (lunges, recoil, launches). */
  boostUntil: number;
  input: Input;
};

/** The parts of a platform these helpers read. `box`: solid on every side (runner's boxes). */
export type PlatLike = { x: number; y: number; w: number; prevY: number; state: string; box?: unknown };

/** Store new input; a released→pressed jump edge buffers a jump. */
export function applyInput(p: Pick<MoveState, 'input' | 'prevJump' | 'jumpBufferMs'>, input: Input): void {
  p.input = { left: !!input.left, right: !!input.right, jump: !!input.jump };
  if (p.input.jump && !p.prevJump) p.jumpBufferMs = PHYS.jumpBufferMs;
  p.prevJump = p.input.jump;
}

/** Platforms that can currently be stood on. */
export function isSolid(pl: { state: string }): boolean {
  return pl.state !== 'gone';
}

/**
 * Index of the platform a falling box lands on this tick, or -1.
 * `prevBottom` is the box bottom before the move, `newBottom` after.
 */
export function findLanding(
  plats: PlatLike[],
  left: number,
  width: number,
  prevBottom: number,
  newBottom: number,
  skipIdx = -1
): number {
  let best = -1;
  let bestY = Infinity;
  for (let i = 0; i < plats.length; i++) {
    if (i === skipIdx) continue;
    const pl = plats[i];
    if (!isSolid(pl)) continue;
    const overlapX = left + width > pl.x && left < pl.x + pl.w;
    if (!overlapX) continue;
    // must have been above the (previous) top surface and now be at/below it
    if (prevBottom <= Math.max(pl.prevY, pl.y) + 8 && newBottom >= pl.y && pl.y < bestY) {
      best = i;
      bestY = pl.y;
    }
  }
  return best;
}

/**
 * Down: on a platform, drop through it — refused unless another platform is
 * somewhere below you (never a free fall into the pit). In the air past the
 * top of a jump, fast-fall instead.
 */
export function tryDrop(w: { t: number; plats: PlatLike[] }, p: MoveState & { life: string }): boolean {
  if (p.life !== 'alive') return false;
  if (!p.grounded) {
    if (p.vy < -150 || w.t < p.launchUntil) return false; // still rising / in hitstun
    p.vy = Math.max(p.vy, PHYS.fastFallVel);
    p.cuttable = false;
    return true;
  }
  if (p.platIdx < 0 || w.plats[p.platIdx].box) return false; // boxes are solid all the way through
  const feet = p.y + PHYS.playerH;
  let hasBelow = false;
  for (let i = 0; i < w.plats.length; i++) {
    if (i === p.platIdx) continue;
    const pl = w.plats[i];
    if (!isSolid(pl) || pl.y <= feet) continue;
    if (p.x + PHYS.playerW > pl.x && p.x < pl.x + pl.w) {
      hasBelow = true;
      break;
    }
  }
  if (!hasBelow) return false;
  p.dropFrom = p.platIdx;
  p.dropUntil = w.t + PHYS.dropThroughMs;
  p.grounded = false;
  p.platIdx = -1;
  p.coyoteMs = 0;
  return true;
}

/** Overlapping bodies gently slide apart so players never stack inside each other. */
export function separateBodies(alive: { x: number; y: number; vx: number }[]): void {
  const W = PHYS.playerW;
  const H = PHYS.playerH;
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i];
      const b = alive[j];
      const overlapX = Math.min(a.x + W, b.x + W) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + H, b.y + H) - Math.max(a.y, b.y);
      if (overlapX <= 0 || overlapY <= 8) continue;
      const d = a.x + W / 2 <= b.x + W / 2 ? -1 : 1; // direction a moves
      const push = Math.min(overlapX, W) * 0.25;
      a.x += d * push;
      b.x -= d * push;
      a.vx += d * PHYS.bodyPush * 0.1;
      b.vx -= d * PHYS.bodyPush * 0.1;
    }
  }
}

export function centerX(p: { x: number }): number {
  return p.x + PHYS.playerW / 2;
}

export function centerY(p: { y: number }): number {
  return p.y + PHYS.playerH / 2;
}
