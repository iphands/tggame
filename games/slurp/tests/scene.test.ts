import { describe, expect, it } from 'vitest';
import { PRIZE, SWALLOW_MS } from '../shared/src/constants';
import type { FoodView } from '../client/src/live';
import { LAID_MS, SPILL_MS, foodPose, gravityIn, gravityR, type FoodPose, type SceneHole } from '../client/src/scene';

const food = (over: Partial<FoodView> = {}): FoodView => ({ id: 4, tier: 1, r: 14, x: 100, y: 100, tx: 100, ty: 100, state: 'on', at: 0, by: '', nudge: 0, ...over }) as FoodView;
const hole = (over: Partial<SceneHole> = {}): SceneHole => ({ id: 'a', x: 400, y: 100, r: 30, flags: 0, color: '#fff', name: 'A', pulse: 0, self: false, ...over });
const pose = (): FoodPose => ({ x: 0, y: 0, size: 0, turn: 0, alpha: 0, warn: false });

describe('foodPose', () => {
  it('lies where it is, whole and its own size, once it has settled', () => {
    const p = foodPose(food(), LAID_MS * 2, [], null, pose());
    expect([p.x, p.y, p.size, p.alpha, p.warn]).toEqual([100, 100, 1, 1, false]);
  });

  it('drops in bigger and fainter when it has just been laid', () => {
    const p = foodPose(food({ at: 1000 }), 1000 + LAID_MS / 2, [], null, pose());
    expect(p.alpha).toBeCloseTo(0.5, 6);
    expect(p.size).toBeCloseTo(1.35, 6);
  });

  it('is drawn into the hole that is swallowing it, shrinking', () => {
    const holes = [hole()];
    const p = foodPose(food({ state: 'eaten', by: 'a', at: 0 }), SWALLOW_MS, holes, null, pose());
    expect(p.x).toBeCloseTo(400, 6);
    expect(p.size).toBeCloseTo(0.15, 6);
  });

  it('fades as it tumbles off the blanket', () => {
    const p = foodPose(food({ state: 'spilt', at: 0 }), SPILL_MS / 2, [], null, pose());
    expect(p.alpha).toBeCloseTo(0.5, 6);
  });

  it('wears the ring only when it is too big for our hole and near it', () => {
    const big = food({ r: 60 });
    expect(foodPose(big, LAID_MS * 2, [], { x: 130, y: 100, r: 20 }, pose()).warn).toBe(true);
    expect(foodPose(big, LAID_MS * 2, [], { x: 900, y: 100, r: 20 }, pose()).warn).toBe(false);
    expect(foodPose(big, LAID_MS * 2, [], null, pose()).warn).toBe(false);
    expect(foodPose(food({ r: 5 }), LAID_MS * 2, [], { x: 110, y: 100, r: 40 }, pose()).warn).toBe(false);
  });

  it('makes a prize box breathe, and nothing else', () => {
    const sizes = [0, 100, 200, 300].map((now) => foodPose(food({ tier: PRIZE }), LAID_MS * 2 + now, [], null, pose()).size);
    expect(new Set(sizes).size).toBeGreaterThan(1);
  });
});

describe("Super Gravity's rings", () => {
  it('start as far as the pull reaches and close on the rim, growing stronger', () => {
    expect(gravityR(50, 0)).toBeGreaterThan(gravityR(50, 0.5));
    expect(gravityR(50, 1)).toBeCloseTo(50, 6);
  });

  it('are spread evenly through their time', () => {
    const k = [0, 1, 2].map((i) => gravityIn(450, i));
    for (const v of k) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of k) expect(v).toBeLessThan(1);
    expect(new Set(k.map((v) => v.toFixed(3))).size).toBe(3);
  });
});
