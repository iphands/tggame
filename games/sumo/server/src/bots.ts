/**
 * Sumo bots: work round to the centre side of their nearest rival, charge through it towards the
 * rim, dash when lined up, keep off the edge themselves, and steer around the bumpers the table
 * grows as the round goes on. Also steers a dropped human's body.
 */
import { AIM_LEASH, BOT_EDGE_MARGIN, BOT_EDGE_SHARE, BUMPER_R, POWER_R } from '../../shared/src/constants.js';
import { bodyRadius } from '../../shared/src/sim.js';
import { type Body, type World } from './world.js';
import type { Rng } from '@tggame/base/shared/rng';

/** How close a rival has to be before a bot commits to a dash. */
const DASH_REACH = 190;
/** A power-up this close is worth a detour. */
const POWER_GRAB = 260;
/** A bumper this much closer than the body's own reach counts as sitting on a line. */
const BUMPER_PAD = 18;

/**
 * A small fixed angle per body (±0.55 rad), worked out from its id: two rivals charging
 * head-on would otherwise deadlock in the middle of a small ring, and the bias makes each
 * charge glance off at its own angle.
 */
function biasOf(id: string): number {
  let x = 0;
  for (let i = 0; i < id.length; i++) x = (x * 31 + id.charCodeAt(i)) | 0;
  return (((x >>> 0) % 1000) / 1000 - 0.5) * 1.1;
}

/** Does the straight line from (x1,y1) to (x2,y2) clear every bumper? `pad` is the whole
 * clearance a body needs: the two radii, and a little grace. */
function lineClear(world: World, x1: number, y1: number, x2: number, y2: number, pad: number): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  for (const p of world.bumpers) {
    let t = len2 > 0 ? ((p.x - x1) * dx + (p.y - y1) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    if (Math.hypot(p.x - cx, p.y - cy) < pad) return false;
  }
  return true;
}

/** The room a body needs to pass a bumper: the two radii, and a little grace. */
const clearanceOf = (world: World, b: Body): number => BUMPER_R + bodyRadius(world.flagsOf(b)) + BUMPER_PAD;

/**
 * Aim around a bumper sitting on the line: a point past it, on whichever side is clear and
 * nearer the middle. If neither side is clear the straight line stands — the pop is survivable,
 * and a bot wedged against a bumper has worse problems than its aim.
 */
function steerAround(world: World, b: Body, tx: number, ty: number): { x: number; y: number } {
  const pad = clearanceOf(world, b);
  const clear = (x1: number, y1: number, x2: number, y2: number): boolean => lineClear(world, x1, y1, x2, y2, pad);
  if (clear(b.x, b.y, tx, ty)) return { x: tx, y: ty };
  // the bumper nearest along this line
  const dx = tx - b.x;
  const dy = ty - b.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return { x: tx, y: ty };
  const ux = dx / len;
  const uy = dy / len;
  let blocking = false;
  let bestAlong = Infinity;
  let bx = 0;
  let by = 0;
  for (const p of world.bumpers) {
    const rx = p.x - b.x;
    const ry = p.y - b.y;
    const along = rx * ux + ry * uy;
    const perp = Math.abs(rx * uy - ry * ux);
    if (along <= 0 || along >= len || perp >= pad || along >= bestAlong) continue;
    blocking = true;
    bestAlong = along;
    bx = p.x;
    by = p.y;
  }
  if (!blocking) return { x: tx, y: ty };
  // a waypoint past it: the tightest arc that is clear on either side, and the side nearer the
  // middle wins. A wider arc is tried when the target sits close behind the bumper and even the
  // tight one clips it on the way back. Waypoints outside the ring are no waypoint at all.
  const px = -uy;
  const py = ux;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const reach of [pad + 8, pad * 1.6, pad * 2.4]) {
    for (const s of [1, -1]) {
      const wx = bx + px * reach * s;
      const wy = by + py * reach * s;
      if (Math.hypot(wx - world.cx, wy - world.cy) > world.ringR) continue;
      if (!clear(b.x, b.y, wx, wy) || !clear(wx, wy, tx, ty)) continue;
      const d = Math.hypot(wx - world.cx, wy - world.cy);
      if (d < bestD) {
        best = { x: wx, y: wy };
        bestD = d;
      }
    }
    if (best) break;
  }
  return best ?? { x: tx, y: ty };
}

