/** The fixed-rate loop of a real-time game server. */
import { TICK_MS } from '../shared/loop.js';

/**
 * Runs `step` with the real time that passed, then `afterStep` (the game's own sending), about
 * twice a tick, for as long as the process lives. Both are bound once, here.
 */
export function fixedLoop(step: (dtMs: number) => void, afterStep: () => void): void {
  let last = performance.now();
  const loop = (): void => {
    const now = performance.now();
    step(now - last);
    last = now;
    afterStep();
    const behind = performance.now() - now;
    setTimeout(loop, Math.max(1, TICK_MS / 2 - behind));
  };
  loop();
}
