/** Who is at the table. The part of a party game's server that every game does the same way. */

import { pick, type Rng } from '../shared/rng.js';
import { sanitizeName } from '../shared/text.js';

export type { Rng };

export type Seated = {
  id: string;
  name: string;
  color: string;
  bot: boolean;
  /** Secret that lets a reconnecting client reclaim this seat. */
  token: string;
  connected: boolean;
  /** Joined mid-game or beyond the last seat: watching until the next game. */
  spectator: boolean;
  /**
   * Here only to watch (a TV in the room): never given a seat, in this game or the next, until
   * they ask for one. A watcher is always a `spectator` too, except in the one case `watch` names.
   */
  watcher: boolean;
};

/** This player (name compared without regard to case) hosts every game they are in. Names are unique per table. */
export const HOUSE_HOST = 'easye';

export abstract class Roster<P extends Seated> {
  /** Everyone at the table, in arrival order. */
  readonly players = new Map<string, P>();
  protected nextId = 1;

  protected constructor(
    protected readonly rng: Rng,
    /** Most players a game seats. */
    private readonly maxSeats: number,
    private readonly colors: readonly string[],
  ) {}

  abstract phase: string;
  /** End whatever is running and put everyone back in the lobby. */
  protected abstract toLobby(): void;

  removeBot(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    const bot = [...this.players.values()].reverse().find((p) => p.bot);
    if (bot) this.players.delete(bot.id);
  }

  /**
   * `HOUSE_HOST` whenever they are connected, even if someone else was hosting or they are only
   * watching. Otherwise the first connected human: seated players first, then anyone. Null when
   * nobody is here.
   */
  hostId(): string | null {
    const humans = [...this.players.values()].filter((p) => !p.bot && p.connected);
    const house = humans.find((p) => p.name.toLowerCase() === HOUSE_HOST);
    return (house ?? humans.find((p) => !p.spectator) ?? humans[0])?.id ?? null;
  }

  /** Back to the lobby after the finale. */
  again(by: string): void {
    if (this.phase === 'finale' && by === this.hostId()) this.toLobby();
  }

  /** Host bails out of a running game. */
  abort(by: string): void {
    if (this.phase !== 'lobby' && by === this.hostId()) this.toLobby();
  }

  humansConnected(): number {
    let n = 0;
    for (const p of this.players.values()) if (!p.bot && p.connected) n++;
    return n;
  }

  botCount(): number {
    let n = 0;
    for (const p of this.players.values()) if (p.bot) n++;
    return n;
  }

  /**
   * A screen chooses to only watch (`on`), or asks for a seat again. In the lobby either happens
   * at once. While a game is on, asking for a seat waits for the game's next deal (`promote`),
   * and giving one up is `unseat`'s business.
   */
  watch(id: string, on: boolean): void {
    const p = this.players.get(id);
    if (!p || p.bot || p.watcher === on) return;
    p.watcher = on;
    if (!on) {
      if (this.phase === 'lobby') p.spectator = this.participants().length >= this.maxSeats;
    } else if (!p.spectator) {
      if (this.phase === 'lobby') {
        p.spectator = true;
        this.promote();
      } else this.unseat(p);
    }
  }

  /**
   * A seated player turns watcher while a game is on. Left alone, they play this game out and
   * lose the seat at the next lobby (`reseat`). A game that can take a player out mid-game
   * sets `spectator` here and does so.
   */
  protected unseat(_p: P): void {}

  /** Is somebody who joins now (to play, or with `watch` to only watch) left without a seat? `open`: the game is taking players. */
  protected unseated(watch: boolean, open: boolean): boolean {
    return watch || !open || this.participants().length >= this.maxSeats;
  }

  /** In a full lobby a human who came to play beats a bot to a seat. */
  protected bumpBot(watch: boolean): void {
    if (watch || this.phase !== 'lobby' || this.participants().length < this.maxSeats) return;
    const bot = [...this.players.values()].reverse().find((p) => p.bot);
    if (bot) this.players.delete(bot.id);
  }

  /** Free seats go to whoever has waited longest for one. Watchers are not waiting. */
  protected promote(): void {
    let n = this.participants().length;
    for (const p of this.players.values()) {
      if (n >= this.maxSeats) break;
      if (p.spectator && !p.watcher) {
        p.spectator = false;
        n++;
      }
    }
  }

  /** A new lobby: seats in arrival order, none for a watcher. */
  protected reseat(): void {
    let n = 0;
    for (const p of this.players.values()) p.spectator = p.watcher || ++n > this.maxSeats;
  }

  protected participants(): P[] {
    return [...this.players.values()].filter((p) => !p.spectator);
  }

  /** May the host add a bot right now? */
  protected canAddBot(by: string): boolean {
    return this.phase === 'lobby' && by === this.hostId() && this.participants().length < this.maxSeats;
  }

  /** A bot name nobody at the table has, or `fallback` (made unique) when all are taken. */
  protected botName(names: readonly string[], fallback: string): string {
    const taken = new Set([...this.players.values()].map((p) => p.name));
    const free = names.filter((n) => !taken.has(n));
    return this.uniqueName(free.length ? pick(this.rng, free) : fallback);
  }

  /**
   * A player picks a new name, at any point in a game. It is cleaned and made unique like a
   * name given on joining; an empty one is refused. True when the name changed.
   */
  rename(id: string, rawName: unknown): boolean {
    const p = this.players.get(id);
    const wanted = sanitizeName(rawName);
    if (!p || p.bot || !wanted) return false;
    const name = this.uniqueName(wanted, id);
    if (name === p.name) return false;
    p.name = name;
    return true;
  }

  /** `base`, or `base 2`, `base 3`… when somebody other than `except` already has it. */
  protected uniqueName(base: string, except?: string): string {
    const taken = new Set([...this.players.values()].filter((p) => p.id !== except).map((p) => p.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let i = 2; ; i++) {
      const candidate = `${base.slice(0, 13)} ${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  protected freeColor(): string {
    const used = new Set([...this.players.values()].map((p) => p.color));
    return this.colors.find((c) => !used.has(c)) ?? this.colors[this.players.size % this.colors.length];
  }
}

export function shuffle<T>(list: T[], rng: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
