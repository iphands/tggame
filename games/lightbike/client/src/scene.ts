/**
 * What a frame of the floor is, as plain facts, and what draws one. `scene()` in `screens/play.ts`
 * does everything that changes with a frame (sparks flying and dying, the shake of a crash); the
 * `Renderer` (`gl/renderer.ts`, on the GPU) only draws what it is handed. Its numbers live here and
 * in `art.ts`, never a shape, a colour or a motion in the renderer alone.
 */
import type { Drawing } from '@tggame/base/client/gl/guard';
import type { Motes } from '@tggame/base/client/gl/motes';
import type { Hand } from '@tggame/base/client/label';
import type { Rect } from '../../shared/src/arenas';

/**
 * The camera, in cells as they lie on the screen. On a tall screen the (wide) floor is shown
 * turned a quarter turn clockwise (`turned`), so a phone held upright sees as much of it as it can.
 */
export type View = { x: number; y: number; k: number; cw: number; ch: number; follow: boolean; ready: boolean; turned: boolean };

/** A line of light: the corners known for sure, the ones made since, and where it ends; whose colour, how strong. */
export type SceneLine = { pts: readonly number[]; more: readonly number[]; hx: number; hy: number; color: string; alpha: number };
export type SceneBike = {
  x: number;
  y: number;
  dir: number;
  color: string;
  boost: boolean;
  brake: boolean;
  bust: boolean;
  slip: boolean;
  /** Ringed, as our own bike is while the count runs. */
  mine: boolean;
  /** The word over it ('' for none), and how it is written. */
  label: string;
  labelColor: string;
  labelAlpha: number;
  line: SceneLine;
  /** For another rider: the corners beyond the bike and the far end of where it is headed, or null. */
  ahead: readonly number[] | null;
  tipX: number;
  tipY: number;
};
export type Spark = { x: number; y: number; vx: number; vy: number; at: number; life: number; color: string };
/** A line on the little map: its points in cells (corners at their middles), whether a bike is at the end of it, and how it is drawn. */
export type MapLine = { pts: number[]; head: boolean; color: string; headColor: string; dead: boolean };

export type Scene = {
  now: number;
  view: View;
  /** Canvas pixels to the CSS pixel. */
  dpr: number;
  /** False until a floor has arrived: there is only the dark. */
  started: boolean;
  w: number;
  h: number;
  blocks: readonly Rect[];
  /** How many cells of rim have closed in. */
  ring: number;
  /** Where the corner of the floor (as it lies on the screen) is, in CSS pixels: the camera, and the shake of a crash. */
  ox: number;
  oy: number;
  /** The lines of whoever is out, fading. */
  dead: SceneLine[];
  bikes: SceneBike[];
  /** What is left of our skid (0 to 1), round our bike, while it stands at something. */
  skid: { x: number; y: number; left: number } | null;
  sparks: Spark[];
  /** Light flung off a boost or a crash, in cells. */
  motes: Motes;
  /** Decoration is wanted here: the lines throw a haze on the floor. */
  lively: boolean;
  /** The white of our own crash over everything: how strong, 0 for none. */
  flash: number;
  /** The little map of the whole floor, when the screen only shows part of it; else null. */
  map: MapLine[] | null;
};

export interface Renderer extends Drawing<Scene> {
  /** A word about itself for the heartbeat. */
  info(): string;
}

/** Where a spot on the floor lies on the screen, in cells. */
export const floorX = (sc: { view: View; h: number }, wx: number, wy: number): number => (sc.view.turned ? sc.h - wy : wx);
export const floorY = (sc: { view: View }, wx: number, wy: number): number => (sc.view.turned ? wx : wy);

/** The ring of our skid: how big and how wide (cells), its track, and the colour of what is left. */
export const skidR = (k: number): number => Math.max(1.5, 16 / k);
export const skidW = (k: number): number => Math.max(0.3, 3 / k);
export const SKID_TRACK = 'rgba(255, 255, 255, 0.2)';
export const skidColor = (left: number): string => (left > 0.35 ? '#fff' : '#ff3d6e');

/** A spark's side, in cells, `age` (0 to 1) through its time. */
export const sparkSize = (k: number, age: number): number => Math.max(0.3, 3 / k) * (1 - age);

/** The word over a bike (in CSS pixels, whatever the camera), and how far over. */
export const LABEL: Omit<Hand, 'color'> = { font: '600 12px "Trebuchet MS", "Segoe UI", system-ui, sans-serif', size: 12 };
export const labelUp = (k: number): number => Math.max(k, 12) * 1.5;

/** The little map: CSS pixels to the cell, for a floor `fw` by `fh` cells as it lies on a screen `cw` wide. */
export const mapScale = (fw: number, fh: number, cw: number): number => Math.min(Math.min(150, cw * 0.34) / fw, 150 / fh);
