import { describe, expect, it } from 'vitest';
import { most } from '../src/party/finale.js';

type Row = { id: string; kos: number; falls: number };
const rows: Row[] = [
  { id: 'a', kos: 3, falls: 5 },
  { id: 'b', kos: 1, falls: 2 },
  { id: 'c', kos: 3, falls: 1 },
];

describe('most', () => {
  it('names the one player on top', () => {
    expect(most(rows, (r) => r.falls)).toBe('a');
  });

  it('names nobody when the top ties', () => {
    expect(most(rows, (r) => r.kos)).toBeNull();
  });

  it('names nobody when the top has none', () => {
    expect(most([], (r) => r.kos)).toBeNull();
    expect(most([{ id: 'a', kos: 0, falls: 0 }], (r) => r.kos)).toBeNull();
  });
});
