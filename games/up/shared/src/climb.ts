/**
 * A cat that knows the way up: what to hold down now, to get to the next ledge. The bots climb by
 * it, the lag run plays by it, and the tests use it to show that the tower can be climbed.
 */
import { PHYS } from './constants.js';
import { middleOf, type Cat, type Input } from './sim.js';
import type { Deck } from './tower.js';

/** Where it is going, kept from one thought to the next. */
export type Plan = { to: number };
export const newPlan = (): Plan => ({ to: 0 });

/** It jumps at something this near, from the middle of itself to the nearest place to put its feet. */
const NEAR = 195;
const inside = (x: number, p: { x: number; w: number }, by: number): number => Math.max(p.x + by, Math.min(p.x + p.w - by, x));

export function climb(d: Deck, c: Cat, plan: Plan): Input {
  const at = middleOf(c);
  const still: Input = { left: false, right: false, jump: false };
  const go = (dx: number, slack: number): Input => ({ left: dx < -slack, right: dx > slack, jump: false });
  if (c.grounded) {
    const next = d.tower.next[c.platIdx];
    if (next < 0 || next === c.platIdx) return still;
    plan.to = next;
    const to = d.plats[next];
    const aim = inside(at, to, 22);
    // walk to the place on this ledge nearest to it, and wait there if it has yet to come round
    const from = inside(aim, d.plats[c.platIdx], 16);
    if (Math.abs(from - at) > 12) return go(from - at, 4);
    if (Math.abs(aim - at) > NEAR) return still;
    return { ...go(aim - at, 10), jump: !c.prevJump };
  }
  const to = d.plats[plan.to];
  const aim = inside(at, to, 22);
  const steer = go(aim - at - c.vx * 0.09, 7);
  const under = c.y + PHYS.playerH > to.y - 6;
  if (c.vy < -40) steer.jump = c.prevJump;
  // at the top of the first jump, and not there yet: let go, and jump again
  else steer.jump = under && c.airJumpsLeft > 0 && !c.prevJump;
  if (steer.jump && c.vy >= -40 && !under) steer.jump = false;
  return steer;
}
