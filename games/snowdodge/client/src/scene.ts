/**
 * What a frame of the court is, as plain facts, and what draws one. `scene()` in `screens/play.ts`
 * does everything that changes with a frame (a ball comes down, a flash fades, a word rises); the
 * `Renderer` (`gl/renderer.ts`, on the GPU) only draws what it is handed.
 *
 * Everything here is in *view* units: the world turned so that your own team is at the bottom of a
 * phone (or on the left of a wide screen), and the court's middle at (0, 0). "Up" on the screen
 * is -y, which is the way a snowball rises.
 */
import type { Drawing } from '@tggame/base/client/gl/guard';
import type { Motes } from '@tggame/base/client/gl/motes';
import type { Hand } from '@tggame/base/client/label';
import { INK, SUN, type Pose } from './art';

/** A quarter-turn count: 0 is the world as it is (team 0 on the left). */
export type Rot = 0 | 1 | 2 | 3;

/** A world point (or direction) turned for the screen. */
export function turn(x: number, y: number, rot: Rot): { x: number; y: number } {
  switch (rot) {
    case 0:
      return { x, y };
    case 1:
      return { x: -y, y: x };
    case 2:
      return { x: -x, y: -y };
    case 3:
      return { x: y, y: -x };
  }
}

/** A point (or direction) on the screen back in the world. */
export function unturn(x: number, y: number, rot: Rot): { x: number; y: number } {
  return turn(x, y, ((4 - rot) % 4) as Rot);
}

export type SceneKid = {
  x: number;
  y: number;
  fx: number;
  fy: number;
  pose: Pose;
  /** How far a throw is wound (0 to 1). */
  charge: number;
  team: 0 | 1;
  /** The player's own colour: their hat. */
  hat: string;
  self: boolean;
  name: string;
  jailed: boolean;
  /** 0 to 1: just hit, or just caught one. */
  flash: number;
  /** 0 to 1: how far through packing a snowball. */
  scoop: number;
  /** Empty hands: the faint pack track shows round yours, so standing still to pack is visible before it starts. */
  empty: boolean;
  /** How far it has walked (view units), and whether it is walking now (0 to 1): the swing of its boots and mitts. */
  stride: number;
  walk: number;
  /** Their player has dropped off. */
  away: boolean;
};

/** A snowball in the air: the ground under it, how high it is, how far through its flight, and where it comes down. */
export type SceneBall = { x: number; y: number; h: number; k: number; x1: number; y1: number; team: 0 | 1; mine: boolean; /** Coming at us: its marker is drawn bold. */ threat: boolean };
export type Splat = { x: number; y: number; at: number; seed: number };
export type Float = { x: number; y: number; at: number; text: string; color: string };

export type Scene = {
  now: number;
  /** The screen in CSS pixels, CSS pixels to the world unit, and how the court is turned. */
  view: { cw: number; ch: number; scale: number; rot: Rot; /** CSS pixels the court sits below the middle (room for the top bar). */ dy: number };
  /** Canvas pixels to the CSS pixel. */
  dpr: number;
  /** How deep each half is right now. */
  half: number;
  /** Our team (-1 when only watching): its half is drawn a touch warmer. */
  myTeam: number;
  kids: SceneKid[];
  balls: SceneBall[];
  splats: Splat[];
  floats: Float[];
  /** Snow kicked up, breath, the powder of a splash (view units). */
  motes: Motes;
  /** Decoration is wanted here: snow falls, breath shows. */
  lively: boolean;
  /** A throw being wound up: where it would land (view units), its charge, and whether it is in range as aimed. */
  aim: { x: number; y: number; fromX: number; fromY: number; charge: number } | null;
};

export interface Renderer extends Drawing<Scene> {
  /** A word about itself for the heartbeat. */
  info(): string;
  /** A font arrived late: whatever was baked without it is baked again. */
  stale(): void;
}

export const FLOAT_MS = 1100;

/** A name over a kid (in CSS pixels, whatever the camera): how it is written, and how far over the head. */
export const NAME: Hand = { font: "15px 'Patrick Hand', cursive", size: 15, color: INK, ink: 'rgba(247,251,255,.92)', inkWidth: 4 };
export const NAME_UP = 8;
/** The words that rise from the court. */
export const FLOAT: Hand = { font: "26px 'Chewy', cursive", size: 26, color: SUN, ink: INK, inkWidth: 5 };
export const floatX = (sx: number, cw: number): number => Math.min(cw - 40, Math.max(40, sx));
export const floatY = (sy: number, ch: number, t: number): number => Math.min(ch - 30, Math.max(70, sy)) - t * 40;
export const floatAlpha = (t: number): number => 1 - t * t;

/** The tag over your own kid: how far over its head, and room for it about that point (CSS pixels). */
export const YOU_UP = 24;
export const YOU_BOX = { x0: -34, y0: -16, x1: 34, y1: 16 };

/** The small tag over your own kid. */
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
