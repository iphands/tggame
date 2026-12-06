/**
 * Sumo bots: work round to the centre side of their nearest rival, charge through it towards the
 * rim, dash when lined up, and keep off the edge themselves. Also steers a dropped human's body.
 */
import { AIM_LEASH, BOT_EDGE_MARGIN, BOT_EDGE_SHARE, POWER_R } from '../../shared/src/constants.js';
import { bodyRadius } from '../../shared/src/sim.js';
import { type Body, type World } from './world.js';
import type { Rng } from '@tggame/base/shared/rng';

/** How close a rival has to be before a bot commits to a dash. */
const DASH_REACH = 190;
/** A power-up this close is worth a detour. */
const POWER_GRAB = 260;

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
    // lined up on a close rival, from the centre side: aim through it, then lunge
    if (live && safe && side < 0 && world.canDash(b) && best < DASH_REACH) {
      const dx = foe.x - b.x;
      const dy = foe.y - b.y;
      const d = Math.hypot(dx, dy) || 1;
      world.setAim(b.id, b.x + (dx / d) * AIM_LEASH, b.y + (dy / d) * AIM_LEASH);
      world.dash(b.id);
      return;
    }
  } else if (Math.hypot(b.ax - b.x, b.ay - b.y) > 30) {
    return; // still gliding to where it was headed
  }

  // too close to the rim: head for the middle instead, whatever the plan was
  if (!safe) {
    tx = cx;
    ty = cy;
  }

  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const k = d > AIM_LEASH ? AIM_LEASH / d : 1;
  world.setAim(b.id, b.x + dx * k, b.y + dy * k);
}
