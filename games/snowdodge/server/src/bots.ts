/**
 * How a bot plays, which is also how a dropped human's body plays until they come back: get out
 * from under a ball coming down on it (or now and then stand and catch it), pack a snowball,
 * wind up, and lob it where an enemy is going. Bots use the same commands a player sends.
 */
import { BODY_R, CATCH_MS, COURT_W, DIVE_MS, HIT_R, RANGE, TICK_MS } from '../../shared/src/constants.js';
import { BOT_CATCH_CHANCE } from '../../shared/src/constants.js';
import { aimThrow, boxOf, chargeOf, type Cmd } from '../../shared/src/sim.js';
import type { Ball, Body, World } from './world.js';

/** What a bot remembers from one think to the next. */
export type Mind = {
  /** The ball it has decided to catch (0: none), and the ones it has decided not to. */
  catching: number;
  dodged: Set<number>;
  /** When it lets the throw go, and at whom. */
  throwAt: number;
  target: string;
  /** Where it is ambling to, and when it picks somewhere else. */
  wx: number;
  wy: number;
  wanderUntil: number;
  /** A beat before winding up, so the bots do not all throw on the same tick. */
  idleUntil: number;
  /** The stick it last sent, so it is only sent again when it changes. */
  sx: number;
  sy: number;
};

export const newMind = (): Mind => ({ catching: 0, dodged: new Set(), throwAt: 0, target: '', wx: 0, wy: 0, wanderUntil: 0, idleUntil: 0, sx: NaN, sy: NaN });

/** A ball this much further out than a hit still makes a bot step aside. */
const WARY = 26;

/** What a bot does now: the commands to apply, in order. */
export function botThink(world: World, b: Body, mind: Mind, rng: () => number, live: boolean, tick: number): Cmd[] {
  const out: Cmd[] = [];
  const stick = (x: number, y: number): void => {
    if (x === mind.sx && y === mind.sy) return;
    mind.sx = x;
    mind.sy = y;
    out.push({ k: 'in', x, y });
  };

  // ---- a ball coming down on it
  const threat = b.jailed ? null : nearestThreat(world, b, tick);
  if (threat && live) {
    const left = (threat.t1 - tick) * TICK_MS;
    if (mind.catching !== threat.id && !mind.dodged.has(threat.id)) {
      if (b.catchWaitMs <= 0 && rng() < (b.ball ? BOT_CATCH_CHANCE / 2 : BOT_CATCH_CHANCE)) mind.catching = threat.id;
      else mind.dodged.add(threat.id);
    }
    if (mind.catching === threat.id) {
      stick(0, 0);
      // a catch is live for CATCH_MS from the press: press so the landing falls inside it
      if (left <= CATCH_MS * 0.7 && b.catchMs <= 0) out.push({ k: 'catch' });
      return out;
    }
    let dx = b.x - threat.x1;
    let dy = b.y - threat.y1;
    let d = Math.hypot(dx, dy);
    if (d < 4) {
      // right under it: either way across the court
      dx = 0;
      dy = rng() < 0.5 ? 1 : -1;
      d = 1;
    }
    // away from the landing, and away from the sideline if it is near one
    let ux = dx / d;
    let uy = dy / d;
    if (Math.abs(b.y) > COURT_W / 2 - BODY_R * 3 && Math.sign(uy) === Math.sign(b.y)) uy = -uy;
    const box = boxOf(b.team, b.jailed, world.half);
    if ((b.x < box.x0 + BODY_R && ux < 0) || (b.x > box.x1 - BODY_R && ux > 0)) ux = 0;
    const n = Math.hypot(ux, uy) || 1;
    stick(ux / n, uy / n);
    if (left < 320 && left > DIVE_MS * 0.5 && b.diveWaitMs <= 0 && rng() < 0.5) out.push({ k: 'dive' });
    return out;
  }

  // ---- with a ball: wind up, then throw where an enemy will be
  if (b.ball) {
    if (!b.winding) {
      if (!live || tick < mind.idleUntil) {
        amble(world, b, mind, rng, tick, stick);
        return out;
      }
      out.push({ k: 'wind' });
      mind.throwAt = tick + Math.round((150 + rng() * 650) / TICK_MS);
      mind.target = pickTarget(world, b, rng);
    }
    amble(world, b, mind, rng, tick, stick);
    if (live && tick >= mind.throwAt) {
      const foe = world.body(mind.target);
      if (!foe || foe.jailed) {
        mind.target = pickTarget(world, b, rng);
        return out;
      }
      // where the foe will be when it comes down, roughly: bots are good, not perfect
      const first = aimThrow(b.x, b.y, foe.x, foe.y, b.fx, b.fy, chargeOf(b));
      const flight = first.ticks * TICK_MS;
      const lead = (0.45 + rng() * 0.6) * (flight / 1000);
      const miss = (rng() - 0.5) * 2 * HIT_R * 1.6;
      out.push({ k: 'throw', x: foe.x + foe.vx * lead + miss, y: foe.y + foe.vy * lead + (rng() - 0.5) * 2 * HIT_R * 1.6 });
      mind.idleUntil = tick + Math.round((200 + rng() * 900) / TICK_MS);
      mind.wanderUntil = 0;
    }
    return out;
  }

  // ---- empty hands: stand still and pack one
  stick(0, 0);
  return out;
}

/** The enemy ball coming down nearest (in time) on or near this body, if any. */
function nearestThreat(world: World, b: Body, tick: number): Ball | null {
  let best: Ball | null = null;
  for (const ball of world.balls) {
    if (ball.team === b.team || ball.t1 < tick) continue;
    // where the body will be if it keeps going, for the ticks left
    const left = (ball.t1 - tick) * (TICK_MS / 1000);
    const px = b.x + b.vx * Math.min(left, 0.25);
    const py = b.y + b.vy * Math.min(left, 0.25);
    const near = Math.min(Math.hypot(b.x - ball.x1, b.y - ball.y1), Math.hypot(px - ball.x1, py - ball.y1));
    if (near > HIT_R + BODY_R + WARY) continue;
    if (!best || ball.t1 < best.t1) best = ball;
  }
  return best;
}

/** An enemy on the court to throw at: one of the nearest few, within range. */
function pickTarget(world: World, b: Body, rng: () => number): string {
  const foes = world.bodies
    .filter((o) => o.team !== b.team && !o.jailed)
    .map((o) => ({ id: o.id, d: Math.hypot(o.x - b.x, o.y - b.y) }))
    .filter((o) => o.d <= RANGE)
    .sort((p, q) => p.d - q.d)
    .slice(0, 3);
  return foes.length ? foes[Math.floor(rng() * foes.length)].id : '';
}

/** Wander about its own ground, keeping off the fence and the back line. */
function amble(world: World, b: Body, mind: Mind, rng: () => number, tick: number, stick: (x: number, y: number) => void): void {
  const box = boxOf(b.team, b.jailed, world.half);
  if (tick >= mind.wanderUntil) {
    const inset = Math.min(80, (box.x1 - box.x0) / 3);
    mind.wx = box.x0 + inset + rng() * Math.max(0, box.x1 - box.x0 - 2 * inset);
    mind.wy = box.y0 + rng() * (box.y1 - box.y0);
    mind.wanderUntil = tick + Math.round((900 + rng() * 1500) / TICK_MS);
  }
  const dx = mind.wx - b.x;
  const dy = mind.wy - b.y;
  const d = Math.hypot(dx, dy);
  if (d < 20) stick(0, 0);
  else stick(Math.round((dx / d) * 100) / 100, Math.round((dy / d) * 100) / 100);
}
