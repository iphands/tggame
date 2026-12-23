/**
 * One round on one floor: where the lines are, who is still riding, who hit what. Pure: time
 * comes from `step()` being called once per tick, chance from the injected RNG.
 */
import {
  BRAKE_QUEUE,
  FLAG_BOOST,
  FLAG_BRAKE,
  FLAG_BUST,
  FLAG_BUST_SHIFT,
  FLAG_SLIP,
  LATE_BASE_MS,
  LATE_MAX_MS,
  PACE_SPEED,
  POINTS_CUT_OFF,
  POINTS_OUTLIVE,
  SHRINK_AFTER_MS,
  SHRINK_EVERY_MS,
  TICK_MS,
  TURN_LEAD_MS,
} from '../../shared/src/constants.js';
import { solidGrid, spawns, type Arena } from '../../shared/src/arenas.js';
import { WALL, bookTurn, cellAt, setOff, skidFor, stepBikes, type Bike as Riding, type Floor, type Hooks } from '../../shared/src/ride.js';
import type { BikeSnap, Fx, How, PlayerStats, Settings, TrailInit, You } from '../../shared/src/types.js';
import { shuffle, type Rng } from '@tggame/base/party/roster';

export { WALL };

export type Bike = Riding & {
  id: string;
  /** Turns made this round. */
  turns: number;
  /** The line: x, y pairs from the start through every corner. */
  pts: number[];
  /** Line erased (or the rider left). */
  gone: boolean;
  /** The cell a bot last made its mind up in. */
  thought: number;
  /** The `seq` of the last turn or brake had from its rider. */
  ack: number;
  /** The least any turn since the last snapshot had to spare, in ms; null when none came. */
  slack: number | null;
  /** Its rider's round trip as the server measured it, in ms; 0 for a bot. */
  ping: number;
};

export class World implements Floor<Bike> {
  readonly w: number;
  readonly h: number;
  /** What every cell holds. */
  readonly occ: Uint8Array;
  readonly bikes: Bike[] = [];
  /** How far the rim has moved in. */
  ring = 0;
  ageMs = 0;
  tick = 0;
  /** The sim time, also while the bikes still stand: turns made at a wall, and brakes, name theirs. */
  now = 0;
  /** Who is out, in the order they went, how, and whose line (or nose) it was. */
  readonly out: { id: string; by: string; how: How }[] = [];
  /** Points earned this round. */
  readonly gained = new Map<string, number>();
  fx: Fx[] = [];

  readonly base: number;
  readonly slip: boolean;
  /**
   * Cells where a busting bike rode through somebody else's line: `[cell, 1 + its index]`. The
   * cell stays the other rider's, and becomes the buster's if their line goes, so that what a
   * cell holds is always exactly the lines drawn through it.
   */
  private crossings: [number, number][] = [];
  /** When each rider who is out met what put them out (they were held there a while first), in round time. */
  private readonly met = new Map<string, number>();
  /** Riders who went out while another was already held: `[held, out]`. Who outlived whom is open until that one gets away or goes. */
  private open: [Bike, Bike][] = [];

  private readonly byId = new Map<string, Bike>();
  /** What riding means here: points, statistics, and the events that go out with the next snapshot. */
  private readonly hooks: Hooks<Bike> = {
    crash: (b, by, how) => this.crash(b, by?.id ?? '', how),
    turned: (b) => {
      b.turns++;
      b.pts.push(b.x, b.y);
      this.fx.push(['c', b.id, b.x, b.y]);
    },
    claimed: (b) => this.stats.get(b.id)!.cells++,
    busted: (b) => this.fx.push(['b', b.id]),
    // somebody who went out meanwhile has been outlived after all
    released: (b) => this.owe(b, (held) => held),
    freed: (b, cell) => {
      this.stats.get(b.id)!.cells--;
      this.handOver(cell);
    },
    crossed: (b, cell) => this.crossings.push([cell, b.idx + 1]),
    slipped: (b) => this.stats.get(b.id)!.shaves++,
  };

  constructor(
    readonly arena: Arena,
    ids: string[],
    private readonly settings: Settings,
    private readonly stats: Map<string, PlayerStats>,
    rng: Rng,
  ) {
    this.w = arena.w;
    this.h = arena.h;
    this.occ = solidGrid(arena);
    for (let i = 0; i < this.occ.length; i++) if (this.occ[i]) this.occ[i] = WALL;
    this.base = PACE_SPEED[settings.pace];
    this.slip = settings.slip;
    const places = shuffle(spawns(arena, ids.length), rng);
    ids.forEach((id, idx) => {
      const [x, y, dir] = places[idx];
      const bike: Bike = {
        id, idx, x, y, dir, p: 0, odo: 0, queue: [], alive: true, turns: 0, energy: 1, extra: 0, speed: 0,
        boosting: false, braking: false, brakes: [], bustMs: 0, bustAt: 0, slipping: false, pts: [x, y], gone: false, arrivedAt: 0, thought: -1, ack: 0, slack: null, ping: 0, cornerOdo: 0, fresh: 0, lateMs: LATE_BASE_MS, heldMs: 0, skid: 1, skidMs: skidFor(this.base, 0),
      };
      this.bikes.push(bike);
      this.byId.set(id, bike);
      this.occ[y * this.w + x] = idx + 1;
      this.gained.set(id, 0);
    });
  }

