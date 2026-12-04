/**
 * The floor as this page knows it: one `Predictor` (`predict.ts`), fed by `arena` and `snap`
 * messages and read by the play screen every frame. Kept apart from the party store because it
 * changes 30 times a second and nothing re-renders on it.
 */
import type { ArenaMessage, SnapMessage } from '../../shared/src/protocol';
import { Predictor } from './predict';

export type { Drawn, FloorEvent, Frame, Line } from './predict';

export const live = new Predictor();

export function onArena(msg: ArenaMessage): void {
  live.onArena(msg);
}

export function onSnap(msg: SnapMessage): void {
  live.onSnap(msg, performance.now());
}

/** Forget the floor (back in the lobby, or disconnected for good). */
export function clearLive(): void {
  live.reset();
}
