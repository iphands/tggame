/** What a frame is, for the renderer. */
import type { Hand } from '@tggame/base/client/label';
import type { Drawing } from '@tggame/base/client/gl/guard';
import type { Deck } from '../../shared/src/tower';
import { INK, PAPER } from './art/pen';
import type { Pose } from './art/cats';
import type { ThingArt } from './art/things';

export type SceneCat = {
  id: string;
  /** Its middle, and its feet. */
  x: number;
  y: number;
  left: boolean;
  pose: Pose;
  frame: number;
  look: number;
  color: string;
  name: string;
  self: boolean;
  away: boolean;
  /** `types.ts`'s `C_…`. */
  flags: number;
  item: number;
  /** Turned by this about its middle, and squashed (above 0) or stretched. */
  rot: number;
  squash: number;
};
export type Bit = { x: number; y: number; vx: number; vy: number; g: number; at: number; life: number; size: number; color: string; kind: 'dot' | 'chip' | 'puff' | 'heart' | 'star'; spin: number };
export type Say = { text: string; x: number; y: number; at: number; until: number };
export type Glass = { x: number; y: number; turn: number };
export type Scene = {
  now: number;
  view: { cw: number; ch: number; scale: number; x: number; y: number };
  dpr: number;
  deck: Deck;
  /** The tick everything on the tower is drawn at. */
  tick: number;
  cats: SceneCat[];
  /** Parcels that are gone just now, and the box that is ours (a ledge, or -1). */
  gone: Set<number>;
  box: number;
  bits: Bit[];
  says: Say[];
  /** The glass, once it is on its way (null: it stands at the top). */
  glass: Glass | null;
};
export interface Renderer extends Drawing<Scene> {
  info(): string;
  stale(): void;
}
/** What is in a parcel, as pictured. */
export const ITEM_ART: readonly (ThingArt | null)[] = [null, 'catnip', 'tuna', 'toast', 'loaf', 'yarn'];
export const NAME: Hand = { font: "15px 'Patrick Hand', cursive", size: 15, color: INK, ink: 'rgba(255,246,232,.94)', inkWidth: 4 };
export const MARK: Hand = { font: "20px 'Chewy', cursive", size: 20, color: PAPER, ink: INK, inkWidth: 5 };
