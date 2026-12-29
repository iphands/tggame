/**
 * Our own body, carried forward from the newest snapshot through the controls sent since.
 *
 * A snapshot shows the server one trip ago, and a stick pushed now is followed there one trip from
 * now: drawn from snapshots alone, our own body answers a whole round trip late. Instead every
 * change of the controls is stamped with the server tick it is for, a little further ahead than
 * the round trip, and done on that tick both here and there, by the same code
 * (`shared/src/body.ts`). When a snapshot comes in, the body starts again from the server's word
 * (`SelfSnap`: everything its tick reads) and the controls the server has not got to yet are
 * replayed on top. Nothing is ever pulled toward anything.
 *
 * What cannot be known here (a catch, a bump, a pill somebody else took first) arrives as a
 * correction: the body takes the server's word at once and only the drawing eases across
 * (`errX`, `errY`), or cuts when it is far.
 *
 * Pure: no DOM, and every clock is passed in. Tested against a real `Game` a trip away.
 */
import { SlewClock } from '@tggame/base/client/simClock';
import { ERR_DECAY, StampLead, clamp } from '@tggame/base/client/stamps';
import type { Stamp } from '@tggame/base/shared/stamp';
import { applyControls, atExit, endTick, isFree, moverFlags, stepFloor, stepMover, wantsPill, type Ground, type Mover } from '../../shared/src/body';
import { BODY_R, ENERGY_MAX, F_BEAST, F_GHOST, F_OUT, F_PORTAL, F_SLOW, PILL_ENERGY, TICK_MS, tasksNeeded } from '../../shared/src/constants';
import type { GameMap, Spot } from '../../shared/src/map';
import type { SnapMessage } from '../../shared/src/protocol';
import type { SelfSnap } from '../../shared/src/types';

/** The controls: stick and the two buttons. */
export type Ctl = { x: number; y: number; boost: boolean; act: boolean };

/** A correction this large is cut, not slid (a bump, a Beast door, a new round): about four and a half bodies. */
export const SNAP_UNITS = 120;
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
  /** The way it faces, in radians. */
  facing: number;
  /** Its `F_…` bits as of the moment drawn. */
  flags: number;
  energy: number;
  /** Ms until a Beast's next burst, and its next dash. */
  boostWaitMs: number;
  dashWaitMs: number;
  /** The round's own time at the moment drawn, in ms. */
  roundMs: number;
  /** The server tick drawn (with its fraction). */
  tick: number;
  /** The round is standing still at that moment (the count before it starts, a catch being shown): ms of it left. */
  stillMs: number;
  /** The body is free to steer. */
  free: boolean;
};

export class Predictor extends StampLead<Ctl> {
  /** How often the body had to be put right, and by how much (in world units): for the net graph and the lag run. */
  readonly net = { corrections: 0, big: 0, last: 0, worst: 0, cuts: 0 };

  /** A stick held still is one message a second. */
  protected override easeMs = 6;

  private base: SnapMessage | null = null;
  private rebase = false;
  private ground: Ground | null = null;
  private pills: readonly Spot[] = [];
  private exits: readonly Spot[] = [];
  /** The body as of `simTick`. */
  private readonly b: Mover = {
    role: 'cousin', x: 0, y: 0, fx: 0, fy: 1, ix: 0, iy: 0, boostHeld: false, actHeld: false, boostTap: false, actTap: false, energy: 0, boosting: false,
    boostMs: 0, boostWaitMs: 0, dashMs: 0, dashWaitMs: 0, convertMs: 0, portalMs: 0, heldMs: 0, windedMs: 0, slow: false, hurtMs: 0, flingMs: 0, creakMs: 0, flingX: 0, flingY: 0, out: false, ghost: false,
  };
  private baseTick = 0;
  /** As of `simTick`: ticks the round still stands, ticks of it played, the pills that are there, the exits open. */
  private still = 0;
  private rt = 0;
  private pillBits = 0;
  private open = 0;
  /** The `F_…` bits that are not the body's own doing (working, how scared), as last heard. */
  private told = 0;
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