  bike(id: string): Bike | undefined {
    return this.byId.get(id);
  }

  get alive(): number {
    let n = 0;
    for (const b of this.bikes) if (b.alive) n++;
    return n;
  }

  /** What is in a cell; everything beyond the floor is wall. */
  at(x: number, y: number): number {
    return cellAt(this, x, y);
  }

  // ---- what riders ask for

  /** `at` is the cell the rider wants it in (0: the next one), `seq` their own count of their turns. */
  turn(id: string, d: number, at = 0, seq = 0, t?: number): void {
    const b = this.byId.get(id);
    if (!b) return;
    // had, whatever becomes of it: the rider's own guess must not go on counting on it
    if (seq > b.ack) b.ack = seq;
    if (!b.alive) return;
    if (at > 0 && t === undefined && b.speed > 0) {
      const spare = ((at - b.odo - b.p) / b.speed) * 1000;
      b.slack = b.slack === null ? spare : Math.min(b.slack, spare);
    }
    bookTurn(this, b, d, at, this.hooks, t);
  }

  /** A rider is back on a new page, which counts its turns from one again. */
  forget(id: string): void {
    const b = this.byId.get(id);
    if (b) b.ack = 0;
  }

  setPing(id: string, ms: number): void {
    const b = this.byId.get(id);
    if (!b) return;
    b.ping = ms;
    b.lateMs = Math.min(LATE_MAX_MS, LATE_BASE_MS + ms);
    b.skidMs = skidFor(this.base, ms);
  }

  boost(id: string, on: boolean): void {
    const b = this.byId.get(id);
    if (b) b.boosting = on && this.settings.boost;
  }

  /** Hold the brake, or let it go, from sim time `t` on. One that has passed is made good (`ride.ts`), as a late turn is. */
  brake(id: string, on: boolean, t = this.now, seq = 0): void {
    const b = this.byId.get(id);
    if (!b) return;
    if (seq > b.ack) b.ack = seq;
    if (!b.alive || !this.settings.brake) return;
    // (never dropped: a release that went missing would leave the brake on)
    if (b.brakes.length >= BRAKE_QUEUE) b.braking = b.brakes.shift()!.on;
    // in the order they came, whatever times they name: a release must not overtake its press
    const last = b.brakes[b.brakes.length - 1]?.t ?? 0;
    b.brakes.push({ on, t: Math.max(last, Math.min(t, this.now + TURN_LEAD_MS)) });
  }

  /** Nobody is holding this bike's buttons any more. */
  handsOff(id: string): void {
    const b = this.byId.get(id);
    if (!b) return;
    b.boosting = b.braking = false;
    b.brakes = [];
  }

  /** `t`: the sim time to do it at, when that is still to come. */
  bust(id: string, t = 0): void {
    const b = this.byId.get(id);
    if (!b?.alive || !this.settings.bust) return;
    if (t > this.now) b.bustAt = Math.min(t, this.now + TURN_LEAD_MS);
    else if (setOff(b)) this.fx.push(['b', id]);
  }

  /** A rider left the game mid-round: bike and line vanish, and nobody scores for it. */
  retire(id: string): void {
    const b = this.byId.get(id);
    if (!b || b.gone) return;
    if (b.alive) {
      b.alive = false;
      b.speed = 0;
      this.fx.push(['x', id, '', b.x, b.y, 'left']);
    }
    this.open = this.open.filter(([held]) => held !== b);
    this.erase(b);
  }

  /** The round is decided: everything stands still. */
  stop(): void {
    for (const b of this.bikes) b.speed = 0;
  }

  // ---- one tick

  step(): void {
    this.tick++;
    this.ageMs += TICK_MS;
    this.shrink();
    stepBikes(this, this.hooks);
  }

  private crash(b: Bike, by: string, how: How): void {
    if (!b.alive) return;
    b.alive = false;
    b.speed = 0;
    b.p = 0;
    b.pts.push(b.x, b.y);
    this.fx.push(['x', b.id, by, b.x, b.y, how]);
    const st = this.stats.get(b.id)!;
    if (how === 'own') st.own++;
    else if (how === 'wall') st.walls++;
    else if (how === 'line') this.score(by, POINTS_CUT_OFF, (s) => s.cuts++);
    if (this.out.length === 0) st.firsts++;
    // a crash counts from when the bike met the thing, not from when its skid ran out: a rider
    // far away is held for longer, and must not outlive anybody by it
    const met = this.ageMs - b.heldMs;
    this.met.set(b.id, met);
    let place = this.out.length;
    while (place > 0 && this.met.get(this.out[place - 1].id)! > met) place--;
    this.out.splice(place, 0, { id: b.id, by, how });
    for (const o of this.bikes) {
      if (!o.alive || (how === 'headon' && o.id === by)) continue;
      if (o.heldMs > 0 && this.ageMs - o.heldMs <= met) this.open.push([o, b]);
      else this.score(o.id, POINTS_OUTLIVE);
    }
    this.owe(b, (held, out) => (met < this.met.get(out.id)! && !(how === 'headon' && out.id === by) ? out : null));
    if (this.settings.erase) this.erase(b);
  }

