/**
 * What a frame of the yard is, as plain facts, and what draws one. `scene()` in `screens/play.ts`
 * does everything that changes with a frame; the `Renderer` (`gl/renderer.ts`, on the GPU) only
 * draws what it is handed. Everything is in world units, a flea's place already worked out.
 */
import type { Drawing } from '@tggame/base/client/gl/guard';
import type { Motes } from '@tggame/base/client/gl/motes';
import type { Hand } from '@tggame/base/client/label';
import type { Place } from '../../shared/src/sim';
import { INK, PAPER, SUN } from './art';

export type ScenePet = Place & {
  /** How far through its walk (radians), and whether it is walking (0 to 1). */
  stride: number;
  walk: number;
  self: boolean;
  /** Whoever steers it. */
  name: string;
  away: boolean;
  /** What it is doing (an `ACT_…`), and how far through it (0 to 1). */
  act: number;
  actK: number;
  /** How wet it still is (0 to 1). */
  wet: number;
  /** The patches of its fur, a digit each: 0 dry to 9 full. */
  fur: string;
};

export type SceneFlea = {
  x: number;
  y: number;
  /** How high in a jump, 0 to 1. */
  h: number;
  /** On an animal (1, 2) or in the grass (0): the grass ones are drawn under the animals. */
  on: number;
  color: string;
  name: string;
  self: boolean;
  sip: boolean;
  /** Holding on tight. */
  grip: boolean;
  knocked: boolean;
  away: boolean;
};

/** Something about to land on an animal, or that would: a circle on its fur. */
export type Tell = { x: number; y: number; r: number; /** 0 to 1 as it gets nearer; -1 for one only being aimed. */ k: number; how: 'run' | 'hold' };
export type Puff = { x: number; y: number; at: number; kind: 'lick' | 'nuzzle' | 'scratch' | 'dust' };
export type Float = { x: number; y: number; at: number; text: string; color: string };
/** Something worth knowing about that is off the screen: an arrow at the edge. */
export type Pointer = { x: number; y: number; color: string; text: string };

export type Scene = {
  now: number;
  /** The screen in CSS pixels, the world point at its middle, and CSS pixels to the world unit. */
  view: { cw: number; ch: number; x: number; y: number; scale: number; /** The most `scale` gets in this round: what sprites are baked for. */ sharp: number };
  dpr: number;
  pets: [ScenePet, ScenePet];
  /** Which animal is drawn on top: the one busy with the other. */
  top: 0 | 1;
  fleas: SceneFlea[];
  tells: Tell[];
  puffs: Puff[];
  floats: Float[];
  /** Tufts of fur, and grass kicked up. */
  motes: Motes;
  /** Decoration is wanted here: butterflies, and a bow in the water. */
  lively: boolean;
  pointers: Pointer[];
  hose: { x: number; y: number; tapReady: boolean; /** How full the tank is, 0 to 1. */ tank: number; /** Sputtering: 0 to 1 until the water comes; -1 when not. */ sputter: number; spray: boolean };
  /** Where our flea's jump would land. */
  aim: { x0: number; y0: number; x1: number; y1: number; good: boolean } | null;
};

export interface Renderer extends Drawing<Scene> {
  /** A word about itself for the heartbeat. */
  info(): string;
  /** A font arrived late: whatever was baked without it is baked again. */
  stale(): void;
}

export const FLOAT_MS = 1100;
export const PUFF_MS = 480;

export const NAME: Hand = { font: "14px 'Patrick Hand', cursive", size: 14, color: INK, ink: 'rgba(255,246,232,.92)', inkWidth: 4 };
export const PET_NAME: Hand = { font: "18px 'Chewy', cursive", size: 18, color: PAPER, ink: INK, inkWidth: 5 };
export const FLOAT: Hand = { font: "26px 'Chewy', cursive", size: 26, color: SUN, ink: INK, inkWidth: 5 };
