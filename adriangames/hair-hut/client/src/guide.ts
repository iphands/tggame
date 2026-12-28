import { GUIDE_RADIUS, type GuideId } from '../../shared/src/radii';
import type { ToolId } from './tools';

/** Client tool names mapped to the shared local-guide names. */
export const GUIDE_FOR: Readonly<Record<ToolId, GuideId | null>> = {
  scissors: 'scissors',
  clippers: 'clippers',
  brush: 'brush',
  tongs: 'tongs',
  dye: 'dye',
  tonic: 'tonic',
  shampoo: 'shampoo',
  shower: null,
  towel: 'towel',
  dryer: null,
};

export function guideRadius(id: ToolId): number | null {
  const guide = GUIDE_FOR[id];
  return guide === null ? null : GUIDE_RADIUS[guide];
}

/** A small tool still gets a legible mark; this never changes the hair mechanics. */
export const GUIDE_MIN_DIAMETER = 28;
export const GUIDE_CREAM_WIDTH = 5;
export const GUIDE_LILAC_WIDTH = 3;

export interface GuideGeometry {
  /** Visible outer diameter in CSS pixels. */
  diameter: number;
  /** SVG circle radius; the cream stroke reaches the visible outer edge. */
  centreline: number;
  creamWidth: number;
  lilacWidth: number;
}

export function guideGeometry(radius: number, sceneScale: number): GuideGeometry {
  const diameter = Math.max(GUIDE_MIN_DIAMETER, 2 * radius * sceneScale);
  const creamWidth = Math.min(GUIDE_CREAM_WIDTH, diameter / 4);
  const lilacWidth = Math.min(GUIDE_LILAC_WIDTH, creamWidth);
  return {
    diameter,
    centreline: Math.max(0, diameter / 2 - creamWidth / 2),
    creamWidth,
    lilacWidth,
  };
}

export interface GuideVisibility {
  included: boolean;
  sheetOpen: boolean;
  overTable: boolean;
  pointerInside: boolean;
  held: boolean;
  mouse: boolean;
}

/** Hover works for a mouse; a held mouse, touch or pen works inside the scene. */
export function guideVisible(state: GuideVisibility): boolean {
  return state.included && !state.sheetOpen && !state.overTable && state.pointerInside && (state.held || state.mouse);
}
