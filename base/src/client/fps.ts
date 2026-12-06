/**
 * The frame rate for the on-screen graph: an exponential smoothing of the frame's own duration,
 * so the line a game adds (`setNetExtra('fps', fpsLine(dt * 1000))` beside its other lines) reads
 * steady instead of jittering with every frame. Made per screen, the way a frame guard is.
 */

/** How much of the old reading each new frame keeps: about a third of a second to settle. */
const SMOOTH = 0.05;

/** A gap this long is a stall or a hidden tab, not a frame rate: the reading keeps what it had. */
const STALL_MS = 2000;

/**
 * One frame's duration in ms in, the smoothed words out: "58 fps · 17.2 ms". Feed it the raw gap
 * between frames, not a dt the sim has clamped: a clamp floors the reading at whatever it clamps
 * to, and the frames it hides are the ones worth seeing. '' before the first frame with a duration.
 */
export function createFpsLine(): (dtMs: number) => string {
  let ms = 0;
  return (dtMs: number): string => {
    if (dtMs > 0 && dtMs < STALL_MS) ms = ms ? ms + (dtMs - ms) * SMOOTH : dtMs;
    if (!ms) return '';
    return `${(1000 / ms).toFixed(0)} fps · ${ms.toFixed(1)} ms`;
  };
}
