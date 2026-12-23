/**
 * What a frame of the house is, as plain facts, and what draws one. `scene()` in `screens/play.ts`
 * does everything that changes with a frame; the `Renderer` (`gl/renderer.ts`, on the GPU) only
 * draws what it is handed. Everything is in world units.
 */
import type { Drawing } from '@tggame/base/client/gl/guard';
import type { Hand } from '@tggame/base/client/label';
import type { ItemKind } from '../../shared/src/constants';
import type { House } from '../../shared/src/houses';
import { INK, PAPER, SUN } from './art';
import type { PetLook } from './lively';

export type ScenePet = {
  x: number;
  y: number;
  a: number;
  /** 0 on the floor, 1 on the furniture, between in a leap. */
  up: number;
  stride: number;
  walk: number;
  /** What it is doing (an `ACT_…`), and for how long. */
  act: number;
  actMs: number;
  /** In a bubble over its head: the thing it wants, or mice. */
  wants: ItemKind | 'mice' | null;
} & PetLook;
export type SceneMouse = { x: number; y: number; a: number; stride: number; walk: number; color: string; name: string; self: boolean; stun: boolean; away: boolean; /** Ms left in the cage (0: not in one), of how many. */ cage: number; /** As a pet's. */ stretch: number; blink: boolean; /** Putting its back into something heavy. */ strain: boolean };
export type SceneItem = { kind: ItemKind; x: number; y: number; /** In its place (then it lies under everything). */ placed: boolean; /** Lifted, or dragged. */ held: 'no' | 'lift' | 'drag'; /** Ours to take, if we press now. */ near: boolean; /** How many hold it, of how many it wants (0: do not say). */ on: number; need: number };
/** An outline that still wants something. `now`: an animal is waiting for it. */
export type SceneSlot = { x: number; y: number; kind: ItemKind; left: number; now: boolean; mine: boolean };
/** A ring that wants mice. */
export type ScenePad = { x: number; y: number; r: number; on: number; need: number; now: boolean; /** How far along, 0 to 1; -1 when it is not that kind. */ k: number; /** Good moment for a signal: null when it does not matter. */ good: boolean | null };
/** Something that is only there for a moment. `crumbs` and `splat` lie on the floor, under everybody. */
export type Puff = { x: number; y: number; at: number; kind: 'dust' | 'star' | 'noise' | 'crumbs' | 'splat'; /** How big, 1 by itself. */ size?: number };
export type Float = { x: number; y: number; at: number; text: string; color: string; big?: boolean };
/** Something worth knowing about that is off the screen: an arrow at the edge. */
export type Pointer = { x: number; y: number; color: string; text: string };

export type Scene = {
  now: number;
  /** The screen in CSS pixels, the world point at its middle, and CSS pixels to the world unit. */
  view: { cw: number; ch: number; x: number; y: number; scale: number; /** The most `scale` gets: what sprites are baked for. */ sharp: number };
  dpr: number;
  house: House;
  pets: [ScenePet, ScenePet];
  mice: SceneMouse[];
  items: SceneItem[];
  slots: SceneSlot[];
  pads: ScenePad[];
  /** Which doors are open, 0 to 1 each. */
  doors: number[];
  /** Which boards are bare. */
  bare: boolean[];
  prize: { x: number; y: number; up: number; state: number; wobble: boolean };
  cheese: boolean[];
  vac: { x: number; y: number; a: number } | null;
  /** The clock: is it striking, and how far to the next strike (0 to 1). */
  chime: { on: boolean; k: number } | null;
  fridgeOpen: boolean;
  /** The landing light: how far its door is open (0 a crack, 1 wide), and how bright it is (0 off). */
  landing: { open: number; k: number };
  /** The whole house is on the screen, for a room to watch. */
  wide: boolean;
  /** This screen is struggling: decoration is what to cut. */
  trim: boolean;
  /** Glints and drifting cold are wanted: not struggling, and nobody asked for less motion. */
  lively: boolean;
  /** From what we hold to where it goes, round the furniture. */
  trail: { x: number; y: number }[] | null;
  puffs: Puff[];
  floats: Float[];
  pointers: Pointer[];
};

export interface Renderer extends Drawing<Scene> {
  /** A word about itself for the heartbeat. */
  info(): string;
  /** A font arrived late: whatever was baked without it is baked again. */
  stale(): void;
}

export const FLOAT_MS = 1200;
export const PUFF_MS: Record<Puff['kind'], number> = { dust: 520, star: 520, noise: 520, crumbs: 5000, splat: 16000 };
/** No more than this many at once: the oldest go first. */
export const PUFFS_MAX = 70;

export const NAME: Hand = { font: "14px 'Patrick Hand', cursive", size: 14, color: INK, ink: 'rgba(255,246,232,.92)', inkWidth: 4 };
export const SIGN: Hand = { font: "18px 'Chewy', cursive", size: 18, color: PAPER, ink: INK, inkWidth: 5 };
export const FLOAT: Hand = { font: "24px 'Chewy', cursive", size: 24, color: SUN, ink: INK, inkWidth: 5 };
export const SHOUT: Hand = { font: "46px 'Chewy', cursive", size: 46, color: SUN, ink: INK, inkWidth: 8 };
