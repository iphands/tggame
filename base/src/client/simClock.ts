/**
 * A sim-time clock that follows a target without ever jumping: for a game that draws things where
 * they are at a moment of the server's sim clock (the newest snapshot's time, perhaps plus a
 * lead), rather than between two snapshots.
 *
 * Such a game's every position is a function of this clock, so a step in the clock would be a
 * step in everything drawn. The target does step: with every snapshot that came a little early or
 * late, and whenever the lead is changed. This clock runs with real time and leans a tenth faster
 * or slower toward the target, so it never runs backwards; only when it is far off (a hidden tab,
 * a new server) does it start again from the target.
 */
export class SlewClock {
  private t = 0;
  private at = 0;
  private running = false;
  private readonly slew: number;
  private readonly snapMs: number;

  /** `slew`: how much faster or slower than real time it may run. `snapMs`: further off than this, it starts again. */
  constructor(o: { slew?: number; snapMs?: number } = {}) {
    this.slew = o.slew ?? 0.1;
    this.snapMs = o.snapMs ?? 250;
  }

  /** The time now, given the local clock and where the target says we should be. */
  read(localNow: number, target: number): number {
    const dt = Math.max(0, localNow - this.at);
    const off = target - (this.t + dt);
    if (!this.running || Math.abs(off) > this.snapMs) this.t = target;
    else this.t += dt + Math.max(-dt * this.slew, Math.min(dt * this.slew, off));
    this.at = localNow;
    this.running = true;
    return this.t;
  }

  /** Start again from the target at the next reading. */
  reset(): void {
    this.running = false;
  }
}
