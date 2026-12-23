import { describe, expect, it } from 'vitest';
import { padArrow } from '../client/src/input';

describe('the arrow under a thumb', () => {
  it('is the one it lands on, as it lies on the screen', () => {
    expect(padArrow(0.7, 0.1)).toBe(0);
    expect(padArrow(0.1, 0.7)).toBe(1);
    expect(padArrow(-0.7, 0.1)).toBe(2);
    expect(padArrow(0.1, -0.7)).toBe(3);
  });

  it('is none in the very middle, or the one it was on', () => {
    expect(padArrow(0.05, 0.05)).toBe(-1);
    expect(padArrow(0.05, 0.05, 2)).toBe(2);
  });

  it('does not flicker along a diagonal, but changes once the thumb means it', () => {
    expect(padArrow(0.5, -0.55, 0)).toBe(0);
    expect(padArrow(0.55, -0.5, 3)).toBe(3);
    expect(padArrow(0.3, -0.6, 0)).toBe(3);
    // straight across, or past the far side of the old one: at once
    expect(padArrow(-0.5, 0.45, 0)).toBe(2);
    expect(padArrow(-0.45, -0.5, 0)).toBe(3);
  });
});
