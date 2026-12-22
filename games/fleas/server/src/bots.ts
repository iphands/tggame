/**
 * How the bots play, which is also how a dropped human's body plays until they come back. Bots use
 * the same commands a player sends, and are no quicker than a player a trip away.
 *
 * A flea finds fur worth drinking, and minds what is coming: it crawls (or hops) out from under a
 * lick, holds on through a nuzzle or a scratch, and jumps off before a soak. An animal scratches
 * its own neck, sees to its friend's back, stands still when its own back needs it more, and when
 * the tap is ready the dog brings the hose and the cat turns it on.
 */
import { BOT_SKILLS, CAT, CRAWL, DOG, HOSE_R, JUMP_R, LICK_R, NUZZLE_R, PETS, SPRAY_R, SPUTTER_MS, TAP, TAP_R, TICK_MS, type BotSkill, type Kind } from '../../shared/src/constants.js';
import {
  ACT_GROOM,
  ACT_NONE,
  ACT_SCRATCH,
  GRASS,
  actTime,
  aimJump,
  dirIn,
  fleaAt,
  frameOf,
  groomSpot,
  isNeck,
  noseOf,
  patchAt,
  patchMid,
  patchOnFur,
  toWorld,
  type Cmd,
} from '../../shared/src/sim.js';
import type { Bug, World } from './world.js';

type Rng = () => number;
const between = (rng: Rng, [a, b]: readonly [number, number]): number => a + rng() * (b - a);
const ticks = (ms: number): number => Math.round(ms / TICK_MS);

// ---------------------------------------------------------------- a flea

export type FleaMind = {
  /** The threat it knows of, when it does something about it (Infinity: it has not noticed), and what the last one was. */
  threat: string;
  actAt: number;
  /** The patch it is making for (-1: none), on which animal, and when it gives up on it. */
  patch: number;
  patchOn: number;
  until: number;
  /** What it last sent, so it is only sent again when it changes. */
  sx: number;
  sy: number;
  sf: number;
  sip: boolean;
};
export const newFleaMind = (): FleaMind => ({ threat: '', actAt: Infinity, patch: -1, patchOn: 0, until: 0, sx: NaN, sy: NaN, sf: -1, sip: false });

type Threat = { key: string; how: 'run' | 'hold' | 'jump'; u: number; v: number; leftMs: number };

/** What is about to land on this flea, if anything. */
function threatTo(w: World, b: Bug, tick: number): Threat | null {
  if (b.on === GRASS) return null;
  const host = (b.on - 1) as Kind;
  const groomer = w.pets[host === CAT ? DOG : CAT];
  if (w.waterMs >= 0 && w.waterMs < SPUTTER_MS && Math.hypot(w.pets[host].x - w.hose.x, w.pets[host].y - w.hose.y) < SPRAY_R) {
    return { key: 'soak', how: 'jump', u: 0, v: 0, leftMs: SPUTTER_MS - w.waterMs };
  }
  const since = (ms: number): number => tick - ticks(ms);
  if (groomer.act === ACT_GROOM) {
    const r = groomer.kind === CAT ? LICK_R : NUZZLE_R;
    if (Math.hypot(b.u - groomer.u, b.v - groomer.v) < r + 8) {
      return { key: `g${since(groomer.actMs)}`, how: groomer.kind === CAT ? 'run' : 'hold', u: groomer.u, v: groomer.v, leftMs: actTime(groomer.kind, ACT_GROOM) - groomer.actMs };
    }
  }
  const self = w.pets[host];
  if (self.act === ACT_SCRATCH && isNeck(host, b.u)) return { key: `s${since(self.actMs)}`, how: 'hold', u: b.u, v: b.v, leftMs: actTime(host, ACT_SCRATCH) - self.actMs };
  return null;
}

