/** One round's climb: the tower, and everybody's cat. Pure: no clock but the tick, no chance but what it is given. */
import type { Rng } from '@tggame/base/shared/rng';
import { climb, newPlan, type Plan } from '../../shared/src/climb.js';
import { BOT_DAWDLE_MS, BOT_THINK_TICKS, CLIMB, TICK_MS } from '../../shared/src/constants.js';
import { applyCmd, bitsOf, heightOf, newCat, stepCat, type Cat, type Cmd } from '../../shared/src/sim.js';
import { C_AWAY, C_LEFT, C_RUN, type CatSnap, type Standing } from '../../shared/src/types.js';
import { newDeck, setDeck, startX, type Deck, type Tower } from '../../shared/src/tower.js';

type Climber = { id: string; cat: Cat; best: number; falls: number; /** How high it last stood. */ stood: number };
type Mind = { plan: Plan; /** Sitting about until this tick, on this ledge. */ until: number; on: number };

export class World {
  readonly deck: Deck;
  readonly climbers = new Map<string, Climber>();
  /** The first to the top, and the ticks it took. */
  winner: string | null = null;
  ticks = 0;
  private readonly minds = new Map<string, Mind>();
  private started = 0;

  constructor(tower: Tower, ids: string[], private readonly rng: Rng) {
    this.deck = newDeck(tower);
    for (const id of ids) this.add(id);
  }

  /** A cat on the ground: at the start, or whenever somebody turns up. */
  add(id: string): void {
    if (!this.climbers.has(id)) this.climbers.set(id, { id, cat: newCat(startX(this.started++)), best: 0, falls: 0, stood: 0 });
  }
  remove(id: string): void {
    this.climbers.delete(id);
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
    if (c) applyCmd(this.deck, c.cat, cmd, live);
  }

  /** A bot climbs as well as anybody, but it is a cat: it stops on every ledge to think about something else. */
  think(id: string): void {
    const c = this.climbers.get(id);
    if (!c || (this.deck.k + c.id.length) % BOT_THINK_TICKS) return;
    let m = this.minds.get(id);
    if (!m) this.minds.set(id, (m = { plan: newPlan(), until: 0, on: -1 }));
    const { cat } = c;
    if (cat.grounded && cat.platIdx !== m.on) {
      m.on = cat.platIdx;
      m.until = this.deck.k + (BOT_DAWDLE_MS[0] + this.rng() * (BOT_DAWDLE_MS[1] - BOT_DAWDLE_MS[0])) / TICK_MS;
    }
    const idle = cat.grounded && this.deck.k < m.until;
    applyCmd(this.deck, cat, { k: 'in', b: idle ? 0 : bitsOf(climb(this.deck, cat, m.plan)) }, true);
  }

  /** Everybody goes a tick. */
  step(): void {
    this.ticks++;
    const { tower } = this.deck;
    for (const c of this.climbers.values()) {
      stepCat(this.deck, c.cat);
      const h = heightOf(c.cat);
      c.best = Math.max(c.best, h);
      if (!c.cat.grounded) continue;
      if (c.stood - h > CLIMB.fallH) c.falls++;
      c.stood = h;
      if (c.cat.platIdx === tower.goal && !this.winner) this.winner = c.id;
    }
  }

  snaps(away: (id: string) => boolean): CatSnap[] {
    const r1 = (v: number): number => Math.round(v * 10) / 10;
    return [...this.climbers.values()].map(({ id, cat }) => [id, r1(cat.x), r1(cat.y), (cat.face < 0 ? C_LEFT : 0) | (Math.abs(cat.vx) > 30 ? C_RUN : 0) | (away(id) ? C_AWAY : 0), cat.platIdx]);
  }

  /** The winner first, then by how high each of them is. */
  standings(): Standing[] {
    return [...this.climbers.values()]
      .map(({ id, cat, best, falls }) => ({ id, h: Math.round(heightOf(cat)), best: Math.round(best), falls }))
      .sort((a, b) => Number(b.id === this.winner) - Number(a.id === this.winner) || b.h - a.h || b.best - a.best);
  }
}
