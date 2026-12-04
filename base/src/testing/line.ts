/**
 * A pretend line for tests that play a real game against a real client: every message, both ways,
 * goes through JSON and arrives late by the lag and a seeded bit more, never out of order, as on
 * the socket (TCP). A stall holds everything due in a stretch of time and lets it go together.
 *
 * It is driven by the test, a frame at a time, not by timers: call `tick()` once per frame, send
 * with `up()` and `down()`, and take what has arrived with `arrivedUp()` and `arrivedDown()`.
 */
import { TICK_MS } from '../shared/loop.js';
import { seeded } from './seeded.js';

type Sent<M> = { at: number; msg: M };

export class PretendLine<Up, Down> {
  /** The line's clock, in ms: both ends live by it. */
  now = 0;
  /** The round trip a client on this line would measure. */
  readonly rttMs: number;

  private readonly lagMs: number;
  private readonly jitterMs: number;
  private readonly rand: () => number;
  private readonly stalls: [number, number][] = [];
  private readonly ups: Sent<Up>[] = [];
  private readonly downs: Sent<Down>[] = [];
  private lastUp = 0;
  private lastDown = 0;

  /** `lagMs` is one way; each sending takes up to `jitterMs` more. */
  constructor(o: { lagMs: number; jitterMs?: number; seed?: number }) {
    this.lagMs = o.lagMs;
    this.jitterMs = o.jitterMs ?? 0;
    this.rand = seeded(o.seed ?? 1);
    this.rttMs = 2 * this.lagMs + this.jitterMs;
  }

  /** Whatever would arrive from `fromMs` up to `toMs` (by the line's clock) arrives at `toMs`. */
  stall(fromMs: number, toMs: number): void {
    this.stalls.push([fromMs, toMs]);
  }

  /** When something sent now arrives: late, a little unevenly, held by a stall, and in order. */
  private arrives(last: number): number {
    let at = this.now + this.lagMs + this.rand() * this.jitterMs;
    for (const [from, to] of this.stalls) if (at >= from && at < to) at = to;
    return Math.max(last, at);
  }

  /** The client sends these, together. */
  up(...msgs: Up[]): void {
    const at = (this.lastUp = this.arrives(this.lastUp));
    for (const msg of msgs) this.ups.push({ at, msg: JSON.parse(JSON.stringify(msg)) as Up });
  }

  /** The server sends these, together. */
  down(...msgs: Down[]): void {
    const at = (this.lastDown = this.arrives(this.lastDown));
    for (const msg of msgs) this.downs.push({ at, msg: JSON.parse(JSON.stringify(msg)) as Down });
  }

  /** What has reached the server by now, oldest first. */
  arrivedUp(): Up[] {
    return take(this.ups, this.now);
  }

  /** What has reached the client by now, oldest first. */
  arrivedDown(): Down[] {
    return take(this.downs, this.now);
  }

  /** A frame goes by. */
  tick(ms = TICK_MS): void {
    this.now += ms;
  }
}

function take<M>(queue: Sent<M>[], now: number): M[] {
  const out: M[] = [];
  while (queue.length && queue[0].at <= now) out.push(queue.shift()!.msg);
  return out;
}
