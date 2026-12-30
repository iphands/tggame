/** One round's climb: the tower, and everybody's cat. Pure: no clock but the tick, no chance but what it is given. */
import type { Rng } from '@tggame/base/shared/rng';
import { climb, newPlan, type Plan } from '../../shared/src/climb.js';
import { AWAY_MS, BISCUIT, BOT_DAWDLE_MS, BOT_THINK_TICKS, CATNIP, CLIMB, HIT, LASTS, GLASS_IN, LOAF, PARCEL_BACK, PAW, PHYS, SEEN_CAP, TICK_HZ, TICK_MS, TOAST, TUNA, YARN } from '../../shared/src/constants.js';
import { DID_BACK, DID_BISCUIT, DID_BOUNCE, DID_CUCUMBER, DID_DUCK, DID_JEAN, DID_PAW, DID_PIGEON, DID_STOMP, DID_USE, DID_WATER, applyCmd, bitsOf, heightOf, launch, middleOf, newCat, stepCat, type Cat, type Cmd } from '../../shared/src/sim.js';
import { newDeck, setDeck, startX, type Deck, type Tower } from '../../shared/src/tower.js';
import { C_AWAY, C_BOX, C_LEFT, C_LOAF, C_NAP, C_PAW, C_RUN, C_SOAKED, C_STUN, C_TOAST, C_TUNA, C_YARN, C_ZOOM, FX_BOOP, FX_GOT, FX_LOAF, FX_TOP, FX_USED, type CatSnap, type Fx, type Standing, type Tally } from '../../shared/src/types.js';

type Climber = {
  id: string;
  cat: Cat;
  best: number;
  tally: Tally;
  /** How high it last stood. */
  stood: number;
  /** Where it was of late, newest last: a boop goes by what the booper saw. */
  trail: [number, number][];
  /** Ticks it has done nothing for. */
  idle: number;
  /** The ticks it took to the top, or null. */
  top: number | null;
};
type Mind = {
  plan: Plan;
  /** Sitting about until this tick, on this ledge. */
  until: number;
  on: number;
  /** How much of a dawdler it is, 0.5 to 1.5. */
  lazy: number;
  /** Not before this does it use what it has, or boop anybody. */
  paws: number;
};
/** What the rest of the tower hears about. (Jumps and landings are for the one who made them.) */
const NEWS = DID_DUCK | DID_CUCUMBER | DID_WATER | DID_PIGEON | DID_STOMP | DID_JEAN | DID_BACK | DID_BOUNCE;

/** What is in a parcel for the lowest cat, once the first person is at the top: shares of one, and nothing but the two that take it furthest up. */
const LIFT: Record<number, number> = { [TUNA]: 0.65, [YARN]: 0.35 };
/** Alone in the tower there is nobody to be behind: about as many rockets as a cat not far off the lead. */
const ALONE = 0.2;

/**
 * What is in a parcel, by how far behind its finder is: 0 for the leader, 1 for the last. The further down, the more it helps:
 * four parcels in five are a rocket or yarn for the last, one in five for the leader.
 * `lift` (0 to 1) is how far the odds have gone over to `LIFT`.
 */
export function unwrap(behind: number, roll: number, lift = 0): number {
  const odds: [number, number][] = [[LOAF, 3.2 - behind * 3], [CATNIP, 3 - behind * 1.8], [YARN, 1.4 + behind * 3], [TOAST, 1.6 - behind * 0.2], [TUNA, 0.5 + behind * 6.9]];
  const all = odds.reduce((sum, [, w]) => sum + w, 0);
  let at = roll;
  for (const [item, w] of odds) if ((at -= (w / all) * (1 - lift) + (LIFT[item] ?? 0) * lift) < 0) return item;
  return CATNIP;
}

export class World {
  readonly deck: Deck;
  readonly climbers = new Map<string, Climber>();
  /** Who is at the top, in the order they got there. */
  tops: string[] = [];
  /** A person (not a bot) has got to the top, and it is the last call for the rest: parcels help the lowest more than ever. */
  called = false;
  /** Once the round is over nobody boops, and nobody gets there any more. */
  private closed = false;
  private ticks = 0;
  /** Parcels that were taken, and the tick each is back. */
  readonly taken = new Map<number, number>();
  private fx: Fx[] = [];
  private readonly minds = new Map<string, Mind>();
  private started = 0;
  /** Places taken on the top shelf. */
  private seats = 0;

