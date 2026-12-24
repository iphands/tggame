import { describe, expect, it } from 'vitest';
import { BODIES, COATS, FACES, HATS, LOOKS, lookNo, lookOf } from '../shared/src/constants';

const parts = (n: number): [number, number, number, number] => {
  const l = lookOf(n);
  return [BODIES.indexOf(l.body), COATS.indexOf(l.coat), HATS.indexOf(l.hat), FACES.indexOf(l.face)];
};

describe('what a cat looks like', () => {
  it('has one number for every shape, coat, hat and face, and gets back to it', () => {
    for (let n = 0; n < LOOKS; n++) expect(lookNo(...parts(n))).toBe(n);
  });
  it('keeps its face when it changes its hat', () => {
    const [b, c, t, f] = parts(700);
    expect(parts(lookNo(b, c, (t + 1) % HATS.length, f))).toEqual([b, c, (t + 1) % HATS.length, f]);
  });
});
