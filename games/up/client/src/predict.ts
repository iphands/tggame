/**
 * Our own cat, carried forward from the newest snapshot through the commands sent since.
 *
 * Every command is stamped with the server tick it is for, a little further ahead than the round
 * trip, and done on that tick both here and there, by the same code (`shared/src/sim.ts`). When a
 * snapshot comes in the cat starts again from the server's word and what the server has not got
 * to yet is replayed on top. Nothing is ever pulled toward anything.
 *
 * The ledges and everything in the way are functions of the tick, and cats pass through each other,
 * so on a steady line the guess is only ever wrong when another cat has booped us. What others do
 * to the tower (a biscuit stood on, a rope let down) takes effect a moment after it is done, so
 * that we have heard of it by then. Pure: no DOM, and every clock is passed in.
 */
import { SlewClock } from '@tggame/base/client/simClock';
import { ERR_DECAY, StampLead, clamp } from '@tggame/base/client/stamps';
import type { Stamp } from '@tggame/base/shared/stamp';
import { TICK_MS } from '../../shared/src/constants';
import type { SnapMessage } from '../../shared/src/protocol';
import { applyCmd, stepCat, type Cat, type Cmd } from '../../shared/src/sim';
import { newDeck, setDeck, type Deck, type Tower } from '../../shared/src/tower';

/** A correction this large is cut, not slid (a new round, or the winner put beside the glass). */
const SNAP_UNITS = 260;
/** A correction the eye catches even eased: more than a cat's width. */
const BIG_UNITS = 40;
/** Less than this is the two ends' arithmetic differing in the last place. */
const CORRECT_EPS = 0.5;
/** Never carry the cat forward by more than this many ticks (0.9 s): beyond it the line has stalled. */
const MAX_AHEAD = 54;

export type Drawn = {
  x: number;
  y: number;
  cat: Readonly<Cat>;
  /** The server tick drawn (with its fraction). */
  tick: number;
  /** Ticks of the countdown still to go. */
  count: number;
  /** What is left to ease of the last correction: added to the drawing only. */
  errX: number;
  errY: number;
};

export class Predictor extends StampLead<Cmd> {
  /** How often the cat had to be put right, and by how much: for the net graph and the lag run. */
  readonly net = { corrections: 0, big: 0, last: 0, worst: 0, cuts: 0, /** Not a wrong guess: somebody booped us. */ hits: 0 };
  private hits = 0;
  protected override easeMs = 6;

  private base: SnapMessage | null = null;
  private rebase = false;
  private deck: Deck;
  private cat: Cat | null = null;
  private baseTick = 0;
  private count = 0;
  private nextCmd = 0;
  private prev = { x: 0, y: 0 };
  /** The newest tick whose effects have been played: a replay plays nothing twice. */
  private fxTick = 0;
  private errX = 0;
  private errY = 0;
  private lastNow = 0;
  /** The picture follows the lead through this, so a lead that steps is not a cat that jumps. */
  private readonly clock = new SlewClock();

  constructor(tower: Tower, private readonly onDid: (did: number) => void = () => {}) {
    super();
    this.deck = newDeck(tower);
  }

  /** Another round: another tower. */
  setTower(tower: Tower, boxes: boolean): void {
    this.deck = newDeck(tower, boxes);
    this.reset();
  }

  /** Forget everything (a new connection, a new round, a tab that was away). */
  reset(): void {
    this.forget();
    this.base = this.cat = null;
    this.errX = this.errY = 0;
    this.fxTick = 0;
    this.clock.reset();
  }

  /** The newest snapshot is the new ground truth. After a stall only the last one need be given. */
  onSnapshot(snap: SnapMessage): void {
    this.base = snap;
    this.rebase = true;
    if (snap.me) this.acked(snap.me.ack, snap.k, snap.me.slack);
  }

  /** The ledges, and our cat on them, as of the last tick run: what `climb` thinks with. */
  get now(): { deck: Deck; cat: Cat | null } {
    return { deck: this.deck, cat: this.cat };
  }

  /** Carry the cat forward to now. Null when there is nothing of ours to carry (only watching). */
  advance(edgeMs: number, now: number): Drawn | null {
    const dt = Math.min(250, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    const fade = Math.exp((-ERR_DECAY * dt) / 1000);
    this.errX *= fade;
    this.errY *= fade;
    const { base } = this;
    if (!base?.me) {
      this.simTick = -1;
      this.cat = null;
      return null;
    }
    const target = this.clock.read(now, edgeMs + this.leadMs) / TICK_MS;
    if (this.rebase) {
      this.rebase = false;
      this.takeWord(base);
    }
    const goal = Math.max(clamp(Math.floor(target), base.k, base.k + MAX_AHEAD), this.simTick); // a tick once run is never taken back
    this.runTo(goal);
    const frac = clamp(target - goal, 0, 1);
    const { prev } = this;
    const cat = this.cat!;
    return { x: prev.x + (cat.x - prev.x) * frac, y: prev.y + (cat.y - prev.y) * frac, cat, tick: goal - 1 + frac, count: this.count, errX: this.errX, errY: this.errY };
  }

  /** Start again from the server's word, and see how far off we were. */
  private takeWord(base: SnapMessage): void {
    const was = this.simTick >= 0 && this.cat ? { tick: this.simTick, x: this.cat.x, y: this.cat.y } : null;
    const from = base.me!.cat;
    this.deck.crumbs = new Map(base.crumbs);
    this.deck.ropes = base.ropes;
    const booped = from.hits !== this.hits;
    this.hits = from.hits;
    this.cat = { ...from, input: { ...from.input } };
    this.prev = { x: from.x, y: from.y };
    this.baseTick = this.simTick = base.k;
    this.count = base.cd;
    this.nextCmd = 0;
    if (base.k < this.fxTick - 600) this.fxTick = base.k; // the server started over
    if (!was || was.tick < base.k) {
      this.errX = this.errY = 0;
      return;
    }
    this.runTo(Math.min(was.tick, this.baseTick + MAX_AHEAD));
    const dx = was.x - this.cat.x;
    const dy = was.y - this.cat.y;
    const d = Math.hypot(dx, dy);
    if (d > SNAP_UNITS) {
      if (!booped) this.net.cuts++;
      this.errX = this.errY = 0;
      return;
    }
    if (d > 0.01) {
      this.errX += dx;
      this.errY += dy;
    }
    if (d <= CORRECT_EPS) return;
    if (booped) {
      this.net.hits++;
      return;
    }
    this.net.corrections++;
    this.net.last = d;
    this.net.worst = Math.max(this.net.worst, d);
    if (d > BIG_UNITS) this.net.big++;
  }

  private runTo(tick: number): void {
    const cat = this.cat!;
    while (this.simTick < tick) {
      const k = this.simTick + 1;
      const go = this.count <= 0;
      let did = 0;
      this.prev = { x: cat.x, y: cat.y };
      // in the server's order: the ledges, the commands due, the cat
      setDeck(this.deck, k, TICK_MS);
      while (this.nextCmd < this.pending.length && this.pending[this.nextCmd].tick <= k) {
        const c = this.pending[this.nextCmd++].input;
        if (c) did |= applyCmd(this.deck, cat, c, go);
      }
      if (go) did |= stepCat(this.deck, cat);
      else this.count--;
      if (k > this.fxTick) {
        this.fxTick = k;
        if (did) this.onDid(did);
      }
      this.simTick = k;
    }
  }

  press(cmd: Cmd, edgeMs: number): Stamp {
    return this.command(cmd, edgeMs);
  }
}