  constructor(tower: Tower, ids: string[], private readonly rng: Rng, boxes = true) {
    this.deck = newDeck(tower, boxes);
    for (const id of ids) this.add(id);
  }

  /** A cat on the ground: at the start, or whenever somebody turns up. */
  add(id: string): void {
    if (this.climbers.has(id)) return;
    const tally: Tally = { falls: 0, boops: 0, booped: 0, cucumbers: 0, ducks: 0, soaked: 0, pigeons: 0, biscuits: 0, parcels: 0, jeans: 0, naps: 0 };
    this.climbers.set(id, { id, cat: newCat(startX(this.started++)), best: 0, tally, stood: 0, trail: [], idle: 0, top: null });
  }
  remove(id: string): void {
    this.climbers.delete(id);
    this.tops = this.tops.filter((x) => x !== id);
    this.minds.delete(id);
  }
  /** Its player is not there: it lets go of everything. */
  letGo(id: string): void {
    const c = this.climbers.get(id);
    if (c) applyCmd(this.deck, c.cat, { k: 'in', b: 0 }, false);
  }

  /** Put the ledges where they are at tick `k`. First of all in a tick: the commands due on it are done after. */
  begin(k: number): void {
    setDeck(this.deck, k, TICK_MS);
  }
  command(id: string, cmd: Cmd, live: boolean): void {
    const c = this.climbers.get(id);
    if (!c) return;
    const had = c.cat.item;
    const did = applyCmd(this.deck, c.cat, cmd, live);
    if (did & DID_USE) this.fx.push([FX_USED, id, had]);
    if (did & DID_PAW) this.boop(c, cmd.k === 'paw' ? cmd.seen : undefined);
  }

  /** The nearest cat in reach goes flying. In reach, that is, where the booper saw it. */
  private boop(by: Climber, seen?: number): void {
    const { k } = this.deck;
    const ago = Math.max(0, Math.min(SEEN_CAP, k - (seen ?? k)));
    const mid = middleOf(by.cat);
    let whom: Climber | null = null;
    let near = Infinity;
    for (const c of this.climbers.values()) {
      if (c === by || k < c.cat.inBox) continue;
      const [x, y] = (ago && c.trail[Math.max(0, c.trail.length - ago)]) || [c.cat.x, c.cat.y];
      const ahead = (x + PHYS.playerW / 2 - mid) * by.cat.face;
      if (ahead < -PAW.behind || ahead > PAW.ahead || Math.abs(y - by.cat.y) > PAW.tall || Math.abs(ahead) >= near) continue;
      near = Math.abs(ahead);
      whom = c;
    }
    if (!whom || this.closed) return;
    if (k < whom.cat.loaf) {
      // one does not boop a loaf
      launch(this.deck, by.cat, -by.cat.face * HIT.loaf.vx, HIT.loaf.vy, HIT.loaf.stun);
      by.cat.hits++;
      by.cat.safe = k + HIT.safe;
      this.fx.push([FX_LOAF, by.id, whom.id]);
      return;
    }
    if (k < whom.cat.safe || k < whom.cat.tuna || k < whom.cat.pull) return;
    launch(this.deck, whom.cat, by.cat.face * HIT.boop.vx, HIT.boop.vy, HIT.boop.stun);
    whom.cat.hits++;
    whom.cat.safe = k + HIT.safe;
    by.tally.boops++;
    whom.tally.booped++;
    this.fx.push([FX_BOOP, by.id, whom.id]);
  }

  /** How high the highest cat with a player stands, of those still climbing (bots do not run away from people). */
  private bestOf(people: (id: string) => boolean): number {
    let h = -1;
    for (const c of this.climbers.values()) if (people(c.id) && c.top === null) h = Math.max(h, c.stood);
    return h;
  }

