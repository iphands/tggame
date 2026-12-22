/**
 * Our own mouse, and the thing it is holding, carried forward from the newest snapshot through the
 * commands sent since.
 *
 * Every command is stamped with the server tick it is for, a little further ahead than the round
 * trip, and done on that tick both here and there, by the same code (`shared/src/sim.ts`). When a
 * snapshot comes in, the mouse starts again from the server's word (`SelfSnap`) and the commands
 * the server has not got to yet are replayed on top. Nothing is ever pulled toward anything.
 *
 * The furniture never moves and the vacuum is a function of the tick, so a mouse with empty hands is
 * never wrong. What it carries with others depends on what they do next: they are taken to go on as
 * they were, and when they do not it is put right. Those are counted apart (`net.shared`).
 *
 * Pure: no DOM, and every clock is passed in. Tested against a real `Game` a trip away.
 */
import { SlewClock } from '@tggame/base/client/simClock';
import { ERR_DECAY, StampLead, clamp } from '@tggame/base/client/stamps';
import type { Stamp } from '@tggame/base/shared/stamp';
import { TICK_MS } from '../../shared/src/constants';
import type { House } from '../../shared/src/houses';
import {
  DID_BONK, DID_GRAB, DID_PLACE, applyCmd, counts, needOf, newItem, newMouse, settle, slotFor, stepItem, stepMouse, vacuum, type Cmd, type Item, type Mouse,
} from '../../shared/src/sim';
import type { SnapMessage } from '../../shared/src/protocol';
import type { SelfSnap } from '../../shared/src/types';

/** A correction this large is cut, not slid (a new night). */
export const SNAP_UNITS = 260;
/** A correction the eye catches even eased: two mice wide. */
const BIG_UNITS = 52;
/** Less than this is the two ends' arithmetic differing in the last place, not a correction. */
const CORRECT_EPS = 0.5;
/** Never carry the mouse forward by more than this many ticks (0.9 s): beyond it the line has stalled. */
const MAX_AHEAD = 54;

export type Drawn = Pick<Mouse, 'x' | 'y' | 'ix' | 'iy' | 'hold' | 'ox' | 'oy' | 'stun' | 'cage'> & {
  /** The server tick drawn (with its fraction). */
  tick: number;
  /** The night is on at that moment (not the count before it). */
  live: boolean;
  /** What is left to ease of the last correction: add it to the mouse, and to what it holds. */
  errX: number;
  errY: number;
};

export class Predictor extends StampLead<Cmd> {
  /** How often the mouse had to be put right, and by how much: for the net graph and the lag run. `shared`: while carrying something with others. */
  readonly net = { corrections: 0, big: 0, last: 0, worst: 0, cuts: 0, shared: 0 };

  protected override easeMs = 6;

  private base: SnapMessage | null = null;
  private house: House | null = null;
  private rebase = false;
  private m: Mouse = newMouse(0, 0);
  private items: Item[] = [];
  private filled: number[] = [];
  private crew = 1;
  /** The others holding what we hold: their sticks added up, and how many. */
  private mates = { sx: 0, sy: 0, n: 0 };
  private baseTick = 0;
  /** Ticks of the count still to go, as of `simTick`. */
  private count = 0;
  private nextCmd = 0;
  private prev = { x: 0, y: 0 };
  /** The newest tick whose effects have been played: a replay plays nothing twice. */
  private fxTick = 0;
  private errX = 0;
  private errY = 0;
  private lastNow = 0;
  /** The picture follows the lead through this, so a lead that steps is not a mouse that jumps. */
  private readonly clock = new SlewClock();

  constructor(private readonly onDid: (did: number) => void = () => {}) {
    super();
  }

