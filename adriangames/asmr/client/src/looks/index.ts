/** Every look's own code. What each is called, and how it plays, is in `shared/src/looks/catalogue.ts`. */
import type { LookId } from '../../../shared/src/looks/catalogue';
import { Surface } from '../render';
import type { ArtName } from './art';
import { deepKit } from './deep';
import { macroKit } from './macro';
import { pocketKit } from './pocket';
import { stitchedKit } from './stitched';

export type LookKit = {
  make: (canvas: HTMLCanvasElement) => Surface;
  /** The picture for a button; none in the Original. */
  art?: (name: ArtName) => Element;
  /** Paints the page behind everything, in CSS pixels; most looks leave that to their stylesheet. */
  backdrop?: (g: CanvasRenderingContext2D, w: number, h: number) => void;
};

export const KITS: Record<LookId, LookKit> = {
  classic: { make: (canvas) => new Surface(canvas) },
  macro: macroKit,
  stitched: stitchedKit,
  deep: deepKit,
  pocket: pocketKit,
};
