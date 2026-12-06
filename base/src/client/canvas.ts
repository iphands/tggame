/**
 * How sharp a canvas may be. A canvas's backing store is kept under a pixel budget, however big
 * the window is: a phone's canvas sits far under it and never notices, but a 4K TV's browser (or
 * a desktop maximised on one) would clear and repaint 8.3 million pixels a frame on hardware that
 * chokes on exactly that. Under the budget the browser scales the picture up instead — flat-colour
 * art does not notice from across the room — and the paint underneath is a fraction of it.
 */

/** Backing-store pixels a canvas may hold: 1920×1080 worth. */
export const PIXEL_BUDGET = 1920 * 1080;

/** Never below half: a huge window stays a picture, not a postage stamp. */
const MIN_SCALE = 0.5;

/**
 * The dpr to size a `cw`×`ch` CSS-pixel canvas at: the device's own, capped at `cap` (drawing
 * boards ask for more than games do), or less when that many backing pixels would spill the
 * budget. Call it with the same size the canvas is being sized at, and again wherever the
 * drawing sets its transform, so the two always agree.
 */
export function fitDpr(cw: number, ch: number, cap = 2): number {
  const raw = Math.min(cap, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  const room = Math.sqrt(PIXEL_BUDGET / (cw * ch));
  return Math.min(raw, Math.max(MIN_SCALE, room));
}
