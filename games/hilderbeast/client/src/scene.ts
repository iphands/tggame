/**
 * One frame of a round, as plain facts: who is where, what is lit, what is fading. `screens/play.ts`
 * works it out once a frame (and does everything that changes with it: the dust that is kicked up,
 * the noise that has had its time), and a renderer only draws it. There are two: `render2d.ts` on a
 * 2D canvas, and `gl/renderer.ts` on the GPU. Neither decides anything.
 */
import type { Part } from './juice';
import type { Glow, LampLook } from './light';

/** The camera: where it looks, CSS pixels to the world unit (`want` is where that is easing to), the screen in CSS pixels, this frame's shake. */
export type View = { x: number; y: number; scale: number; want: number; cw: number; ch: number; sx: number; sy: number };

/** Where a body was a moment ago, drawn faded behind it at a boost or a dash. */
export type After = { x: number; y: number; facing: number; flags: number; alpha: number };

export type SceneBody = {
  id: string;
  x: number;
  y: number;
  facing: number;
  flags: number;
  color: string;
  name: string;
  /** Our own body. */
  self: boolean;
  /** How far it has walked, while it is on the move and may hop; -1 otherwise. */
  walk: number;
  /** Furthest back first. Empty unless it is boosting or dashing. */
  after: After[];
};

/** A word that rises and fades: "+40", "Ouch!". */
export type Float = { x: number; y: number; at: number; text: string; color?: string };

export type Scene = {
  now: number;
  dt: number;
  /** How far into the round we are, in ms: the spikes go by it. */
  timeMs: number;
  view: View;
  /** Real pixels to the CSS pixel. */
  dpr: number;
  /** What of the house is on screen, in world units, with a little to spare. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** The extra motion, for everyone who has not asked for less. */
  lively: boolean;
  /** False when the machine had to step its picture down: the decoration goes. */
  trim: boolean;
  /** How much larger everybody is drawn: more than 1 on a screen that shows the whole house. */
  big: number;
  /** Which pills are there, a bit each. */
  pills: number;
  /** The chores and the ways out (Escape only; empty otherwise). `progress` 0 to 100. */
  tasks: { x: number; y: number; progress: number; busy: boolean }[];
  exits: { x: number; y: number; open: boolean }[];
  /** Beast doors (none while they are switched off). */
  portals: { x: number; y: number; flare: number; pair: number }[];
  /** Everybody to draw, furthest up the screen first. */
  shown: SceneBody[];
  /** Our own side out of sight: drawn over the dark, as markers. */
  unseen: SceneBody[];
  /** Dust, drops, sparks and rings. */
  parts: readonly Part[];
  /** The house is dark to us: we see by our own light, as far as `rays` reach from `eye`. */
  lit: boolean;
  eye: { x: number; y: number };
  rays: Float32Array;
  lamp: LampLook;
  /** The lesser lights, when `lit`. */
  glows: Glow[];
  /** How far through its time the ! over our head is, 0 to 1, or -1 with none. */
  alert: number;
  /** What a Beast heard: rings that spread and fade. */
  noises: readonly { x: number; y: number; k: number; at: number }[];
  floats: readonly Float[];
  /** How much of the red at the edges of the screen is showing, 0 to 1: a Beast is near. */
  dread: number;
};

export interface Renderer {
  readonly kind: '2d' | 'gl';
  /** The canvas it draws on. `screens/play.ts` sizes it. */
  readonly canvas: HTMLCanvasElement;
  draw(scene: Scene): void;
  /** A font or a picture arrived late: whatever was baked without it is baked again. */
  stale(): void;
  /** False once it can draw no more (its context was taken and not given back): another must take over. */
  alive(): boolean;
  /** A word about itself for the heartbeat. */
  info(): string;
  /**
   * What it has baked since it was last asked, and how long that took, for the heartbeat
   * (`baked house 310 ms · 41 sprites 85 ms`); '' if nothing. Baking is what a round's first
   * frames go on, and only the screen itself can say how long its own takes.
   */
  baked(): string;
}

/** The words for `Renderer.baked`: the house (`houseMs`, 0 if it was not baked) and `n` small pictures in `smallMs`. */
export function bakedLine(houseMs: number, n: number, smallMs: number): string {
  const parts: string[] = [];
  if (houseMs > 0) parts.push(`house ${houseMs.toFixed(0)} ms`);
  if (n > 0) parts.push(`${n} sprites ${smallMs.toFixed(0)} ms`);
  return parts.length ? `baked ${parts.join(' · ')}` : '';
}

/** The ! over our head when a Beast comes into sight: the word, how it is written, how far up it stands. */
export const ALERT = { text: '!', px: 34, ink: 5, color: '#ff5d73', up: 44 };
/** How big it is `since` (0 to 1) through its time: it pops in and settles, with a tremble. And how much of it is there: it fades at the end. */
export const alertPop = (since: number): number => 1 + (since < 0.15 ? 1 - since / 0.15 : 0) * 0.8 + Math.sin(since * 30) * 0.04;
export const alertAlpha = (since: number): number => (since > 0.75 ? (1 - since) * 4 : 1);

/** The words that rise and fade: how they are written, how long they last (ms), how far they rise. */
export const FLOAT = { px: 22, ink: 4, color: '#ff5d73', ms: 1200, rise: 30 };

/** The rings of a noise: their colour, how strong when new, how wide the line. */
export const NOISE = { rgb: '255,210,63', a: 0.9, w: 3 };
/** How many rings a noise `k` loud has, and how far out ring `i` is this moment. */
export const noiseRings = (k: number): number => Math.min(3, k + 1);
export const noiseRingR = (now: number, i: number): number => 20 + ((now / 14 + i * 26) % 78);

/**
 * The two things laid over the whole screen, as `styles.css` has them (`.hud::before` and
 * `.dread`): the 2D drawing leaves them to the page, the GPU's draws them itself so the browser
 * has no full-screen layer to blend over the canvas. Keep the two in step.
 *
 * Each is a gradient from the middle of the screen out to its corners: `[how far out, colour]`.
 */
export const VIGNETTE: [number, string][] = [[0.55, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.4)']];
export const DREAD: [number, string][] = [[0, 'rgba(190,20,40,0.12)'], [0.45, 'rgba(190,20,40,0.3)'], [1, 'rgba(150,0,20,0.78)']];
/** And the red that closes in from the very edges (the page's inset shadow, near enough): its colour, how strong at the edge, how far in it reaches (CSS pixels). */
export const DREAD_EDGE = { rgb: '120,0,15', a: 0.6, reach: 110 };
