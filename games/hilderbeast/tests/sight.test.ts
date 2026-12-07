import { describe, expect, it } from 'vitest';
import { SIGHT_R } from '../shared/src/constants';
import { COS, RAYS, SIN, WALL_GLOW, inSight, sightReach } from '../client/src/sight';

describe('inSight', () => {
  /** Open all round, but a wall 100 away along every ray between 80 and 100 degrees. */
  const rays = new Float32Array(RAYS).fill(SIGHT_R);
  for (let i = 80; i <= 100; i++) rays[i] = 100;

  it('reaches as far as the eye does, and a little way into a wall', () => {
    expect(sightReach(rays, 0)).toBe(SIGHT_R);
    expect(sightReach(rays, 90)).toBe(100 + WALL_GLOW);
  });

  it('keeps what is inside the outline and drops what is past it', () => {
    expect(inSight(500 + COS[90] * 50, 500 + SIN[90] * 50, 500, 500, rays)).toBe(true);
    expect(inSight(500 + COS[90] * 150, 500 + SIN[90] * 150, 500, 500, rays)).toBe(false);
    expect(inSight(500 + COS[0] * 150, 500 + SIN[0] * 150, 500, 500, rays)).toBe(true);
    expect(inSight(500 + COS[0] * (SIGHT_R + 5), 500, 500, 500, rays)).toBe(false);
  });

  it('never shows a dot past the outline: every dot it keeps is inside the reach of the ray it lies along', () => {
    let kept = 0;
    for (let n = 0; n < 4000; n++) {
      const a = (n * 0.61803) % (Math.PI * 2);
      const d = (n * 7.3) % (SIGHT_R + 40);
      const radius = n % 5;
      if (!inSight(500 + Math.cos(a) * d, 500 + Math.sin(a) * d, 500, 500, rays, radius)) continue;
      kept += 1;
      const i = Math.floor((a / (Math.PI * 2)) * RAYS) % RAYS;
      expect(d + radius).toBeLessThanOrEqual(sightReach(rays, i) + 1e-3);
    }
    expect(kept).toBeGreaterThan(500);
  });

  it('is careful at the edge of a wall: a dot beside the gap goes by the shorter ray', () => {
    // just outside the walled arc, but within a ray of it: the wall's reach is what counts
    const a = (79.5 / RAYS) * Math.PI * 2;
    expect(inSight(500 + Math.cos(a) * 150, 500 + Math.sin(a) * 150, 500, 500, rays)).toBe(false);
  });

  it('sees where it stands', () => {
    expect(inSight(500, 500, 500, 500, rays, 3)).toBe(true);
  });
});
