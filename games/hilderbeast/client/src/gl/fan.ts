/**
 * Everything in sight as triangles: a fan from where we stand out to the end of every ray, which
 * is the very outline the 2D drawing clips its lamp to (`sightPath`). Nothing is lit past it.
 */
import type { Batch } from '@tggame/base/client/gl/batch';
import { COS, RAYS, SIN, sightReach } from '../sight';

/**
 * Put the fan into `batch`. Each triangle is coloured along its rays from a strip of texture:
 * `u0` where we stand, `u1` at `reach` from us (and no further along the strip than that), on the
 * row `v`; all of it multiplied by the premultiplied colour `r, g, b, a`.
 *
 * `soft` world units past the outline the fan fades to nothing, so the cut has no stair to it. That
 * strip is outside the outline, but it shows only what was already drawn there, dimmer: it lights
 * nothing new, as the soft edge of the 2D drawing's upscaled lightmap does not.
 */
export function fanInto(batch: Batch, x: number, y: number, rays: Float32Array, reach: number, soft: number, u0: number, u1: number, v: number, r: number, g: number, b: number, a: number): void {
  const span = u1 - u0;
  let d0 = sightReach(rays, RAYS - 1);
  let i0 = RAYS - 1;
  for (let i = 0; i < RAYS; i++) {
    const d1 = sightReach(rays, i);
    const ua = u0 + span * Math.min(1, d0 / reach);
    const ub = u0 + span * Math.min(1, d1 / reach);
    const ax = x + COS[i0] * d0;
    const ay = y + SIN[i0] * d0;
    const bx = x + COS[i] * d1;
    const by = y + SIN[i] * d1;
    // a triangle is a quad whose last corner is on its first
    batch.corner(x, y, u0, v, r, g, b, a);
    batch.corner(ax, ay, ua, v, r, g, b, a);
    batch.corner(bx, by, ub, v, r, g, b, a);
    batch.corner(x, y, u0, v, r, g, b, a);
    if (soft > 0) {
      batch.corner(ax, ay, ua, v, r, g, b, a);
      batch.corner(bx, by, ub, v, r, g, b, a);
      batch.corner(bx + COS[i] * soft, by + SIN[i] * soft, ub, v, 0, 0, 0, 0);
      batch.corner(ax + COS[i0] * soft, ay + SIN[i0] * soft, ua, v, 0, 0, 0, 0);
    }
    d0 = d1;
    i0 = i;
  }
}