  /** A bot climbs as well as anybody, but it is a cat: it stops on every ledge to think about something else. Far ahead, it has a nap. */
  think(id: string, people: (id: string) => boolean): void {
    const c = this.climbers.get(id);
    const { k } = this.deck;
    if (!c || c.top !== null || (k + c.id.length + this.climbers.size) % BOT_THINK_TICKS) return;
    let m = this.minds.get(id);
    if (!m) this.minds.set(id, (m = { plan: newPlan(this.rng() * 2 - 1), until: 0, on: -1, lazy: 0.55 + this.rng(), paws: 0 }));
    const { cat } = c;
    if (cat.grounded && cat.platIdx !== m.on) {
      m.on = cat.platIdx;
      m.plan.lean = this.rng() * 2 - 1;
      const human = this.bestOf(people);
      const ahead = human < 0 ? 0 : c.stood - human;
      const pace = ahead > 1100 ? 2.3 : ahead > 500 ? 1.6 : ahead < -900 ? 0.35 : 1;
      const biscuit = this.deck.tower.ledges[m.on].kind === 'biscuit' ? 0.3 : 1;
      m.until = k + ((BOT_DAWDLE_MS[0] + this.rng() ** 1.6 * (BOT_DAWDLE_MS[1] - BOT_DAWDLE_MS[0])) * m.lazy * pace * biscuit) / TICK_MS;
      if (cat.item && m.paws < k) m.paws = k + 30 + this.rng() * 260;
    }
    if (cat.item) {
      if (k > m.paws && m.paws && (cat.grounded || cat.item !== TUNA)) {
        m.paws = 0;
        this.command(id, { k: 'paw' }, true);
      } else if (!m.paws) m.paws = k + 40 + this.rng() * 260;
    } else if (k > m.paws && this.temptation(c)) {
      // somebody is just standing there
      m.paws = k + 260 + this.rng() * 900;
      if (this.rng() < 0.55) this.command(id, { k: 'paw' }, true);
    }
    const idle = cat.grounded && k < m.until;
    applyCmd(this.deck, cat, { k: 'in', b: idle ? 0 : bitsOf(climb(this.deck, cat, m.plan)) }, true);
  }
  private temptation(by: Climber): boolean {
    if (!by.cat.grounded) return false;
    for (const c of this.climbers.values()) {
      if (c === by || Math.abs(c.cat.y - by.cat.y) > 30) continue;
      const ahead = (c.cat.x - by.cat.x) * by.cat.face;
      if (ahead > 5 && ahead < PAW.ahead - 15) return true;
    }
    return false;
  }

  /** Everybody goes a tick. */
  step(): void {
    this.ticks++;
    const { tower, k } = this.deck;
    for (const c of this.climbers.values()) {
      const was = c.cat.x;
      const did = stepCat(this.deck, c.cat);
      c.trail.push([c.cat.x, c.cat.y]);
      if (c.trail.length > SEEN_CAP + 2) c.trail.shift();
      if (did & NEWS) this.fx.push([did & NEWS, c.id, 0]);
      const { tally } = c;
      if (did & DID_CUCUMBER) tally.cucumbers++;
      if (did & DID_DUCK) tally.ducks++;
      if (did & DID_WATER) tally.soaked++;
      if (did & DID_PIGEON) tally.pigeons++;
      if (did & DID_BISCUIT) tally.biscuits++;
      if (did & DID_JEAN) tally.jeans++;
      if (did & DID_BACK) tally.falls++;
      this.parcel(c);
      const h = heightOf(c.cat);
      c.idle = c.cat.grounded && Math.abs(c.cat.x - was) < 2.5 && !(c.cat.input.left || c.cat.input.right || c.cat.input.jump) ? c.idle + 1 : 0;
      // (sitting at the top is not a nap, it is a rest)
      if (c.idle > TICK_HZ && c.top === null) tally.naps += 1 / TICK_HZ;
      if (!c.cat.grounded) continue;
      c.best = Math.max(c.best, h);
      if (!(did & DID_BACK) && c.stood - h > CLIMB.fallH) tally.falls++;
      c.stood = h;
      if (c.cat.platIdx === tower.goal && c.top === null && !this.closed) {
        c.top = this.ticks;
        this.fx.push([FX_TOP, c.id, this.tops.push(c.id)]);
        this.sit(c, this.seats++);
      }
    }
    for (const [i, back] of this.taken) if (k >= back) this.taken.delete(i);
    for (const [i, at] of this.deck.crumbs) if (k >= at + BISCUIT.gone) this.deck.crumbs.delete(i);
    if (this.deck.ropes.length && k > this.deck.ropes[0][3] + LASTS.rope) this.deck.ropes = this.deck.ropes.slice(1);
  }

  /** The round is over. Whoever won sits by the glass (somebody who has left may have had that seat). */
  close(): void {
    this.closed = true;
    const first = this.climbers.get(this.tops[0]);
    if (first) this.sit(first, 0);
  }

