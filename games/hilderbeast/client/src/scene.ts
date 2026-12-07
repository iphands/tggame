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
}
