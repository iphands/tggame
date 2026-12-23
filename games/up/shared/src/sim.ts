/**
 * How a cat moves: the part of the rules that the server runs, and the page as well, for its own
 * cat, ahead of the server. Pure: no clock and no chance. Both do a tick in the same order: the
 * ledges are put where they are (`setDeck`), the commands due are done (`applyCmd`), the cat goes
 * (`stepCat`).
 *
 * Cats pass through each other: nobody else can make our own prediction wrong.
 */
import { NO_INPUT, applyInput, findLanding, tryDrop, type Input, type MoveState } from '@tggame/base/platformer/sim';
import { CLIMB, PHYS, TICK_MS, TOWER_W } from './constants.js';
import type { Deck } from './tower.js';

export type { Input };
/** `x` and `y` are the top left of its body, `y` pointing down; its feet are at `y + PHYS.playerH`. */
export type Cat = MoveState & { life: 'alive' };

/** What a player does: what they are holding down, or a drop through what they stand on. */
export type Cmd = { k: 'in'; b: number } | { k: 'drop' };
const LEFT = 1;
const RIGHT = 2;
const JUMP = 4;
export const bitsOf = (i: Input): number => (i.left ? LEFT : 0) | (i.right ? RIGHT : 0) | (i.jump ? JUMP : 0);
export const inputOf = (b: number): Input => ({ left: (b & LEFT) !== 0, right: (b & RIGHT) !== 0, jump: (b & JUMP) !== 0 });

/** What just happened to it, for a sound or a puff. */
export const DID_JUMP = 1;
export const DID_AIR_JUMP = 2;
export const DID_LAND = 4;
export const DID_DROP = 8;

export function newCat(x: number, feetY = 0): Cat {
  return {
    x, y: feetY - PHYS.playerH, vx: 0, vy: 0, face: 1, grounded: true, platIdx: 0, coyoteMs: 0, jumpBufferMs: 0, prevJump: false, cuttable: false,
    airJumpsLeft: PHYS.airJumps, dropFrom: -1, dropUntil: 0, prevBottom: feetY, launchUntil: 0, boostUntil: 0, input: { ...NO_INPUT }, life: 'alive',
  };
}

/** How high up its feet are. */
export const heightOf = (c: { y: number }): number => 0 - (c.y + PHYS.playerH);
export const middleOf = (c: { x: number }): number => c.x + PHYS.playerW / 2;

/** Do a command. Before the start (`live` false) buttons are only remembered: a jump held down then is not one saved up. */
export function applyCmd(d: Deck, c: Cat, cmd: Cmd, live: boolean): number {
  if (cmd.k === 'drop') return live && tryDrop(d, c) ? DID_DROP : 0;
  applyInput(c, inputOf(cmd.b));
  if (!live) c.jumpBufferMs = 0;
  return 0;
}

export function stepCat(d: Deck, c: Cat): number {
  const s = TICK_MS / 1000;
  const W = PHYS.playerW;
  const H = PHYS.playerH;
  let did = 0;

  // whatever it stands on takes it along
  if (c.grounded && c.platIdx >= 0) {
    const on = d.plats[c.platIdx];
    c.x += on.x - on.prevX;
    c.y = on.y - H;
  }

  // let go of the jump and it is cut short; hold on while coming down and it is a float
  const held = c.input.jump;
  let g: number = PHYS.gravity;
  let maxFall: number = PHYS.maxFallSpeed;
  if (c.vy < 0) {
    if (!held && c.cuttable) g += PHYS.jumpCutGravity;
  } else if (held) {
    g = PHYS.descendGravity;
    maxFall = PHYS.descendMaxFall;
  }
  // (a float slows a fast fall by degrees: it does not stop it dead)
  c.vy = c.vy > maxFall ? Math.max(maxFall, c.vy - PHYS.gravity * s) : Math.min(c.vy + g * s, maxFall);

  const dir = (c.input.right ? 1 : 0) - (c.input.left ? 1 : 0);
  if (dir !== 0) {
    c.vx += dir * (c.grounded ? PHYS.accel : PHYS.airAccel) * s;
    c.face = dir as 1 | -1;
    const top = c.grounded ? PHYS.maxSpeed : PHYS.airMaxSpeed;
    c.vx = Math.max(-top, Math.min(top, c.vx));
  } else {
    const slow = (c.grounded ? PHYS.friction : CLIMB.airFriction) * s;
    c.vx = Math.abs(c.vx) <= slow ? 0 : c.vx - Math.sign(c.vx) * slow;
  }

  // a jump a moment too late, or too early, still counts
  c.coyoteMs = Math.max(0, c.coyoteMs - TICK_MS);
  c.jumpBufferMs = Math.max(0, c.jumpBufferMs - TICK_MS);
  if (c.jumpBufferMs > 0) {
    const first = c.grounded || c.coyoteMs > 0;
    if (first || c.airJumpsLeft > 0) {
      c.vy = -(first ? PHYS.jumpVel : PHYS.airJumpVel);
      if (!first) c.airJumpsLeft--;
      c.cuttable = true;
      c.grounded = false;
      c.platIdx = -1;
      c.coyoteMs = 0;
      c.jumpBufferMs = 0;
      did |= first ? DID_JUMP : DID_AIR_JUMP;
    }
  }

  const wasGrounded = c.grounded;
  c.prevBottom = c.y + H;
  c.x += c.vx * s;
  if (c.x < 0 || c.x > TOWER_W - W) {
    c.x = c.x < 0 ? 0 : TOWER_W - W;
    c.vx = 0;
  }
  c.y += c.vy * s;

  c.grounded = false;
  c.platIdx = -1;
  if (c.vy >= 0) {
    const i = findLanding(d.plats, c.x, W, c.prevBottom, c.y + H, d.t < c.dropUntil ? c.dropFrom : -1);
    if (i >= 0) {
      if (!wasGrounded && c.vy > 380) did |= DID_LAND;
      c.y = d.plats[i].y - H;
      c.vy = 0;
      c.grounded = true;
      c.platIdx = i;
      c.airJumpsLeft = PHYS.airJumps;
      c.coyoteMs = PHYS.coyoteMs;
    }
  }
  return did;
}
