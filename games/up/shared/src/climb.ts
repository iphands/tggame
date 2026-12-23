/**
 * A cat that knows the way up: what to hold down now, to get to the next ledge. The bots climb by
 * it, the lag run plays by it, and the tests use it to show that every tower can be climbed.
 */
import { PHYS } from './constants.js';
import { heightOf, middleOf, type Cat, type Input } from './sim.js';
import { JUMP_H, thingDir, thingOn, thingWarns, thingX, weightAt, type Deck } from './tower.js';

/** Where it is going, kept from one thought to the next. `lean`: which part of a ledge it likes, -1 to 1 (0: the nearest). */
export type Plan = { to: number; from: number; lean: number; /** How often it has come down again: it tries the next time a little differently. */ fell: number; wait: number };
export const newPlan = (lean = 0): Plan => ({ to: 0, from: -1, lean, fell: 0, wait: 0 });

const inside = (x: number, p: { x: number; w: number }, by: number): number => {
  const m = Math.min(by, p.w / 2 - 2);
  return Math.max(p.x + m, Math.min(p.x + p.w - m, x));
};

export function climb(d: Deck, c: Cat, plan: Plan): Input {
  const at = middleOf(c);
  const still: Input = { left: false, right: false, jump: false };
  const go = (dx: number, slack: number): Input => ({ left: dx < -slack, right: dx > slack, jump: false });
  const { ledges, next } = d.tower;
  const zone = ledges[c.last].zone;
  if (c.last !== plan.from) {
    if (plan.from >= 0 && ledges[c.last].h < ledges[plan.from].h) {
      plan.fell++;
      plan.wait = d.k + ((plan.fell * 37) % 140);
    }
    plan.from = c.last;
    plan.to = next[c.last] < 0 ? c.last : next[c.last];
  }
  const to = d.plats[plan.to];
  const lean = plan.fell ? [0.9, -0.9, 0][plan.fell % 3] : plan.lean;
  const near = zone === 2 ? 265 : 195;
  const nearest = inside(at, to, 24);
  const liked = inside(at, { x: to.x + Math.max(0, lean) * to.w * 0.4, w: to.w * (1 - Math.abs(lean) * 0.4) }, 24);
  const from0 = c.grounded ? inside(liked, d.plats[c.platIdx], 18) : liked;
  // (not if the part it likes is too far from here)
  const aim = Math.abs(liked - from0) > near - 14 ? nearest : liked;
  // buttered side up: just go
  if (d.k < c.toast || d.k < c.tuna) return { ...go(aim - at, 8), jump: true };
  if (c.grounded) {
    if (plan.to === c.platIdx) return still;
    const here = d.plats[c.platIdx];
    // walk to the place on this ledge nearest to it, and wait there if it has yet to come round
    const from = inside(aim, here, 18);
    const shy = d.tower.things.some((t) => t.kind === 'sprinkler' && Math.abs(t.h - heightOf(c)) < 5 && Math.abs(t.x - from) < 95 && (thingOn(t, d.k) || thingWarns(t, d.k)));
    if (Math.abs(from - at) > 12) return shy ? still : go(from - at, 4);
    const up = here.y - to.y;
    // over the duck when it comes this way; and not up to where one is just now
    const duck = (h: number, x: number, by: number): boolean => d.tower.things.some((t) => t.kind === 'duck' && Math.abs(t.h + h) < 5 && Math.abs(thingX(t, d.k) - x) < by && (thingDir(t, d.k) > 0 ? 1 : -1) * (x - thingX(t, d.k)) > -40);
    if (duck(here.y, at, 105)) return { ...still, jump: !c.prevJump };
    // (a biscuit is no place to think it over)
    if (ledges[c.platIdx].kind !== 'biscuit' && (duck(to.y, aim, 150) || d.k < plan.wait)) return still;
    if (Math.abs(aim - at) > near || up > JUMP_H[zone] + 12 || to.state === 'gone') return still;
    return { ...go(aim - at, 10), jump: !c.prevJump };
  }
  const steer = go(aim - at - c.vx * 0.09, 7);
  const under = c.y + PHYS.playerH > to.y - 6;
  if (c.vy < -40) steer.jump = c.prevJump;
  // at the top of the first jump, and not there yet: let go, and jump again
  else steer.jump = under && c.airJumpsLeft > 0 && !c.prevJump;
  // a long way still to go across: float
  if (!under && c.vy > 0 && Math.abs(aim - at) > 60 && weightAt(d.tower, heightOf(c)) === 1) steer.jump = true;
  return steer;
}
