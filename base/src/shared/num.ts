/** Small numbers every side of every game needs. Pure: no clocks, no chance. */

/** `n` kept between `lo` and `hi`. */
export function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}
