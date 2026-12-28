import { describe, expect, it } from 'vitest';
import { GUIDE_RADIUS, HAIR_RADII } from '../shared/src/radii';
import { GUIDE_FOR, guideGeometry, guideRadius, guideVisible } from '../client/src/guide';
import type { ToolId } from '../client/src/tools';

const toolIds: readonly ToolId[] = [
  'scissors', 'clippers', 'brush', 'tongs', 'dye', 'tonic', 'shampoo', 'shower', 'towel', 'dryer',
];

describe('local tool guides', () => {
  it('shares the mechanic radii and includes only the eight chosen tools', () => {
    expect(HAIR_RADII).toEqual({
      scissors: 13, clippers: 34, brush: 74, tongs: 62, dye: 46,
      tonic: 80, shampoo: 74, shower: 88, towel: 96, dryer: 135,
    });
    expect(GUIDE_RADIUS).toEqual({
      scissors: 13, clippers: 34, brush: 74, tongs: 62,
      dye: 46, tonic: 80, shampoo: 74, towel: 96,
    });
    expect(toolIds.map((id) => guideRadius(id))).toEqual([13, 34, 74, 62, 46, 80, 74, null, 96, null]);
    expect(GUIDE_FOR.shower).toBeNull();
    expect(GUIDE_FOR.dryer).toBeNull();
  });

  it('keeps the small-tool minimum display-only and the strokes inside it', () => {
    const small = guideGeometry(13, 0.5);
    expect(small.diameter).toBe(28);
    expect(small.centreline).toBeGreaterThan(0);
    expect(small.centreline + small.creamWidth / 2).toBeCloseTo(small.diameter / 2);
    expect(small.creamWidth).toBeLessThan(small.diameter);
    expect(small.lilacWidth).toBeLessThanOrEqual(small.creamWidth);

    const normal = guideGeometry(74, 1.5);
    expect(normal.diameter).toBe(222);
    expect(normal.centreline + normal.creamWidth / 2).toBeCloseTo(normal.diameter / 2);
    expect(guideGeometry(74, 1).diameter).toBe(148);
    expect(guideGeometry(74, 2).diameter).toBe(296);
  });

  it('shows only for an included tool in the scene, outside the table and sheets', () => {
    const base = {
      included: true, sheetOpen: false, overTable: false,
      pointerInside: true, held: true, mouse: false,
    };
    expect(guideVisible(base)).toBe(true);
    expect(guideVisible({ ...base, included: false })).toBe(false);
    expect(guideVisible({ ...base, sheetOpen: true })).toBe(false);
    expect(guideVisible({ ...base, overTable: true })).toBe(false);
    expect(guideVisible({ ...base, pointerInside: false })).toBe(false);
    expect(guideVisible({ ...base, held: false, mouse: true })).toBe(true);
    expect(guideVisible({ ...base, held: false, mouse: false })).toBe(false);
    expect(guideVisible({ ...base, held: false, mouse: true, pointerInside: false })).toBe(false);
  });
});
