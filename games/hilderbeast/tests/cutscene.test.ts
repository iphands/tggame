import { describe, expect, it } from 'vitest';
import { SAYINGS, sayingFor } from '../client/src/cutscene';

describe('what Hilder says', () => {
  it('is one saying, the same for the same catch', () => {
    for (let seed = 0; seed < 500; seed += 7) {
      expect(SAYINGS).toContain(sayingFor(seed));
      expect(sayingFor(seed)).toBe(sayingFor(seed));
    }
  });
  it('gets round to all of them', () => {
    const said = new Set<string>();
    for (let seed = 0; seed < 60; seed++) said.add(sayingFor(seed));
    expect(said.size).toBe(SAYINGS.length);
  });
});
