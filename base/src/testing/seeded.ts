/** Helpers for the games' tests. */
import { makeRng, type Rng } from '../shared/rng.js';

/** Deterministic RNG (mulberry32). */
export function seeded(seed = 1): Rng {
  return makeRng(seed);
}
