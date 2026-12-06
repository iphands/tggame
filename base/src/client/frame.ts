/**
 * A game's frame loop, guarded. A frame that throws would otherwise leave the screen frozen on its
 * last good frame with the error nowhere to be seen (a TV has no console, and an old engine may not
 * even fire an error event for it). The guard reports each distinct failure once — through the
 * page's own error reporter, when it is there, so the words land in its log and, in debug mode, in
 * the server's — and lets the loop carry on: one bad frame is a bad frame, not a dead page.
 */
import { describeThrow, reportThrow } from './errors.js';

export function frameGuard(frame: (now: number) => void): (now: number) => void {
  const seen = new Set<string>();
  return (now: number): void => {
    try {
      frame(now);
    } catch (e) {
      const { msg, where } = describeThrow(e);
      const key = msg + where;
      if (seen.has(key)) return;
      seen.add(key);
      reportThrow(e, 'frame');
    }
  };
}