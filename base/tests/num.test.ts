import { describe, expect, it } from 'vitest';
import { clamp } from '../src/shared/num.js';
import { clamp as kitClamp } from '../src/party/draw/kit.js';
import { clamp as stampClamp } from '../src/client/stamps.js';

describe('clamp', () => {
  it('keeps a number between its bounds', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(0, 0, 10)).toBe(0);
  });

  it('is the one clamp the drawing kit and the stamped lead re-export', () => {
    expect(kitClamp).toBe(clamp);
    expect(stampClamp).toBe(clamp);
  });
});
