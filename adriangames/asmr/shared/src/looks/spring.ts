/** Springs, for everything that wobbles. Pure: the caller brings the time that has passed. */

export type Spring = { v: number; pos: number };

/**
 * Move a spring `dt` seconds toward `target`. `stiff` is how hard it pulls, `damp` how soon it
 * settles. A long frame is taken in small steps, so a slow machine never makes one explode.
 */
export function stepSpring(s: Spring, target: number, stiff: number, damp: number, dt: number): void {
  let left = Math.min(0.1, Math.max(0, dt));
  while (left > 0) {
    const step = Math.min(left, 1 / 120);
    s.v += ((target - s.pos) * stiff - s.v * damp) * step;
    s.pos += s.v * step;
    left -= step;
  }
}

/** The way from (x, y), no longer than `max`: a pull that gets heavier the further it goes. */
export function softLimit(x: number, y: number, max: number): { x: number; y: number } {
  const d = Math.hypot(x, y);
  if (d < 1e-6) return { x: 0, y: 0 };
  const k = (max * Math.tanh(d / max)) / d;
  return { x: x * k, y: y * k };
}