  /** Forget everything (a new connection, a new night, a tab that was away). */
  reset(house: House | null = this.house): void {
    this.forget();
    this.house = house;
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

  /** Carry the mouse forward to now. Null when there is nothing of ours to carry (only watching). */
  advance(edgeMs: number, now: number): Drawn | null {
    const dt = Math.min(250, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    const fade = Math.exp((-ERR_DECAY * dt) / 1000);
    this.errX *= fade;
    this.errY *= fade;

    const { base, house } = this;
    const me = base?.me;
    // (a snapshot of the last house may still be about when the next begins)
    if (!base || !me || !house || base.items.length !== house.items.length) {
      this.simTick = -1;
      this.errX = this.errY = 0;
      return null;
    }
    const target = this.clock.read(now, edgeMs + this.leadMs) / TICK_MS;
    let goal = clamp(Math.floor(target), me.k, me.k + MAX_AHEAD);
    if (this.rebase) {
      this.rebase = false;
      this.takeWord(base, me, house);
    }
    goal = Math.max(goal, this.simTick); // a tick once run is never taken back
    this.runTo(goal, house);
    const frac = clamp(target - goal, 0, 1);
    const { m, prev } = this;
    return {
      tick: goal - 1 + frac, live: this.count <= 0, x: prev.x + (m.x - prev.x) * frac, y: prev.y + (m.y - prev.y) * frac, ix: m.ix, iy: m.iy, hold: m.hold, ox: m.ox, oy: m.oy, stun: m.stun, cage: m.cage, errX: this.errX, errY: this.errY,
    };
  }

  // ---------------------------------------------------------------- the replay

  /** Start again from the server's word, and see how far off we were. */
  private takeWord(base: SnapMessage, me: SelfSnap, house: House): void {
    const was = this.simTick >= 0 ? { tick: this.simTick, x: this.m.x, y: this.m.y, caged: this.m.cage > 0 } : null;
    this.load(base, me, house);
    if (!was || was.tick < this.baseTick) {
      this.errX = this.errY = 0;
      return;
    }
    this.runTo(Math.min(was.tick, this.baseTick + MAX_AHEAD), house);
    const dx = was.x - this.m.x;
    const dy = was.y - this.m.y;
    const d = Math.hypot(dx, dy);
    // put in the cage, or let out of it: that is news, not a wrong guess
    if (was.caged !== this.m.cage > 0) {
      if (d > BIG_UNITS && !was.caged) this.errX = this.errY = 0;
      else {
        this.errX += dx;
        this.errY += dy;
      }
      return;
    }
    if (d > SNAP_UNITS) {
      this.net.cuts++;
      this.errX = this.errY = 0;
      return;
    }
    if (d > 0.01) {
      this.errX += dx;
      this.errY += dy;
    }
    if (d <= CORRECT_EPS) return;
    if (this.mates.n > 0) {
      this.net.shared++;
      return;
    }
    this.net.corrections++;
    this.net.last = d;
    this.net.worst = Math.max(this.net.worst, d);
    if (d > BIG_UNITS) this.net.big++;
  }

  private load(base: SnapMessage, me: SelfSnap, house: House): void {
    const { x, y, ix, iy, hold, ox, oy, stun, kx, ky, safe, cage } = me;
    this.m = { x, y, ix, iy, hold, ox, oy, stun, kx, ky, safe, cage };
    this.prev = { x, y };
    this.items = base.items.map(([ax, ay, slot], i) => ({ ...newItem(house.items[i]), x: ax, y: ay, slot }));
    this.filled = counts(house, this.items);
    this.crew = base.mice.length;
    this.mates = { sx: 0, sy: 0, n: 0 };
    if (me.item) {
      const [ax, ay, vx, vy, sx, sy, n] = me.item;
      Object.assign(this.items[hold], { x: ax, y: ay, vx, vy });
      this.mates = { sx, sy, n };
    }
    this.baseTick = this.simTick = me.k;
    this.count = Math.round(base.cd / TICK_MS);
    if (me.k < this.fxTick - 600) this.fxTick = me.k; // the server started over
    this.nextCmd = 0;
  }

  private runTo(tick: number, house: House): void {
    const { m } = this;
    while (this.simTick < tick) {
      const k = this.simTick + 1;
      const live = this.count <= 0 && !this.base?.end;
      let did = 0;
      this.prev = { x: m.x, y: m.y };
      // in the server's order: the commands due, then what is carried, then the mouse, then the vacuum
      while (this.nextCmd < this.pending.length && this.pending[this.nextCmd].tick <= k) {
        const c = this.pending[this.nextCmd++].input;
        if (!c) continue;
        const got = applyCmd(m, c, this.items, live);
        did |= got;
        // whoever has hold of it already: how many, though not which way they are going
        if (got & DID_GRAB) this.mates = { sx: 0, sy: 0, n: this.base!.mice.filter((o) => o[3] === m.hold).length };
      }
      const it = this.items[m.hold];
      if (it) {
        const { sx, sy, n } = this.mates;
        stepItem(it, sx + m.ix, sy + m.iy, n + 1, needOf(it.kind, this.crew), house);
        const slot = slotFor(it, house, this.filled);
        if (slot >= 0) {
          settle(it, slot, house);
          this.filled[slot]++;
          did |= DID_PLACE;
        }
        m.x = it.x + m.ox;
        m.y = it.y + m.oy;
        if (slot >= 0) m.hold = -1;
      }
      if (m.hold < 0) stepMouse(m, house);
      did |= vacuum(m, house, k);
      if (!live) this.count--;
      if (k > this.fxTick) {
        this.fxTick = k;
        if (did & (DID_GRAB | DID_PLACE)) {
          // pulled in to the side of it: the drawing eases there
          this.errX += this.prev.x - m.x;
          this.errY += this.prev.y - m.y;
          this.prev = { x: m.x, y: m.y };
        }
        if (did & DID_BONK) this.prev = { x: m.x, y: m.y };
        if (did) this.onDid(did);
      }
      this.simTick = k;
    }
  }
}
