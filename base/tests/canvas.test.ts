import { describe, it, expect, afterEach, vi } from 'vitest';
import { fitDpr, PIXEL_BUDGET } from '../src/client/canvas.js';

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

  it('never goes below half, however huge the window', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    expect(fitDpr(7680, 4320, 3)).toBe(0.5);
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
