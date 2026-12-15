/**
 * Our own body, carried forward from the newest snapshot through the commands sent since.
 *
 * A snapshot shows the server one trip ago, and a stick pushed now is followed there one trip from
 * now: drawn from snapshots alone, our own body would answer a whole round trip late. Instead
 * every command (the stick, a dive, a catch, winding up, a throw) is stamped with the server tick
 * it is for, a little further ahead than the round trip, and done on that tick both here and
 * there, by the same code (`shared/src/sim.ts`). When a snapshot comes in, the body starts again
 * from the server's word (`SelfSnap`) and the commands the server has not got to yet are replayed
 * on top. Nothing is ever pulled toward anything.
 *
 * What cannot be known here (a hit, a catch that sent us to jail or brought us back) arrives as a
 * correction: the body takes the server's word at once and only the drawing eases across
 * (`errX`, `errY`), or cuts when it is far (a trip to jail is always a cut).
 *
 * The moment drawn is a server tick, ahead of the snapshots: the balls coming at us are drawn at
 * that same tick, so the shadow we get out from under is the one the server judges us by.
 *
 * Pure: no DOM, and every clock is passed in. Tested against a real `Game` a trip away.
 */
import { SlewClock } from '@tggame/base/client/simClock';
import { ERR_DECAY, StampLead, clamp } from '@tggame/base/client/stamps';
import type { Stamp } from '@tggame/base/shared/stamp';
import { BODY_R, TICK_MS, halfAt } from '../../shared/src/constants';
import { F_BALL, F_JAIL, F_TEAM1, F_WIND, DID_THROW, applyCmd, moverFlags, newMover, peakOf, stepMover, type Cmd, type Flight } from '../../shared/src/sim';
import type { SnapMessage } from '../../shared/src/protocol';
import type { SelfSnap } from '../../shared/src/types';

/** A correction this large is cut, not slid (a trip to jail, a new round): four bodies. */
export const SNAP_UNITS = 8 * BODY_R;
/** A correction of more than a body's width: one the eye catches even eased. */
const BIG_UNITS = 2 * BODY_R;
/** Less than this is the two ends' arithmetic differing in the last place, not a correction. */
const CORRECT_EPS = 0.5;
/**
 * Never carry the body forward by more than this many ticks (0.9 s): beyond it the line has
 * stalled, and the body stands. Room for a trip down, a 300 ms stall and the lead on top.
 */
const MAX_AHEAD = 54;

export type Drawn = {
  /** Where the body is, and what is left of the last correction, to add to the drawing only. */
  x: number;
  y: number;
  errX: number;
  errY: number;
  fx: number;
  fy: number;
  /** Its `F_…` bits as of the moment drawn. */
  flags: number;
  team: 0 | 1;
  jailed: boolean;
  ball: boolean;
  /** Ms wound up, packing, and of the waits for the next dive and catch. */
  windMs: number;
  scoopMs: number;
  diveWaitMs: number;
  catchWaitMs: number;
  /** The server tick drawn (with its fraction): the balls coming at us are drawn at this moment too. */
  tick: number;
  /** Ms of the round's play at the moment drawn: the squeeze goes by it. */
  playMs: number;
  /** The round is on at that moment (not the count before it). */
  live: boolean;
};

/** What our own body did, the moment it is first predicted: its `DID_…` bits, and a throw's flight under its command's `seq`. */
export type Did = { did: number; flight: Flight | null; seq: number };

export class Predictor extends StampLead<Cmd> {
  /** How often the body had to be put right, and by how much (in world units): for the net graph and the lag run. */
  readonly net = { corrections: 0, big: 0, last: 0, worst: 0, cuts: 0 };

  /** A stick held still is a message now and then: give back more lead at a time. */
  protected override easeMs = 6;

  private base: SnapMessage | null = null;
  private rebase = false;
  /** The body as of `simTick`. */
  private readonly b = newMover(0, 0, 0);
  private baseTick = 0;
  /** Ticks of the count still to go, and of the round's play so far, as of `simTick`. */
  private count = 0;
  private rt = 0;
  private nextCmd = 0;
  private prevX = 0;
  private prevY = 0;
  /** The newest tick whose effects have been played: a replay plays nothing twice. */
  private fxTick = 0;
  private errX = 0;
  private errY = 0;
  private lastNow = 0;
  /** The picture follows the lead through this, so a lead that steps is not a body that jumps. */
  private readonly clock = new SlewClock();

  constructor(private readonly onDid: (d: Did) => void = () => {}) {
    super();
  }

  /** Forget everything (a new connection, a new round, a tab that was away). */
  reset(): void {
    this.forget();
    this.base = null;
    this.errX = this.errY = 0;
    this.fxTick = 0;
    this.clock.reset();
  }

  /** The newest snapshot is the new ground truth. After a stall only the last one need be given. */
  onSnapshot(snap: SnapMessage): void {
    this.base = snap;
    this.rebase = true;
    if (snap.me) this.acked(snap.me.ack, snap.me.k, snap.me.slack);
  }

  /** A command made now: stamp it for the tick the lead reaches. `edgeMs` is the sim time of a snapshot arriving this instant. */
  press(cmd: Cmd, edgeMs: number): Stamp {
    return this.command(cmd, edgeMs);
  }