  /** A held rider's fate is known: give out the points that waited for it. */
  private owe(b: Bike, to: (held: Bike, out: Bike) => Bike | null): void {
    if (!this.open.length) return;
    const due = this.open.filter(([held]) => held === b);
    this.open = this.open.filter(([held]) => held !== b);
    for (const [held, out] of due) {
      const who = to(held, out);
      if (who) this.score(who.id, POINTS_OUTLIVE);
    }
  }

  /** At most one rider is left, and is not just about to go. */
  get settled(): boolean {
    const left = this.bikes.filter((b) => b.alive);
    return left.length === 0 || (left.length === 1 && left[0].heldMs <= 0);
  }

  /** Who won: the rider left, or whoever met their end last (and alone). */
  winner(): string {
    const left = this.bikes.find((b) => b.alive);
    if (left) return left.id;
    const [a, b] = [this.out[this.out.length - 1], this.out[this.out.length - 2]];
    return a && b && a.how !== 'headon' && this.met.get(a.id)! > this.met.get(b.id)! ? a.id : '';
  }

  private score(id: string, points: number, also?: (s: PlayerStats) => void): void {
    const st = this.stats.get(id);
    if (!st) return;
    st.score += points;
    also?.(st);
    this.gained.set(id, (this.gained.get(id) ?? 0) + points);
  }

  /** An emptied cell goes to whoever busted through the line that was there. */
  private handOver(cell: number): void {
    const i = this.crossings.findIndex((c) => c[0] === cell);
    if (i >= 0) this.occ[cell] = this.crossings.splice(i, 1)[0][1];
  }

  private erase(b: Bike): void {
    b.gone = true;
    const mine = b.idx + 1;
    for (let i = 0; i < this.occ.length; i++) if (this.occ[i] === mine) this.occ[i] = 0;
    // a line that was busted through this one must not be left with a hole in it
    this.crossings = this.crossings.filter(([cell, who]) => {
      if (who === mine) return false;
      if (this.occ[cell] === 0) this.occ[cell] = who;
      return this.occ[cell] !== who;
    });
    this.fx.push(['e', b.id]);
  }

  /** Late in a round the rim moves in, so no round lasts for ever. */
  private shrink(): void {
    const due = Math.floor((this.ageMs - SHRINK_AFTER_MS) / SHRINK_EVERY_MS) + 1;
    if (due <= this.ring || this.ring >= Math.floor(Math.min(this.w, this.h) / 2)) return;
    const k = this.ring++;
    for (let x = k; x < this.w - k; x++) {
      this.occ[k * this.w + x] = WALL;
      this.occ[(this.h - 1 - k) * this.w + x] = WALL;
    }
    for (let y = k; y < this.h - k; y++) {
      this.occ[y * this.w + k] = WALL;
      this.occ[y * this.w + this.w - 1 - k] = WALL;
    }
    this.fx.push(['s', this.ring]);
    for (const b of this.bikes) if (b.alive && this.occ[b.y * this.w + b.x] === WALL) this.crash(b, '', 'wall');
  }

  // ---- what goes over the wire

  /** Every bike still riding. (Who is out was said once, as an event.) */
  bikeList(): BikeSnap[] {
    return this.bikes
      .filter((b) => b.alive)
      .map((b) => [
        b.id,
        b.x,
        b.y,
        b.dir,
        Math.round(b.p * 1000),
        Math.round(b.speed * 100),
        (b.boosting && b.energy > 0 ? FLAG_BOOST : 0) | (b.slipping ? FLAG_SLIP : 0) | (b.braking && b.energy > 0 ? FLAG_BRAKE : 0) | (b.bustMs > 0 ? FLAG_BUST | (Math.ceil(b.bustMs / TICK_MS - 1e-6) << FLAG_BUST_SHIFT) : 0),
        b.odo,
        ...b.queue.flatMap((t) => [t.d, t.at]),
      ]);
  }

  /** What only this bike's rider is told. Drains the slack: call once per snapshot. */
  you(id: string): You | null {
    const b = this.byId.get(id);
    if (!b?.alive) return null;
    const slack = b.slack === null ? null : Math.round(b.slack);
    b.slack = null;
    return [b.ack, slack, Math.round(b.energy * 10_000), Math.round(b.skid * 100), Math.round(b.skidMs), Math.round(b.heldMs)];
  }

  trails(): TrailInit[] {
    return this.bikes.filter((b) => !b.gone).map((b) => [b.id, b.alive ? 0 : 1, [...b.pts]]);
  }

  drainFx(): Fx[] {
    const fx = this.fx;
    this.fx = [];
    return fx;
  }
}
