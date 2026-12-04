/**
 * The client's side of stamped commands: every command names the server tick it is for, a little
 * further ahead than the round trip, and how far ahead is steered by what the server says of the
 * ones it got (`slack`). A game's predictor extends this with its own replay.
 *
 * Any game with a body the player steers uses this (arena, runner, hilderbeast), with the server's
 * half in `server/stamped.ts`.
 *
 * Pure: no DOM, no clocks of its own.
 */
import { TICK_MS } from '../shared/loop.js';
import type { Stamp } from '../shared/stamp.js';

/** A stamped command not yet known to be done: held buttons, or (null) a drop. */
export type Cmd<I> = Stamp & { input: I | null };

/** Never carry the body forward by more than this: beyond it the line is too poor to guess across. */
export const MAX_AHEAD_TICKS = 45;
/** How fast a drawn correction fades, per second (about 100 ms to mostly gone). */
export const ERR_DECAY = 14;
/** The server should find our commands waiting this many ticks before they are due. */
const WANT_SLACK = 1.5;
/** A command this many ticks late was held up by a stall, not by the line being slower. */
const SPIKE_TICKS = 5;
const MIN_LEAD_MS = TICK_MS;
const MAX_LEAD_MS = 500;

export abstract class StampLead<I extends object> {
  protected pending: Cmd<I>[] = [];
  private seq = 0;
  private lastTick = 0;
  /** How far ahead of the server (as seen from here) commands are stamped, in ms. */
  leadMs = 100;
  /** How much the round trip wanders, in ms (from the socket's clock); more wander, more to spare. */
  jitterMs = 0;
  /** Commands the server got too late to do on their tick, for the net graph. */
  late = 0;
  private spikes = 0;
  /**
   * How much of the lead is given back, in ms, with each report of commands that came comfortably
   * early. A game whose players send only now and then gives back more at a time, or every stall
   * would leave it a little further ahead for good.
   */
  protected easeMs = 1;
  /** The tick the scratch body is at; -1 when not predicting. */
  protected simTick = -1;

  /** Start from a lead that fits the line (round trip, its wander, and a couple of ticks). */
  seedLead(rttMs: number, jitterMs: number): void {
    this.jitterMs = jitterMs;
    this.leadMs = clamp(rttMs + 2 * jitterMs + 2 * TICK_MS, MIN_LEAD_MS, MAX_LEAD_MS);
  }

  /**
   * Start over (a new connection, a server that began again): nothing is waiting, nothing has been
   * run, and the next stamp is free to name an early tick. The count of commands goes on, so the
   * server never sees one twice.
   */
  protected forget(): void {
    this.pending = [];
    this.simTick = -1;
    this.lastTick = 0;
    this.spikes = 0;
  }

  /** Are we predicting right now (as of the last `advance`)? */
  get active(): boolean {
    return this.simTick >= 0;
  }

  /**
   * Stamp a command made now. `simEdge` is the sim time of a snapshot that would be arriving this
   * instant (`SnapshotBuffer.simTime`). Returns the stamp to send with it.
   */
  command(input: I | null, simEdge: number): Stamp {
    const stamp = this.stamp(simEdge);
    this.pending.push({ ...stamp, input: input ? { ...input } : null });
    return stamp;
  }

  /**
   * A stamp for something that does not move us by itself (pulling the trigger): the server does
   * it on the tick we are drawn at, but there is nothing to replay here.
   */
  stamp(simEdge: number): Stamp {
    // the next tick the prediction has yet to run: that is where this button lands, here and there
    const tick = Math.max(this.lastTick, this.simTick + 1, Math.floor((simEdge + this.leadMs) / TICK_MS) + 1);
    this.lastTick = tick;
    return { seq: ++this.seq, tick };
  }

  /**
   * What a snapshot says of our commands: all up to `ack` are done, and the ones since had
   * `slack` ticks to spare (null: none arrived). `snapTick` is the snapshot's tick.
   */
  protected acked(ack: number, snapTick: number, slack: number | null): void {
    this.pending = this.pending.filter((c) => c.seq > ack && c.tick > snapTick - 120);
    if (slack !== null) this.steer(slack);
  }

  /**
   * Lead by more or less, on how many ticks our commands had to spare when they arrived. The
   * aim is a tick and a half plus twice the line's wander: late commands are what get corrected.
   */
  private steer(slack: number): void {
    const want = WANT_SLACK + Math.min(6, (2 * this.jitterMs) / TICK_MS);
    if (slack < 0) this.late++;
    if (slack < -SPIKE_TICKS && ++this.spikes < 3) return; // one stall is not a slower line
    if (slack >= -SPIKE_TICKS) this.spikes = 0;
    // late or nearly so: lead by more at once. Comfortably early: come back in slowly.
    if (slack < 1) this.leadMs += Math.min(100, (want - slack) * TICK_MS);
    else if (slack < want - 1) this.leadMs += 2;
    else if (slack > want + 1.5) this.leadMs -= this.easeMs;
    this.leadMs = clamp(this.leadMs, MIN_LEAD_MS, MAX_LEAD_MS);
  }
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}