export function botThink(world: World, b: Body, rng: Rng, live: boolean): void {
  const { cx, cy } = world;
  const ringR = world.ringR;
  const own = Math.hypot(b.x - cx, b.y - cy);
  // the margin closes with the ring, so a bot still has somewhere safe to charge from at the end
  const safe = own < ringR - Math.min(BOT_EDGE_MARGIN, ringR * BOT_EDGE_SHARE);

  // the nearest rival still in the ring
  let foe: Body | null = null;
  let best = Infinity;
  for (const o of world.bodies) {
    if (o === b || !o.alive) continue;
    const d = Math.hypot(o.x - b.x, o.y - b.y);
    if (d < best) {
      best = d;
      foe = o;
    }
  }

  let tx = cx;
  let ty = cy;
  if (foe) {
    // the outward direction, from the centre through the foe
    const fx = foe.x - cx;
    const fy = foe.y - cy;
    const fd = Math.hypot(fx, fy);
    const nx = fd > 1 ? fx / fd : 0;
    const ny = fd > 1 ? fy / fd : -1;
    // where this bot stands relative to the foe: beyond it (rim side) or in front of it (centre side)
    const gap = bodyRadius(world.flagsOf(b)) + bodyRadius(world.flagsOf(foe)) + 12;
    const side = (b.x - foe.x) * nx + (b.y - foe.y) * ny;
    // this bot's own glance angle, so charges do not meet dead-on
    const bias = biasOf(b.id);
    const ox = nx * Math.cos(bias) - ny * Math.sin(bias);
    const oy = nx * Math.sin(bias) + ny * Math.cos(bias);
    if (side > -gap * 0.5) {
      // rim side, or level with the foe: swinging round to the centre side first
      tx = foe.x - ox * gap;
      ty = foe.y - oy * gap;
    } else {
      // centre side: charge through the foe, towards the rim, at this bot's angle
      tx = foe.x + ox * AIM_LEASH;
      ty = foe.y + oy * AIM_LEASH;
    }
    // a power-up lying close by is worth a detour, if it is still on the ring
    for (const p of world.powers) {
      const dp = Math.hypot(p.x - b.x, p.y - b.y);
      if (dp < POWER_GRAB && dp < best * 0.8 && Math.hypot(p.x - cx, p.y - cy) < ringR - POWER_R - 20) {
        tx = p.x;
        ty = p.y;
        break;
      }
    }
    // lined up on a close rival, from the centre side: aim through it, then lunge — unless a
    // bumper sits on the lunge, which would fire the bot straight off the charge
    if (live && safe && side < 0 && world.canDash(b) && best < DASH_REACH) {
      const dx = foe.x - b.x;
      const dy = foe.y - b.y;
      const d = Math.hypot(dx, dy) || 1;
      const ax = b.x + (dx / d) * AIM_LEASH;
      const ay = b.y + (dy / d) * AIM_LEASH;
      if (lineClear(world, b.x, b.y, ax, ay, clearanceOf(world, b))) {
        world.setAim(b.id, ax, ay);
        world.dash(b.id);
        return;
      }
    }
  } else if (Math.hypot(b.ax - b.x, b.ay - b.y) > 30) {
    return; // still gliding to where it was headed
  }

  // too close to the rim: head for the middle instead, whatever the plan was
  if (!safe) {
    tx = cx;
    ty = cy;
  }

  // and around any bumper the plan runs through
  const aim = steerAround(world, b, tx, ty);
  const dx = aim.x - b.x;
  const dy = aim.y - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const k = d > AIM_LEASH ? AIM_LEASH / d : 1;
  world.setAim(b.id, b.x + dx * k, b.y + dy * k);
}
