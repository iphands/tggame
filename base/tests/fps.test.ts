import { describe, it, expect } from 'vitest';
import { createFpsLine } from '../src/client/fps.js';

describe('createFpsLine', () => {
  it('seeds on the first frame with a duration', () => {
    const line = createFpsLine();
    expect(line(0)).toBe('');
    expect(line(16.7)).toBe('60 fps · 16.7 ms');
  });

  it('smooths a spike instead of jumping to it', () => {
    const line = createFpsLine();
    line(16.7);
    // 16.7 + (100 - 16.7) * 0.05 = 20.9 ms
    expect(line(100)).toBe('48 fps · 20.9 ms');
  });

  it('keeps reading through a frame with no duration', () => {
    const line = createFpsLine();
    line(33.4);
    expect(line(0)).toBe('30 fps · 33.4 ms');
  });

  it('keeps its own count per screen', () => {
    const a = createFpsLine();
    const b = createFpsLine();
    a(33.4);
    expect(b(0)).toBe('');
  });
});