  /**
   * Carry the body forward to now. `now` is any steady local clock in ms. Returns null when there
   * is nothing of ours to carry (only watching, between rounds).
   */
  advance(edgeMs: number, now: number): Drawn | null {
    const dt = Math.min(250, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    const fade = Math.exp((-ERR_DECAY * dt) / 1000);
    this.errX *= fade;
    this.errY *= fade;

    const base = this.base;
    const me = base?.me;
    if (!base || !me) {
      this.simTick = -1;
      this.errX = this.errY = 0;
      return null;
    }

    const target = this.clock.read(now, edgeMs + this.leadMs) / TICK_MS;
    let goal = clamp(Math.floor(target), me.k, me.k + MAX_AHEAD);

    if (this.rebase) {
      this.rebase = false;
      const was = this.simTick >= 0 ? { tick: this.simTick, x: this.b.x, y: this.b.y, jailed: this.b.jailed } : null;
      this.load(base, me);
      if (was && was.tick >= this.baseTick) {
        // where the new truth puts us at the tick we had already drawn
        this.runTo(Math.min(was.tick, this.baseTick + MAX_AHEAD));
        const dx = was.x - this.b.x;
        const dy = was.y - this.b.y;
        const d = Math.hypot(dx, dy);
        if (d > CORRECT_EPS && was.jailed === this.b.jailed) {
          this.net.corrections++;
          this.net.last = d;
          this.net.worst = Math.max(this.net.worst, d);
          if (d > BIG_UNITS) this.net.big++;
        }
        if (d > SNAP_UNITS || was.jailed !== this.b.jailed) {
          if (was.jailed === this.b.jailed) this.net.cuts++;
          this.errX = this.errY = 0;
        } else if (d > 0.01) {
          this.errX += dx;
          this.errY += dy;
        }
      } else this.errX = this.errY = 0;
    }
    goal = Math.max(goal, this.simTick); // a tick once run is never taken back
    this.runTo(goal);
    const frac = clamp(target - goal, 0, 1);

    const b = this.b;
    const far = Math.abs(b.x - this.prevX) > SNAP_UNITS || Math.abs(b.y - this.prevY) > SNAP_UNITS;
    const f = far ? 1 : frac;
    const live = this.count <= 0;
    return {
      x: this.prevX + (b.x - this.prevX) * f,
      y: this.prevY + (b.y - this.prevY) * f,
      errX: this.errX,
      errY: this.errY,
      fx: b.fx,
      fy: b.fy,
      flags: moverFlags(b),
      team: b.team,
      jailed: b.jailed,
      ball: b.ball,
      windMs: b.winding ? b.windMs : -1,
      scoopMs: b.scoopMs,
      diveWaitMs: b.diveWaitMs,
      catchWaitMs: b.catchWaitMs,
      tick: goal - 1 + frac,
      playMs: Math.max(0, this.rt - (live ? 1 - frac : 0)) * TICK_MS,
      live,
    };
  }

  // ---------------------------------------------------------------- the replay

  private load(base: SnapMessage, me: SelfSnap): void {
    const b = this.b;
    b.team = me.f & F_TEAM1 ? 1 : 0;
    b.jailed = (me.f & F_JAIL) !== 0;
    b.x = this.prevX = me.x;
    b.y = this.prevY = me.y;
    b.vx = me.vx;
    b.vy = me.vy;
    b.ix = me.ix;
    b.iy = me.iy;
    b.fx = me.fx;
    b.fy = me.fy;
    [b.scoopMs, b.windMs, b.diveMs, b.diveWaitMs, b.catchMs, b.catchWaitMs] = me.t;
    b.ball = (me.f & F_BALL) !== 0;
    b.winding = (me.f & F_WIND) !== 0;
    [b.dx, b.dy] = me.dd;
    this.baseTick = this.simTick = me.k;
    this.count = Math.round(base.cd / TICK_MS);
    this.rt = base.rt;
    if (me.k < this.fxTick - 600) this.fxTick = me.k; // the server started over
    this.nextCmd = 0;
  }

  private runTo(tick: number): void {
    const b = this.b;
    while (this.simTick < tick) {
      const k = this.simTick + 1;
      const live = this.count <= 0;
      // in the server's order: the commands due, then the body
      while (this.nextCmd < this.pending.length && this.pending[this.nextCmd].tick <= k) {
        const c = this.pending[this.nextCmd++];
        if (!c.input) continue;
        const { did, thr } = applyCmd(b, c.input, live);
        if (did && k > this.fxTick) {
          const flight = thr ? { x0: thr.x0, y0: thr.y0, x1: thr.x1, y1: thr.y1, t0: k, t1: k + thr.ticks, peak: peakOf(thr) } : null;
          this.onDid({ did, flight: did & DID_THROW ? flight : null, seq: c.seq });
        }
      }
      this.prevX = b.x;
      this.prevY = b.y;
      const did = stepMover(b, halfAt(this.rt * TICK_MS));
      if (live) this.rt++;
      else this.count--;
      if (k > this.fxTick) {
        this.fxTick = k;
        if (did) this.onDid({ did, flight: null, seq: 0 });
      }
      this.simTick = k;
    }
  }
}
