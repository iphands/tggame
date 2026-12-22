/**
 * Our own body, an animal's or a flea's, carried forward from the newest snapshot through the
 * commands sent since.
 *
 * Every command is stamped with the server tick it is for, a little further ahead than the round
 * trip, and done on that tick both here and there, by the same code (`shared/src/sim.ts`). When a
 * snapshot comes in, the body starts again from the server's word (`SelfSnap`) and the commands
 * the server has not got to yet are replayed on top. Nothing is ever pulled toward anything.
 *
 * A flea is predicted in the frame of the animal it rides, so what that animal does (it is drawn
 * a moment in the past, like everybody else) never makes the prediction wrong. What cannot be
 * known here is being knocked off: that comes as a correction, which the play screen eases.
 *
 * Pure: no DOM, and every clock is passed in. Tested against a real `Game` a trip away.
 */
import { SlewClock } from '@tggame/base/client/simClock';
import { ERR_DECAY, StampLead, clamp } from '@tggame/base/client/stamps';
import type { Stamp } from '@tggame/base/shared/stamp';
import { KNOCK_MS, TICK_MS, type Kind } from '../../shared/src/constants';
import { applyFleaCmd, applyPetCmd, newFlea, newPet, noseOf, stepFlea, stepPet, type Air, type Cmd, type Flea, type Pet, type Yard } from '../../shared/src/sim';
import type { SnapMessage } from '../../shared/src/protocol';
import type { SelfSnap } from '../../shared/src/types';

/** A correction of an animal this large is cut, not slid (a new round). */
export const SNAP_UNITS = 240;
/** A correction the eye catches even eased. */
const BIG_UNITS = 40;
/** Less than this is the two ends' arithmetic differing in the last place, not a correction. */
const CORRECT_EPS = 0.5;
/** Never carry the body forward by more than this many ticks (0.9 s): beyond it the line has stalled. */
const MAX_AHEAD = 54;

type Common = {
  /** The server tick drawn (with its fraction). */
  tick: number;
  /** The round is on at that moment (not the count before it). */
  live: boolean;
};
export type DrawnPet = Common & Pick<Pet, 'kind' | 'x' | 'y' | 'a' | 'act' | 'actMs' | 'u' | 'v' | 'groomWait' | 'scratchWait' | 'carry'> & { r: 'pet'; errX: number; errY: number };
export type DrawnFlea = Common & Pick<Flea, 'on' | 'u' | 'v' | 'sip' | 'air' | 'wait' | 'ix' | 'iy' | 'f'> & { r: 'flea' };
export type Drawn = DrawnPet | DrawnFlea;

export class Predictor extends StampLead<Cmd> {
  /** How often the body had to be put right, and by how much (in world units): for the net graph and the lag run. */
  readonly net = { corrections: 0, big: 0, last: 0, worst: 0, cuts: 0 };
  /** Goes up whenever a flea is suddenly not where it was drawn (put right, or knocked off): the play screen eases over it. */
  jolts = 0;

  protected override easeMs = 6;

  private base: SnapMessage | null = null;
  private rebase = false;
  private role: 'pet' | 'flea' = 'flea';
  private pet: Pet = newPet(0);
  private flea: Flea = newFlea(0, 0, 0);
  private yard: Yard = { hoseX: 0, hoseY: 0, tapReady: false };
  private baseTick = 0;
  /** Ticks of the count still to go, as of `simTick`. */
  private count = 0;
  private nextCmd = 0;
  private prev = { x: 0, y: 0, a: 0 };
  /** The newest tick whose effects have been played: a replay plays nothing twice. */
  private fxTick = 0;
  private errX = 0;
  private errY = 0;
  private lastNow = 0;
  /** The picture follows the lead through this, so a lead that steps is not a body that jumps. */
  private readonly clock = new SlewClock();

  constructor(private readonly onDid: (did: number) => void = () => {}) {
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

  /** Carry the body forward to now. Null when there is nothing of ours to carry (only watching). */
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
      this.takeWord(base, me);
    }
    goal = Math.max(goal, this.simTick); // a tick once run is never taken back
    this.runTo(goal);
    const frac = clamp(target - goal, 0, 1);
    const tick = goal - 1 + frac;
    const live = this.count <= 0;

