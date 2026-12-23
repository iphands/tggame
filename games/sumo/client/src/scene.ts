/**
 * What a frame of the ring is, as plain facts, and what draws one. `scene()` in `screens/play.ts`
 * does everything that changes with a frame (footprints pressed, a flash fading, the noise of a
 * fall, a spark forgotten); the `Renderer` (`gl/renderer.ts`, on the GPU) only
 * draws what it is handed. Its numbers live here and in `art.ts`.
 */
import type { Drawing } from '@tggame/base/client/gl/guard';
import type { Motes } from '@tggame/base/client/gl/motes';
import type { Hand } from '@tggame/base/client/label';
import type { SteerView } from '@tggame/base/client/steer';
import { INK, SUN, type Print, type Puff } from './art';
import type { OutFrame, OutInstance } from './outs';

export type SceneBody = { x: number; y: number; r: number; color: string; flags: number; /** Which way it faces. */ fdx: number; fdy: number; /** 0 to 1: just hit. */ pulse: number; self: boolean; name: string; /** How far it rocks as it stamps along (radians), and whether its eyes are shut just now. */ rock: number; blink: boolean };
export type SceneBumper = { x: number; y: number; /** ms since it was set down, and since it last fired (-1: not lately). */ age: number; hitAge: number };
export type ScenePower = { kind: number; x: number; y: number; age: number };
/** A body going out: its sequence, where it began, and how far through it is (ms). */
export type SceneOut = { inst: OutInstance; frame: OutFrame; t: number; color: string };
export type Spark = { x: number; y: number; vx: number; vy: number; at: number; color: string };
export type Float = { x: number; y: number; at: number; text: string };

export type Scene = {
  now: number;
  /** The camera: where it looks, CSS pixels to the world unit, and the screen's size in CSS pixels. */
  view: SteerView;
  /** Canvas pixels to the CSS pixel. */
  dpr: number;
  /** The jolt of something landing, in CSS pixels. */
  shx: number;
  shy: number;
  ringR: number;
  prints: Print[];
  puffs: Puff[];
  bumpers: SceneBumper[];
  powers: ScenePower[];
  /** Everybody still in, our own body last: a pile-up at the closing rim never buries the one you are. */
  bodies: SceneBody[];
  outs: SceneOut[];
  sparks: Spark[];
  floats: Float[];
  /** Sweat, grit, and the flashes going off in the crowd. */
  motes: Motes;
  /** Decoration is wanted here: the lanterns flicker. */
  lively: boolean;
};

export interface Renderer extends Drawing<Scene> {
  /** A word about itself for the heartbeat. */
  info(): string;
  /** A font arrived late: whatever was baked without it is baked again. */
  stale(): void;
}

export const SPARK_MS = 380;
export const FLOAT_MS = 1100;
/** A spark `t` (0 to 1) through its time: how big, and how far it has flown. */
export const sparkR = (t: number): number => 3.2 * (1 - t) + 1;
export const sparkFly = (t: number): number => t * 0.38;

/** A name over a body (in CSS pixels, whatever the camera): how it is written, and how far over the head. */
export const NAME: Hand = { font: "16px 'Patrick Hand', cursive", size: 16, color: INK, ink: 'rgba(255,246,232,.9)', inkWidth: 4 };
export const NAME_UP = 9;
/** The words that rise from the ring. */
export const FLOAT: Hand = { font: "26px 'Chewy', cursive", size: 26, color: SUN, ink: INK, inkWidth: 5 };
export const floatX = (sx: number, cw: number): number => Math.min(cw - 30, Math.max(30, sx));
export const floatY = (sy: number, ch: number, t: number): number => Math.min(ch - 30, Math.max(60, sy)) - t * 40;
export const floatAlpha = (t: number): number => 1 - t * t;

/** The tag over your own body: how far over its head, and room for it about that point (CSS pixels). */
export const YOU_UP = 26;
export const YOU_BOX = { x0: -34, y0: -16, x1: 34, y1: 16 };

/** The small tag over your own body, about the point it hangs from: the ring round you hides your name, so it is said here instead. */
export function drawYou(ctx: CanvasRenderingContext2D): void {
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.font = "bold 14px 'Patrick Hand', cursive";
  const w = ctx.measureText('YOU').width + 18;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -13, w, 20, 10);
  ctx.fillStyle = SUN;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4.5, 7);
  ctx.lineTo(4.5, 7);
  ctx.lineTo(0, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.fillText('YOU', 0, -3);
  ctx.textBaseline = 'alphabetic';
}
