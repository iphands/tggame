import { describe, it, expect, afterEach, vi } from 'vitest';
import { createDynRes, fitDpr, PIXEL_BUDGET } from '../src/client/canvas.js';

const TV = { w: 3840, h: 2160 }; // a 4K panel's browser window
const PHONE = { w: 390, h: 844 };
const BOARD = { w: 360, h: 520 }; // a drawbynum board on a phone

describe('fitDpr', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('leaves a phone alone: its pixels are few and its dpr is the cap', () => {
    vi.stubGlobal('window', { devicePixelRatio: 3 });
    expect(fitDpr(PHONE.w, PHONE.h)).toBe(2);
  });

  it('leaves a 1080p window alone', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    expect(fitDpr(1920, 1080)).toBe(1);
  });

  it('halves a 4K TV: the backing store lands on the budget', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const dpr = fitDpr(TV.w, TV.h);
    expect(dpr).toBeCloseTo(0.5, 6);
    expect(Math.round(TV.w * dpr) * Math.round(TV.h * dpr)).toBeLessThanOrEqual(PIXEL_BUDGET);
  });

  it('lets the budget rule an absurdly huge window', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    // 8K's worth of CSS pixels: the budget holds the backing store to 1080p's worth
    expect(fitDpr(7680, 4320, 3)).toBeCloseTo(Math.sqrt(PIXEL_BUDGET / (7680 * 4320)), 6);
  });

  it('honours a higher cap while the board stays under the budget', () => {
    vi.stubGlobal('window', { devicePixelRatio: 3 });
    expect(fitDpr(BOARD.w, BOARD.h, 3)).toBe(3);
  });

  it('survives a canvas that is not sized yet', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    expect(fitDpr(0, 0)).toBe(1);
  });
});

describe('createDynRes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.stubGlobal('window', { devicePixelRatio: 1 });
  });

  const at = (tier: number): number => Math.sqrt(TIERS[tier] / (TV.w * TV.h));
  const TIERS = [PIXEL_BUDGET, 1280 * 720, 960 * 540];

  it('starts at the full budget and says the machine is keeping up', () => {
    const res = createDynRes();
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(0), 6);
    expect(res.dpr(1920, 1080)).toBe(1);
    expect(res.slow()).toBe(false);
  });

  it('says slow once the picture has stepped down', () => {
    const res = createDynRes();
    for (let i = 0; i < 20; i++) res.sample(100);
    expect(res.slow()).toBe(true);
  });

  it('names the step it is on', () => {
    const res = createDynRes();
    expect(res.tier()).toBe(0);
    for (let i = 0; i < 20; i++) res.sample(100);
    expect(res.tier()).toBe(1);
    for (let i = 0; i < 200; i++) res.sample(100);
    expect(res.tier()).toBe(2); // the bottom, and no further
  });

  it('steps the picture down while frames stay slow', () => {
    const res = createDynRes();
    for (let i = 0; i < 20; i++) res.sample(100); // two seconds of 10 fps: one step
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(1), 6);
    for (let i = 0; i < 20; i++) res.sample(100); // still slow: the next step
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(2), 6);
  });

  it('stops at the bottom and grows back only after seconds of fast frames', () => {
    const res = createDynRes();
    for (let i = 0; i < 200; i++) res.sample(100); // well past the bottom step
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(2), 6);
    for (let i = 0; i < 100; i++) res.sample(16); // fast, but not six seconds of it
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(2), 6);
    for (let i = 0; i < 500; i++) res.sample(16); // six seconds of it: one step back up
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(1), 6);
    expect(res.slow()).toBe(true); // a step back is still a step down
    for (let i = 0; i < 500; i++) res.sample(16); // and back to the top
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(0), 6);
    expect(res.slow()).toBe(false);
  });

  it('does not take a hitch for a slow machine', () => {
    const res = createDynRes();
    for (let i = 0; i < 60; i++) res.sample(22);
    // a picture baked: one frame of over a second, and then as before
    res.sample(1200);
    for (let i = 0; i < 120; i++) res.sample(22);
    res.sample(700);
    for (let i = 0; i < 120; i++) res.sample(22);
    expect(res.tier()).toBe(0);
  });

  it('holds where frames are middling', () => {
    const res = createDynRes();
    for (let i = 0; i < 200; i++) res.sample(30); // 33 fps: neither complaint nor praise
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(0), 6);
  });

  it('lets a stall or a hidden tab pass without moving', () => {
    const res = createDynRes();
    for (let i = 0; i < 10; i++) res.sample(3000);
    for (let i = 0; i < 10; i++) res.sample(0);
    expect(res.dpr(TV.w, TV.h)).toBeCloseTo(at(0), 6);
  });
});
