/**
 * Sight as light. Where the game used to lay a flat dark over everything out of sight, it now
 * lights the picture: a lamp where we stand, shining exactly as far as we can see (the outline is
 * the same one the dark was cut to), and moonlight on the rest of the house. The light is drawn
 * small into a texture of its own and multiplied over the picture, which is what makes its edges soft.
 * Drawing only: nothing here decides what is seen. That is still the server's `sees`.
 */

/** A lesser light: a pill, an open way out, a window, her ears. `rgb` as `'120,96,30'`. */
export type Glow = { x: number; y: number; r: number; rgb: string; a: number };

/** The colours of a lamp from its middle to its rim, the warmth it adds, and the light there is with no lamp at all. */
export type LampLook = { stops: [number, string][]; warm: string; ambient: string };

/** Moonlight: what the house is lit by where our own light does not reach. */
export const AMBIENT = '#232a52';
/** A Cousin's lamp: warm. */
export const COUSIN_LAMP: LampLook = {
  stops: [[0, '#fffaf0'], [0.3, '#ffe9c2'], [0.62, '#d9a57c'], [0.86, '#6a5672'], [1, AMBIENT]],
  warm: '255,176,96',
  ambient: AMBIENT,
};
/** A Beast sees by her ears, which glow green. */
export const BEAST_LAMP: LampLook = {
  stops: [[0, '#f6fff4'], [0.3, '#d6f7dc'], [0.62, '#8fbf9f'], [0.86, '#4f6278'], [1, AMBIENT]],
  warm: '150,255,190',
  ambient: AMBIENT,
};

/** Specks of dust, each on its own slow way round the lamp. */
const MOTES = Array.from({ length: 46 }, (_, i) => {
  const f = (k: number): number => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  return { a: f(1) * 6.28, d: 30 + f(2) * 300, s: 0.2 + f(3) * 0.5, p: f(4) * 6.28 };
});

/** How many specks there are, their colour, how strong at their brightest, and how big (world units). */
export const MOTE_COUNT = MOTES.length;
export const MOTE_RGB = '255,236,190';
export const MOTE_ALPHA = 0.5;
export const MOTE_SIZE = 1.8;

/** Speck `i` round a lamp at `(x, y)` that shines `r` far: `out` is filled with where it is and how bright (0 to 1). */
export function moteAt(i: number, now: number, x: number, y: number, r: number, out: number[]): number[] {
  const m = MOTES[i];
  const a = m.a + (now / 9000) * m.s;
  const d = m.d + Math.sin(now / 2300 + m.p) * 18;
  out[0] = x + Math.cos(a) * d;
  out[1] = y + Math.sin(a) * d * 0.8 + Math.sin(now / 1700 + m.p) * 6;
  out[2] = (0.25 + 0.75 * Math.abs(Math.sin(now / 1300 + m.p))) * Math.max(0, Math.min(1, 1.15 - d / (r * 0.8)));
  return out;
}

/** How far a lamp that shines `r` far reaches this moment: it flickers a little, unless motion is off. */
export const lampRadius = (r: number, now: number, flicker: boolean): number => r * (flicker ? 1 + 0.02 * Math.sin(now / 90) + 0.015 * Math.sin(now / 37) : 1);

/** Inside this far from its middle a lamp is all its first colour (world units). */
export const LAMP_CORE = 8;
/** The warmth a lamp adds over the picture: how far out it reaches, as a share of the lamp's own reach, and how strong. */
export const WARM_REACH = 0.72;
export const WARM_ALPHA = 0.17;