export function fleaThink(w: World, b: Bug, m: FleaMind, rng: Rng, live: boolean, tick: number, skill: BotSkill): Cmd[] {
  const out: Cmd[] = [];
  const sk = BOT_SKILLS[skill];
  const stick = (x: number, y: number): void => {
    if (x === m.sx && y === m.sy && b.on === m.sf) return;
    m.sx = x;
    m.sy = y;
    m.sf = b.on;
    out.push({ k: 'in', x, y, f: b.on });
  };
  const sip = (on: boolean): void => {
    if (m.sip === on && b.sip === on) return;
    m.sip = on;
    out.push({ k: 'sip', on });
  };
  if (!live || b.air) return out;

  if (b.on === GRASS) {
    // toward the nearer animal, and up onto it once it is in reach
    sip(false);
    m.patch = -1;
    const near = w.pets.map((p) => ({ p, d: Math.hypot(p.x - b.u, p.y - b.v) })).sort((x, y) => x.d - y.d)[0].p;
    const d = Math.hypot(near.x - b.u, near.y - b.v) || 1;
    const ux = (near.x - b.u) / d;
    const uy = (near.y - b.v) / d;
    stick(ux, uy);
    if (b.wait <= 0 && rng() < 0.3) {
      const to = aimJump(b, ux, uy, w.pets);
      out.push({ k: 'jump', f: to.f, x: to.u, y: to.v });
    }
    return out;
  }

  const kind = (b.on - 1) as Kind;
  const t = threatTo(w, b, tick);
  if (t) {
    if (t.key !== m.threat) {
      m.threat = t.key;
      m.actAt = rng() < sk.notice ? tick + ticks(between(rng, sk.reactMs)) : Infinity;
    }
    if (tick >= m.actAt) {
      sip(false);
      m.patch = -1;
      if (t.how === 'hold') {
        stick(0, 0);
        return out;
      }
      if (t.how === 'jump') {
        if (b.wait <= 0) {
          const other = w.pets[kind === CAT ? DOG : CAT];
          const to = aimJump(b, other.x - w.pets[kind].x, other.y - w.pets[kind].y, w.pets);
          // still on the wet one: out onto the grass
          const at = toWorld(b.on, b.u, b.v, w.pets);
          const p = w.pets[kind];
          const d = Math.hypot(at.x - p.x, at.y - p.y) || 1;
          out.push(to.f !== b.on ? { k: 'jump', f: to.f, x: to.u, y: to.v } : { k: 'jump', f: GRASS, x: at.x + ((at.x - p.x) / d) * JUMP_R, y: at.y + ((at.y - p.y) / d) * JUMP_R });
        }
        return out;
      }
      let dx = b.u - t.u;
      let dy = b.v - t.v;
      let d = Math.hypot(dx, dy);
      if (d < 2) [dx, dy, d] = [rng() < 0.5 ? 1 : -1, 0, 1];
      // along the back when there is no room to the side
      if (Math.abs(b.v) > PETS[kind].b * 0.6) dy *= 0.2;
      const n = Math.hypot(dx, dy) || 1;
      const need = ((LICK_R + 4 - d) / CRAWL) * 1000;
      if (need > t.leftMs && b.wait <= 0) out.push({ k: 'jump', f: b.on, x: b.u + (dx / n) * 70, y: b.v + (dy / n) * 70 });
      else stick(dx / n, dy / n);
      return out;
    }
  } else m.threat = '';

  const fur = w.fur[kind];
  const here = fur[patchAt(kind, b.u, b.v)];
  if (m.patch < 0 && here > (m.sip ? 0.02 : 0.35)) {
    stick(0, 0);
    sip(true);
    return out;
  }
  if (m.patch < 0 || m.patchOn !== b.on || tick > m.until) {
    // the best fur about: full, near, and out of the animal's own reach
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < fur.length; i++) {
      if (!patchOnFur(kind, i)) continue;
      const p = patchMid(kind, i);
      const score = fur[i] - Math.hypot(p.u - b.u, p.v - b.v) / 160 - (isNeck(kind, p.u) ? 0.15 : 0) + rng() * 0.35;
      if (best < 0 || score > bestScore) [best, bestScore] = [i, score];
    }
    // or on the other animal, when it is right there and this one is getting thin
    if (b.wait <= 0 && (bestScore < 0.45 || rng() < 0.12)) {
      const o = w.pets[kind === CAT ? DOG : CAT];
      const p = w.pets[kind];
      const to = aimJump(b, o.x - p.x, o.y - p.y, w.pets);
      if (to.f !== b.on && to.f !== GRASS) {
        sip(false);
        out.push({ k: 'jump', f: to.f, x: to.u, y: to.v });
        return out;
      }
    }
    m.patch = best;
    m.patchOn = b.on;
    m.until = tick + ticks(2500);
  }
  const goal = patchMid(kind, m.patch);
  const d = Math.hypot(goal.u - b.u, goal.v - b.v);
  if (d < 9) {
    m.patch = -1;
    stick(0, 0);
    if (here > 0.02) sip(true);
    return out;
  }
  sip(false);
  stick((goal.u - b.u) / d, (goal.v - b.v) / d);
  return out;
}

// ---------------------------------------------------------------- an animal

export type PetMind = {
  /** It dawdles until then before it licks or scratches. */
  idleUntil: number;
  /** Backing off, to come at its friend again. */
  backUntil: number;
  bx: number;
  by: number;
  /** Since when it has stood waiting for its friend to see to its back. */
  waitingSince: number;
  sx: number;
  sy: number;
};
export const newPetMind = (): PetMind => ({ idleUntil: 0, backUntil: 0, bx: 0, by: 0, waitingSince: 0, sx: NaN, sy: NaN });

/** Where the dog lays the hose: in reach of the tap, with room for two. */
const WASH = { x: TAP.x + 40, y: TAP.y + 130 };

