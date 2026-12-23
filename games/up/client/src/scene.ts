/** What a frame is, for the renderer. */
import type { Hand } from '@tggame/base/client/label';
import type { Drawing } from '@tggame/base/client/gl/guard';
import { INK, PAPER, type Pose } from './art';

export type SceneCat = { /** Its middle, and its feet. */ x: number; y: number; left: boolean; pose: Pose; frame: number; color: string; name: string; self: boolean; away: boolean };
/** `size`: how long ago it was made, 0 to 1. */
export type Puff = { x: number; y: number; at: number; wide: boolean };
export type Scene = {
  now: number;
  view: { cw: number; ch: number; scale: number; x: number; y: number };
  dpr: number;
  /** The tick the ledges are drawn at. */
  tick: number;
  cats: SceneCat[];
  puffs: Puff[];
};
export interface Renderer extends Drawing<Scene> {
  info(): string;
  stale(): void;
}
export const PUFF_MS = 320;
export const NAME: Hand = { font: "15px 'Patrick Hand', cursive", size: 15, color: INK, ink: 'rgba(255,246,232,.92)', inkWidth: 4 };
export const SIGN: Hand = { font: "22px 'Chewy', cursive", size: 22, color: PAPER, ink: INK, inkWidth: 5 };