  /** `onDid` is told what our own body did (`DID_…` bits), once, the moment it is predicted. */
  constructor(private readonly onDid: (did: number) => void = () => {}) {
    super();
  }

  /** The house this round is played in: the map, the speed setting, where the pills lie and the ways out (in the order they open). */
  setRound(map: GameMap, pace: number, exits: readonly Spot[]): void {
    this.ground = { map, pace };
    this.pills = map.pills;
    this.exits = exits;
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

  /** The controls changed: stamp them for the tick the lead reaches now. `edgeMs` is the sim time of a snapshot arriving this instant. */
  press(ctl: Ctl, edgeMs: number): Stamp {
    return this.command(ctl, edgeMs);
  }

  /**
   * Carry the body forward to now. `now` is any steady local clock in ms. Returns null when there
   * is nothing of ours to carry (only watching, out of the house, between two Beast doors).
   */
  advance(edgeMs: number, now: number): Drawn | null {
    const dt = Math.min(250, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    const fade = Math.exp((-ERR_DECAY * dt) / 1000);
    this.errX *= fade;
    this.errY *= fade;

    const base = this.base;
    const me = base?.me;
    if (!base || !me || !this.ground || me.f & (F_OUT | F_PORTAL)) {
      this.simTick = -1;
      this.errX = this.errY = 0;
      return null;
    }

    const target = this.clock.read(now, edgeMs + this.leadMs) / TICK_MS;
    let goal = clamp(Math.floor(target), me.k, me.k + MAX_AHEAD);

    if (this.rebase) {
      this.rebase = false;
      const was = this.simTick >= 0 ? { tick: this.simTick, x: this.b.x, y: this.b.y } : null;
      this.load(base, me);
      if (was && was.tick >= this.baseTick && me.still === 0) {
        // where the new truth puts us at the tick we had already drawn
        this.runTo(Math.min(was.tick, this.baseTick + MAX_AHEAD));
        const dx = was.x - this.b.x;
        const dy = was.y - this.b.y;
        const d = Math.hypot(dx, dy);
        if (d > CORRECT_EPS) {
          this.net.corrections++;
          this.net.last = d;
          this.net.worst = Math.max(this.net.worst, d);
          if (d > BIG_UNITS) this.net.big++;
        }
        if (d > SNAP_UNITS) {
          this.net.cuts++;
          this.errX = this.errY = 0;
        } else if (d > 0.01) {
          this.errX += dx;
          this.errY += dy;
        }
      } else {
        // the round stands still (what we had run on past the catch is under the cutscene), or we start afresh
        this.errX = this.errY = 0;
      }
    }
    goal = Math.max(goal, this.simTick); // a tick once run is never taken back
    this.runTo(goal);
    const frac = clamp(target - goal, 0, 1);

    const b = this.b;
    const far = Math.abs(b.x - this.prevX) > SNAP_UNITS || Math.abs(b.y - this.prevY) > SNAP_UNITS;
    const f = far ? 1 : frac;
    return {
      x: this.prevX + (b.x - this.prevX) * f,
      y: this.prevY + (b.y - this.prevY) * f,
      errX: this.errX,
      errY: this.errY,
      facing: Math.atan2(b.fy, b.fx),
      flags: moverFlags(b) | this.told,
      energy: b.energy,
      boostWaitMs: Math.max(0, b.boostWaitMs),
      dashWaitMs: Math.max(0, b.dashWaitMs),
      roundMs: Math.max(0, this.rt - (this.still > 0 ? 0 : 1 - frac)) * TICK_MS,
      tick: goal - 1 + frac,
      stillMs: this.still * TICK_MS,
      free: this.still === 0 && isFree(b),
    };
  }

  // ---------------------------------------------------------------- the replay

  private load(base: SnapMessage, me: SelfSnap): void {
    const b = this.b;
    b.role = me.f & F_BEAST ? 'beast' : 'cousin';
    b.ghost = (me.f & F_GHOST) !== 0;
    b.out = false;
    b.slow = (me.f & F_SLOW) !== 0;
    b.x = this.prevX = me.x;
    b.y = this.prevY = me.y;
    b.ix = me.ix;
    b.iy = me.iy;
    b.boostHeld = (me.held & 1) !== 0;
    b.actHeld = (me.held & 2) !== 0;
    b.boostTap = b.actTap = false;
    b.energy = me.e;
    b.boosting = me.on === 1;
    [b.boostMs, b.boostWaitMs, b.dashMs, b.dashWaitMs, b.hurtMs, b.heldMs, b.convertMs, b.creakMs, b.windedMs] = me.t;
    b.portalMs = 0;
    [b.flingMs, b.flingX, b.flingY] = me.fl ?? [0, 0, 0];
    // the way it faces travels with the bodies everyone is sent
    const facing = base.bodies.find((o) => o[3] === me.f && Math.abs(o[1] - me.x) < 0.1 && Math.abs(o[2] - me.y) < 0.1)?.[4];
    if (facing !== undefined) {
      b.fx = Math.cos(facing / 100);
      b.fy = Math.sin(facing / 100);
    }
    // what the server says of the body that its own tick does not decide (at work, how scared)
    this.told = me.f & ~ALL_OWN;
    this.baseTick = this.simTick = me.k;
    this.still = me.still;
    this.rt = base.rt;
    this.pillBits = base.pl;
    const done = base.tk.filter((p) => p >= 100).length;
    this.open = !base.tk.length ? 0 : done >= base.tk.length ? 2 : done >= tasksNeeded(base.tk.length) ? 1 : 0;
    if (me.k < this.fxTick - 600) this.fxTick = me.k; // the server started over
    this.nextCmd = 0;
  }

  private runTo(tick: number): void {
    const b = this.b;
    const g = this.ground!;
    while (this.simTick < tick) {
      const k = this.simTick + 1;
      // in the server's order: the controls due, then the body, the floor under it, pills, exits
      while (this.nextCmd < this.pending.length && this.pending[this.nextCmd].tick <= k) {
        const c = this.pending[this.nextCmd++].input;
        if (c) applyControls(b, c.x, c.y, c.boost, c.act);
      }
      this.prevX = b.x;
      this.prevY = b.y;
      if (this.still > 0) this.still--;
      else {
        const did = stepMover(b, g) | stepFloor(b, g, ++this.rt * TICK_MS);
        for (let i = 0; this.pillBits >> i; i++) {
          if (!((this.pillBits >> i) & 1) || !wantsPill(b, this.pills[i])) continue;
          b.energy = Math.min(ENERGY_MAX, b.energy + PILL_ENERGY);
          this.pillBits &= ~(1 << i);
        }
        if (this.open && atExit(b, this.exits.slice(0, this.open))) b.out = true;
        if (k > this.fxTick) {
          this.fxTick = k;
          if (did) this.onDid(did);
        }
      }
      endTick(b);
      this.simTick = k;
    }
  }
}

/** Every bit `moverFlags` can set: whatever else the server sends in `f` is not the body's own doing. */
const ALL_OWN = moverFlags({
  role: 'beast', x: 0, y: 0, fx: 0, fy: 0, ix: 1, iy: 0, boostHeld: false, actHeld: false, boostTap: false, actTap: false, energy: 0, boosting: true, boostMs: 1, boostWaitMs: 0,
  dashMs: 1, dashWaitMs: 0, convertMs: 1, portalMs: 1, heldMs: 1, windedMs: 1, slow: true, hurtMs: 0, flingMs: 1, creakMs: 0, flingX: 0, flingY: 0, out: true, ghost: true,
}) | moverFlags({
  role: 'cousin', x: 0, y: 0, fx: 0, fy: 0, ix: 1, iy: 0, boostHeld: false, actHeld: false, boostTap: false, actTap: false, energy: 0, boosting: false, boostMs: 0, boostWaitMs: 0,
  dashMs: 0, dashWaitMs: 0, convertMs: 0, portalMs: 0, heldMs: 0, windedMs: 0, slow: false, hurtMs: 1, flingMs: 0, creakMs: 0, flingX: 0, flingY: 0, out: false, ghost: false,
});