export function petThink(w: World, kind: Kind, m: PetMind, rng: Rng, live: boolean, tick: number, skill: BotSkill): Cmd[] {
  const out: Cmd[] = [];
  const me = w.pets[kind];
  const other = (kind === CAT ? DOG : CAT) as Kind;
  const friend = w.pets[other];
  const sk = BOT_SKILLS[skill];
  const stick = (x: number, y: number): void => {
    const rx = Math.round(x * 100) / 100;
    const ry = Math.round(y * 100) / 100;
    if (rx === m.sx && ry === m.sy) return;
    m.sx = rx;
    m.sy = ry;
    out.push({ k: 'in', x: rx, y: ry, f: GRASS });
  };
  const goTo = (x: number, y: number, near: number): boolean => {
    const d = Math.hypot(x - me.x, y - me.y);
    if (d <= near) {
      stick(0, 0);
      return true;
    }
    stick((x - me.x) / d, (y - me.y) / d);
    return false;
  };
  if (!live) return out;
  if (me.act !== ACT_NONE) return out;

  let neck = 0;
  let back = 0;
  let theirs = 0;
  const targets: Bug[] = [];
  for (const b of w.bugs) {
    if (b.air) continue;
    if (b.on === frameOf(kind)) isNeck(kind, b.u) ? neck++ : back++;
    if (b.on === frameOf(other)) {
      targets.push(b);
      if (!isNeck(other, b.u)) theirs++;
    }
  }

  // water: run in under it, or get it ready
  if (w.waterMs >= 0) {
    if (kind === DOG && me.carry) out.push({ k: 'hose' });
    if (w.waterMs < SPUTTER_MS + 200) goTo(w.hose.x, w.hose.y, 90);
    else stick(0, 0);
    return out;
  }
  const itchy = neck + back + targets.length >= 3;
  const laid = Math.hypot(w.hose.x - WASH.x, w.hose.y - WASH.y) < 130;
  if (kind === DOG) {
    if (me.carry) {
      const n = noseOf(me, kind);
      if (Math.hypot(n.x - WASH.x, n.y - WASH.y) < 60) out.push({ k: 'hose' });
      else goTo(WASH.x, WASH.y, 40);
      return out;
    }
    if (!laid && itchy && w.tapMs < 4000) {
      if (goTo(w.hose.x, w.hose.y, HOSE_R * 0.7)) out.push({ k: 'hose' });
      return out;
    }
  } else if (laid && itchy && w.tapReady && !friend.carry) {
    if (goTo(TAP.x, TAP.y, TAP_R * 0.7)) out.push({ k: 'tap' });
    return out;
  }

  if (tick < m.idleUntil) return out;
  if (neck > 0 && me.scratchWait <= 0 && rng() < 0.12 + neck * 0.14) {
    out.push({ k: 'scratch' });
    m.idleUntil = tick + ticks(between(rng, sk.petMs));
    return out;
  }
  // whose back needs it more? That one stands still for the other, but not for ever
  const mineFirst = back > theirs || (back === theirs && kind === CAT);
  if (mineFirst && back > 0 && (theirs === 0 || tick - m.waitingSince < ticks(4000))) {
    if (theirs === 0) m.waitingSince = tick;
    // come within reach first
    if (Math.hypot(friend.x - me.x, friend.y - me.y) > 330) goTo(friend.x, friend.y, 300);
    else stick(0, 0);
    return out;
  }
  if (!mineFirst || theirs === 0) m.waitingSince = tick;
  else if (tick - m.waitingSince > ticks(9000)) m.waitingSince = tick;
  if (tick < m.backUntil) {
    goTo(m.bx, m.by, 30);
    return out;
  }
  if (!targets.length) {
    if (Math.hypot(friend.x - me.x, friend.y - me.y) > 330) goTo(friend.x, friend.y, 300);
    else stick(0, 0);
    return out;
  }
  // the thickest of them, on the back first
  const r = kind === CAT ? LICK_R : NUZZLE_R;
  let best = targets[0];
  let bestN = -1;
  for (const b of targets) {
    let n = isNeck(other, b.u) ? 0 : 0.8;
    for (const c of targets) if (Math.hypot(c.u - b.u, c.v - b.v) < r * 0.8) n++;
    if (n > bestN) [best, bestN] = [b, n];
  }
  const spot = groomSpot(me, kind, w.pets);
  if (spot && Math.hypot(spot.u - best.u, spot.v - best.v) < r * 0.75) {
    stick(0, 0);
    if (me.groomWait <= 0) {
      out.push({ k: 'groom', x: spot.u, y: spot.v });
      m.idleUntil = tick + ticks(actTime(kind, ACT_GROOM) + between(rng, sk.petMs));
    }
    return out;
  }
  const at = fleaAt(best, w.pets);
  // too close to get its nose to it: back off to the side and come again
  if (Math.hypot(at.x - me.x, at.y - me.y) < PETS[kind].nose * 0.72) {
    const side = dirIn(frameOf(other), me.x - friend.x, me.y - friend.y, w.pets).y >= 0 ? 1 : -1;
    const p = toWorld(frameOf(other), 0, side * 250, w.pets);
    m.bx = p.x;
    m.by = p.y;
    m.backUntil = tick + ticks(700);
    goTo(p.x, p.y, 30);
    return out;
  }
  goTo(at.x, at.y, 10);
  return out;
}
