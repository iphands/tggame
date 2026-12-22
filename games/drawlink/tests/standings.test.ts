import { describe, expect, it } from 'vitest';
import { headline } from '../client/src/standings';

const table = (...scores: number[]) => scores.map((score, i) => ({ id: `p${i}`, name: 'ABCDEF'[i], score }));

describe('the finale headline', () => {
  it('names the winner, or nobody', () => {
    expect(headline(table(10, 30, 20), 'p1')).toBe('You win!');
    expect(headline(table(10, 30, 20), 'p0')).toBe('B wins!');
    expect(headline(table(0, 0), 'p0')).toBe('Nobody scored!');
    expect(headline([], 'p0')).toBe('Nobody scored!');
  });

  it('names everybody who shares the top score', () => {
    expect(headline(table(120, 120, 0), 'p1')).toBe('You and A win!');
    expect(headline(table(120, 120, 0), 'p2')).toBe('A and B win!');
    expect(headline(table(120, 120, 120), 'p2')).toBe('You, A and B win!');
    expect(headline(table(50, 50, 50, 50, 50), 'p4')).toBe('You and 4 others tie for first!');
    expect(headline(table(50, 50, 50, 50, 10), 'p4')).toBe('4 players tie for first!');
  });
});
