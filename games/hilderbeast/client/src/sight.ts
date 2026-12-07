/**
 * How far we can see each way from where we stand, as a ring of rays: the outline the lamp is cut
 * to, and what dust and sparks are kept inside. Drawing only: what is seen is decided by the
 * server's `sees`, and nothing here shows a body the snapshot did not carry.
 */
import { SIGHT_R } from '../../shared/src/constants';
import type { GameMap } from '../../shared/src/map';
import { rayDist } from '../../shared/src/sim';

/** Rays cast for the edge of what we can see. */
export const RAYS = 360;
/** How far light spills into a wall, so its face is lit. */
export const WALL_GLOW = 9;
export const COS = Float32Array.from({ length: RAYS }, (_, i) => Math.cos((i / RAYS) * Math.PI * 2));
export const SIN = Float32Array.from({ length: RAYS }, (_, i) => Math.sin((i / RAYS) * Math.PI * 2));

/** Fill `rays` with how far we can see along each, standing at `(x, y)`. */
export function castSight(map: GameMap, x: number, y: number, rays: Float32Array): void {
  for (let i = 0; i < RAYS; i++) rays[i] = rayDist(map, x, y, COS[i], SIN[i], SIGHT_R);
}

/** How far the light reaches along ray `i`: as far as we see, and a little way into the wall that stops it. */
export function sightReach(rays: Float32Array, i: number): number {
  return Math.min(SIGHT_R, rays[i] + WALL_GLOW);
}

/**
 * Is the whole of a dot `radius` across at `(px, py)` inside the outline, seen from `(x, y)`? On
 * the careful side: it goes by the shortest of the rays either side of it, so a dot is dropped a
 * little early and never shown a little late. (The 2D drawing clips to the outline; where
 * there is no clipping, this is what keeps a spark from showing round a corner.)
 */
export function inSight(px: number, py: number, x: number, y: number, rays: Float32Array, radius = 0): boolean {
  const dx = px - x;
  const dy = py - y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  const at = ((Math.atan2(dy, dx) / (Math.PI * 2)) * RAYS + RAYS) % RAYS;
  const i = Math.floor(at) % RAYS;
  let reach = sightReach(rays, i);
  reach = Math.min(reach, sightReach(rays, (i + 1) % RAYS), sightReach(rays, (i + RAYS - 1) % RAYS), sightReach(rays, (i + 2) % RAYS));
  return d + radius <= reach;
}
