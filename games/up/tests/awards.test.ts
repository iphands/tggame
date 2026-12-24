import { describe, expect, it } from 'vitest';
import { awards } from '../client/src/awards';
import type { Standing, Tally } from '../shared/src/types';

const none: Tally = { falls: 0, boops: 0, booped: 0, cucumbers: 0, ducks: 0, soaked: 0, pigeons: 0, biscuits: 0, parcels: 0, jeans: 0, naps: 0 };
const row = (id: string, t: Partial<Tally>): Standing => ({ id, h: 0, best: 0, ms: null, tally: { ...none, ...t } });

describe('the prizes', () => {
  it('gives every cat exactly one, and each prize to whoever has the most of it', () => {
    const got = awards([row('a', { naps: 9, cucumbers: 5 }), row('b', { cucumbers: 5, falls: 2 }), row('c', { falls: 3 }), row('d', {})]);
    expect(got.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(Object.fromEntries(got.map((x) => [x.id, x.name]))).toEqual({ a: 'Most Naps', b: 'Fear of Salad', c: 'Meant To Do That', d: 'Suspiciously Clean' });
    expect(new Set(got.map((x) => x.name)).size).toBe(4);
  });
});