    if (this.role === 'pet') {
      const p = this.pet;
      const { prev } = this;
      const turn = Math.atan2(Math.sin(p.a - prev.a), Math.cos(p.a - prev.a));
      return {
        r: 'pet', tick, live, kind: p.kind, x: prev.x + (p.x - prev.x) * frac, y: prev.y + (p.y - prev.y) * frac, a: prev.a + turn * frac, errX: this.errX, errY: this.errY,
        act: p.act, actMs: p.actMs, u: p.u, v: p.v, groomWait: p.groomWait, scratchWait: p.scratchWait, carry: p.carry,
      };
    }
    const b = this.flea;
    const { prev } = this;
    // (a step within one frame is drawn between; a jump has its own clock)
    const step = b.air ? 0 : Math.hypot(b.u - prev.x, b.v - prev.y);
    const mix = step > 0 && step < 5 ? frac : 1;
    const air: Air | null = b.air ? { ...b.air, ms: Math.max(0, b.air.ms - (1 - frac) * TICK_MS) } : null;
    return { r: 'flea', tick, live, on: b.on, u: prev.x + (b.u - prev.x) * mix, v: prev.y + (b.v - prev.y) * mix, sip: b.sip, air, wait: b.wait, ix: b.ix, iy: b.iy, f: b.f };
  }

  // ---------------------------------------------------------------- the replay

  /** Start again from the server's word, and see how far off we were. */
  private takeWord(base: SnapMessage, me: SelfSnap): void {
    const was = this.simTick >= 0 && this.role === me.r ? { tick: this.simTick, x: this.pet.x, y: this.pet.y, on: this.flea.on, u: this.flea.u, v: this.flea.v, air: !!this.flea.air } : null;
    this.load(base, me);
    if (!was || was.tick < this.baseTick) {
      this.errX = this.errY = 0;
      return;
    }
    this.runTo(Math.min(was.tick, this.baseTick + MAX_AHEAD));
    if (me.r === 'pet') {
      const dx = was.x - this.pet.x;
      const dy = was.y - this.pet.y;
      const d = Math.hypot(dx, dy);
      if (d > CORRECT_EPS) this.tell(d);
      if (d > SNAP_UNITS) {
        this.net.cuts++;
        this.errX = this.errY = 0;
      } else if (d > 0.01) {
        this.errX += dx;
        this.errY += dy;
      }
      return;
    }
    const b = this.flea;
    const same = was.on === b.on && was.air === !!b.air;
    const d = Math.hypot(was.u - b.u, was.v - b.v);
    if (same && d <= CORRECT_EPS) return;
    this.jolts++;
    // being knocked off is news, not a wrong guess
    if (me.air && me.air[4] === KNOCK_MS) return;
    this.tell(same ? d : BIG_UNITS + 1);
  }

  private tell(d: number): void {
    this.net.corrections++;
    this.net.last = d;
    this.net.worst = Math.max(this.net.worst, d);
    if (d > BIG_UNITS) this.net.big++;
  }

  private load(base: SnapMessage, me: SelfSnap): void {
    this.role = me.r;
    if (me.r === 'pet') {
      const { x, y, vx, vy, a, ix, iy, act, u, v, carry } = me;
      this.pet = { kind: me.kind as Kind, x, y, vx, vy, a, ix, iy, act, u, v, carry, actMs: me.t[0], groomWait: me.t[1], scratchWait: me.t[2] };
      this.prev = { x, y, a };
    } else {
      const { on, u, v, ix, iy, f, sip, wait, air } = me;
      this.flea = { on, u, v, ix, iy, f, sip, wait, air: air ? { f: air[0], u: air[1], v: air[2], ms: air[3], total: air[4] } : null };
      this.prev = { x: u, y: v, a: 0 };
    }
    this.yard = { hoseX: base.hose[0], hoseY: base.hose[1], tapReady: base.hose[3] <= 0 && base.hose[4] < 0 };
    this.baseTick = this.simTick = me.k;
    this.count = Math.round(base.cd / TICK_MS);
    if (me.k < this.fxTick - 600) this.fxTick = me.k; // the server started over
    this.nextCmd = 0;
  }

  private runTo(tick: number): void {
    while (this.simTick < tick) {
      const k = this.simTick + 1;
      const live = this.count <= 0;
      let did = 0;
      // in the server's order: the commands due, then the body
      while (this.nextCmd < this.pending.length && this.pending[this.nextCmd].tick <= k) {
        const c = this.pending[this.nextCmd++].input;
        if (c) did |= this.role === 'pet' ? applyPetCmd(this.pet, c, this.yard, live) : applyFleaCmd(this.flea, c, live);
      }
      if (this.role === 'pet') {
        const p = this.pet;
        this.prev = { x: p.x, y: p.y, a: p.a };
        did |= stepPet(p);
        if (p.carry) {
          const n = noseOf(p, p.kind);
          this.yard.hoseX = n.x;
          this.yard.hoseY = n.y;
        }
      } else {
        this.prev = { x: this.flea.u, y: this.flea.v, a: 0 };
        did |= stepFlea(this.flea);
      }
      if (!live) this.count--;
      if (k > this.fxTick) {
        this.fxTick = k;
        if (did) this.onDid(did);
      }
      this.simTick = k;
    }
  }
}
