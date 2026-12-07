/**
 * How sharp a canvas may be. A canvas's backing store is kept under a pixel budget, however big
 * the window is: a phone's canvas sits far under it and never notices, but a 4K TV's browser (or
 * a desktop maximised on one) would clear and repaint 8.3 million pixels a frame on hardware that
 * chokes on exactly that. Under the budget the browser scales the picture up instead — flat-colour
 * art does not notice from across the room — and the paint underneath is a fraction of it.
 *
 * The budget alone cannot know what a device can afford, so `createDynRes` steps it: a screen
 * starts at the full budget and the picture shrinks while frames stay slow and grows back once
 * they are comfortably fast. A desktop never steps (its frames are fast); a weak TV ends up at a
 * smaller canvas than a desktop without either being told.
 */

/** Backing-store pixels a canvas may hold at the top step: 1920×1080 worth. */
export const PIXEL_BUDGET = 1920 * 1080;

/** The steps a dynamic picture goes through, biggest first: 1080p's, 720p's and 540p's worth. */
const TIERS = [PIXEL_BUDGET, 1280 * 720, 960 * 540];

/** The step rules: frames slower than this (under 25 fps) are slow, faster than this (over 50) fast. */
const SLOW_MS = 40;
const FAST_MS = 20;
/** Slow for this long in a row and the picture shrinks; fast for this long and it grows back. */
const DOWN_FOR_MS = 1500;
const UP_FOR_MS = 6000;
/**
 * No one frame counts for more than this. A hitch (a picture baked, a font arriving) is one long
 * frame, not a slow machine: taken whole, half a second of it reads as a second and a half of slow
 * frames and costs the screen a step it never gets back. A machine that really is this slow still
 * steps down, a little later.
 */
const HITCH_MS = 100;

/**
 * The dpr to size a `cw`×`ch` CSS-pixel canvas at: the device's own, capped at `cap` (drawing
 * boards ask for more than games do), or less when that many backing pixels would spill `budget`.
 * Call it with the same size the canvas is being sized at, and again wherever the drawing sets
 * its transform, so the two always agree.
 */
export function fitDpr(cw: number, ch: number, cap = 2, budget = PIXEL_BUDGET): number {
  const raw = Math.min(cap, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  const room = Math.sqrt(budget / (cw * ch));
  return Math.min(raw, room);
}

export type DynRes = {
  /** Feed it every frame's raw duration in ms, before asking for the dpr. */
  sample: (dtMs: number) => void;
  /** The dpr for a `cw`×`ch` canvas at the step the frame times have earned. */
  dpr: (cw: number, ch: number, cap?: number) => number;
  /** True once the picture has had to step down: the machine is struggling, and decoration is what to cut. */
  slow: () => boolean;
  /** Which step the picture is on, 0 the biggest: for the log, so a step reads as a number. */
  tier: () => number;
};

/** A dynamic-resolution budget for one screen: see the note at the top of this file. */
export function createDynRes(): DynRes {
  let tier = 0;
  let ms = 0; // the smoothed frame time, for the rules below and nothing else
  let slowFor = 0; // ms of slow frames in a row
  let fastFor = 0; // ms of fast frames in a row
  return {
    sample(dtMs: number): void {
      if (dtMs <= 0 || dtMs >= 2000) return; // a stall or a hidden tab is not a frame rate
      dtMs = Math.min(dtMs, HITCH_MS);
      ms = ms ? ms + (dtMs - ms) * 0.05 : dtMs;
      if (ms > SLOW_MS) {
        fastFor = 0;
        slowFor += dtMs;
        if (slowFor >= DOWN_FOR_MS && tier < TIERS.length - 1) {
          tier += 1;
          slowFor = 0;
        }
      } else if (ms < FAST_MS) {
        slowFor = 0;
        fastFor += dtMs;
        if (fastFor >= UP_FOR_MS && tier > 0) {
          tier -= 1;
          fastFor = 0;
        }
      } else {
        // in between: neither complaint nor praise, and neither counter runs
        slowFor = 0;
        fastFor = 0;
      }
    },
    dpr(cw: number, ch: number, cap = 2): number {
      return fitDpr(cw, ch, cap, TIERS[tier]);
    },
    slow(): boolean {
      return tier > 0;
    },
    tier(): number {
      return tier;
    },
  };
}
