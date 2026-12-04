/**
 * The clock our own bike is ridden by, and how far ahead of the snapshots it runs.
 *
 * A snapshot shows the server as it was one trip ago, and a turn takes one more trip to get back,
 * plus up to a tick of waiting there. So the bike on screen has to be a whole round trip and a
 * little more ahead of the snapshot for the cell we book to still lie ahead of the server's bike
 * when the turn lands. Next to the server that is the 45 ms it always was; across an ocean it is
 * a quarter of a second.
 */

/** A tick of waiting at the server, and a little for luck. */
const MARGIN_MS = 30;
const MIN_MS = 45;
/** Past this the line is too poor to ride ahead of: late turns are taken back to their cell instead. */
const MAX_MS = 450;

/** How far ahead of the last snapshot our own bike rides, in seconds. */
export function leadFor(rttMs: number, jitterMs: number): number {
  const ms = rttMs + 2 * jitterMs + MARGIN_MS;
  return Math.min(MAX_MS, Math.max(MIN_MS, ms)) / 1000;
}

/** A clock may run this much faster or slower than real time to close on where it should be. */
const CLOCK_SLEW = 0.1;
/** Further off than this, it is not drift: start again from the right time. */
const CLOCK_SNAP_MS = 250;

/**
 * A sim-time clock that follows a target (the newest snapshot's time, plus the lead) without ever
 * jumping or running backwards: everything on the floor is drawn where it is at this clock's
 * time, so a step in the clock would be a step in every bike. It runs with real time and leans a
 * tenth faster or slower toward the target.
 */
export class RideClock {
  private t = 0;
  private at = 0;
  private running = false;

  /** The time now, given the local clock and where the target says we should be. */
  read(localNow: number, target: number): number {
    const dt = Math.max(0, localNow - this.at);
    const off = target - (this.t + dt);
    if (!this.running || Math.abs(off) > CLOCK_SNAP_MS) this.t = target;
    else this.t += dt + Math.max(-dt * CLOCK_SLEW, Math.min(dt * CLOCK_SLEW, off));
    this.at = localNow;
    this.running = true;
    return this.t;
  }

  reset(): void {
    this.running = false;
  }
}

/** How long our bike may disagree with the server about a turn before it gives in, in ms. */
export function patienceFor(rttMs: number, jitterMs: number): number {
  return Math.max(350, rttMs + 2 * jitterMs + 250);
}
