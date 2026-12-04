/**
 * The platformers' part of stamped commands. The stamping and the lead are every game's, in
 * `client/stamps.ts`.
 */
export { ERR_DECAY, MAX_AHEAD_TICKS, StampLead, clamp, type Cmd } from '../client/stamps.js';

/**
 * A correction this large is cut, not slid. It is generous: a hard hit learned of a round trip
 * late puts us hundreds of pixels off, and sliding there reads as being launched, which we were.
 * (A respawn never gets here: while not alive nothing is predicted, and the error starts at zero.)
 */
export const SNAP_PX = 600;

/** The effects a body causes by moving: ours are played from the prediction, not the server. */
export function isMoveFx(fx: { k: string }): boolean {
  return fx.k === 'jump' || fx.k === 'airjump' || fx.k === 'land' || fx.k === 'bounce';
}