  /** At the top a cat sits down and looks at the glass: the first beside it, the rest in a line behind, and then in between. */
  private sit(c: Climber, seat: number): void {
    const top = this.deck.tower.ledges[this.deck.tower.goal];
    const { cat } = c;
    const back = seat ? 62 * (1 + ((seat - 1) % 5)) - [0, 31, 15][Math.floor((seat - 1) / 5) % 3] : 0;
    Object.assign(cat, { x: top.x + top.w - GLASS_IN - 62 - back, y: -top.h - PHYS.playerH, vx: 0, vy: 0, face: 1, grounded: true, platIdx: this.deck.tower.goal, last: this.deck.tower.goal, stun: this.deck.k + 100_000, safe: this.deck.k + 100_000, zoom: 0, loaf: 0, tuna: 0, toast: 0, item: 0 });
    cat.hits++;
  }

  /**
   * How much of a lift a cat is due: none until the last call, then all of it for the lowest, and for the rest by how far they
   * have still to go beside that one. The lowest is a person who is really climbing, not a bot, nor somebody who has wandered off.
   */
  private liftOf(c: Climber): number {
    if (!this.called || c.top !== null) return 0;
    let low = c.stood;
    for (const o of this.climbers.values()) if (o.top === null && !this.minds.has(o.id) && this.idleMs(o.id) < AWAY_MS) low = Math.min(low, o.stood);
    const { tower } = this.deck;
    const top = tower.ledges[tower.goal].h;
    return (top - c.stood) / (top - low);
  }

  private parcel(c: Climber): void {
    const { cat } = c;
    if (cat.item) return;
    const mid = middleOf(cat);
    const at = heightOf(cat) + PHYS.playerH / 2;
    const { parcels } = this.deck.tower;
    for (let i = 0; i < parcels.length; i++) {
      if (Math.abs(parcels[i].h - at) > 48 || Math.abs(parcels[i].x - mid) > 38 || this.taken.has(i)) continue;
      this.taken.set(i, this.deck.k + PARCEL_BACK);
      const all = [...this.climbers.values()];
      const above = all.filter((o) => o.stood > c.stood).length;
      cat.item = unwrap(all.length > 1 ? above / (all.length - 1) : ALONE, this.rng(), this.liftOf(c));
      c.tally.parcels++;
      this.fx.push([FX_GOT, c.id, cat.item]);
      return;
    }
  }

  snaps(away: (id: string) => boolean): CatSnap[] {
    const { k } = this.deck;
    const r1 = (v: number): number => Math.round(v * 10) / 10;
    return [...this.climbers.values()].map(({ id, cat, idle }) => {
      const on = (until: number, flag: number): number => (k < until ? flag : 0);
      const flags = (cat.face < 0 ? C_LEFT : 0) | (Math.abs(cat.vx) > 30 ? C_RUN : 0) | (away(id) ? C_AWAY : 0) | (cat.stun < k + 1000 ? on(cat.stun, C_STUN) : 0) | on(cat.soaked, C_SOAKED) | on(cat.zoom, C_ZOOM) | on(cat.tuna, C_TUNA) | on(cat.toast, C_TOAST) | on(cat.loaf, C_LOAF) | on(cat.pull, C_YARN) | on(cat.paw, C_PAW) | on(cat.inBox, C_BOX) | (idle > TICK_HZ * 2.5 ? C_NAP : 0);
      return [id, r1(cat.x), r1(cat.y), flags, cat.platIdx, cat.item];
    });
  }
  /** What has happened since this was last asked. */
  news(): Fx[] {
    const { fx } = this;
    this.fx = [];
    return fx;
  }

  /** How long (ms) a cat has been at the top. */
  topMs(id: string): number {
    return (this.ticks - (this.climbers.get(id)?.top ?? this.ticks)) * TICK_MS;
  }
  /** How long (ms) a cat has done nothing at all. */
  idleMs(id: string): number {
    return (this.climbers.get(id)?.idle ?? 0) * TICK_MS;
  }

  /** Those at the top in the order they got there, then by how high each of them is. */
  standings(): Standing[] {
    const place = (id: string): number => (this.tops.includes(id) ? this.tops.indexOf(id) : this.tops.length);
    return [...this.climbers.values()]
      .map(({ id, cat, best, top, tally }) => ({ id, h: Math.round(heightOf(cat)), best: Math.round(best), ms: top === null ? null : Math.round(top * TICK_MS), tally: { ...tally, naps: Math.round(tally.naps) } }))
      .sort((a, b) => place(a.id) - place(b.id) || b.h - a.h || b.best - a.best);
  }
}
