/**
 * What the players did, one plain line each, for the server's stdout:
 *
 *   STAT join name="Ian" players=1 bots=0 phase=lobby
 *   STAT end game=7 took=3m41s rounds=4 winner="Sam"
 *
 * The launcher (`main/server/src/all.ts`) puts the game's name in front, so in the container every
 * game's lines are in the one log: `podman logs tggame | grep STAT`.
 *
 * `PeopleLog` tells who comes and goes, by looking at the table; `GameLog` is told by the game
 * when a game starts, a round ends and a game ends. Neither prints until it is given a sink, which
 * only a real server does: a test's game is silent.
 */

export type Sink = (line: string) => void;

export const toStdout: Sink = (line) => console.log(line);

/**
 * What a line says. A string is printed as it is, so words a player typed go through `quoted` (or
 * `GameLog.name`) first. A number is rounded, true and false are yes and no, undefined is left out.
 */
export type Fields = Record<string, string | number | boolean | undefined>;

/** Quotes and escapes whatever could break out of its field. */
export const quoted = (text: string): string => JSON.stringify(text);

/** 221000 → "3m41s". */
export function took(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
}

export function statLine(event: string, fields: Fields): string {
  let line = `STAT ${event}`;
  for (const [key, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    line += ` ${key}=${typeof v === 'number' ? Math.round(v) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : v}`;
  }
  return line;
}

/** Each one's place in an already sorted list: whoever has the same `key` as the one before shares it. */
export function places<T>(sorted: readonly T[], key: (x: T) => string | number): number[] {
  const out: number[] = [];
  sorted.forEach((x, i) => out.push(i > 0 && key(sorted[i - 1]) === key(x) ? out[i - 1] : i + 1));
  return out;
}

type Named = { id: string; name: string; bot: boolean };

/** One player at the end of a game: `place` where the game has places, and what they did. */
export type PlayerRow = { id: string; place?: number; stats: Fields };

/** The games of one table, from start to end. */
export class GameLog {
  sink: Sink | null = null;
  private no = 0;
  private rounds = 0;
  private startedAt = 0;
  private stoppedAt = 0;
  private running = false;
  /** Everyone seen this game, so somebody who has left since still has a name. */
  private readonly seen = new Map<string, Named>();

  constructor(
    private readonly players: () => Iterable<Named>,
    private readonly now: () => number = Date.now,
  ) {}

  /** A game starts, with these playing. */
  start(playing: Iterable<Named>): void {
    this.abort();
    this.running = true;
    this.no++;
    this.rounds = 0;
    this.startedAt = this.now();
    this.stoppedAt = 0;
    this.seen.clear();
    this.look();
    const all = [...playing];
    const list = (bots: boolean): string => quoted(all.filter((p) => p.bot === bots).map((p) => p.name).join(','));
    this.put('start', { game: this.no, players: list(false), bots: list(true) });
  }

  /** A round is over, with how it went. */
  round(fields: Fields): void {
    if (!this.running) return;
    this.look();
    this.put('round', { game: this.no, no: ++this.rounds, ...fields });
  }

  /** The play is over though the result is not in yet (`end` follows): the time it took stops here. */
  stop(): void {
    this.stoppedAt = this.now();
  }

  /** The game was played out: how it went, then a line for each player. Does nothing when none is on. */
  end(fields: Fields, rows: readonly PlayerRow[]): void {
    if (!this.running) return;
    this.running = false;
    this.look();
    this.put('end', { game: this.no, took: this.took(), rounds: this.rounds || undefined, ...fields });
    for (const { id, place, stats } of rows) {
      this.put('player', { game: this.no, place, name: this.name(id), bot: this.seen.get(id)?.bot || undefined, ...stats });
    }
  }

  /** Back in the lobby. If a game was still on, it was stopped early. */
  abort(): void {
    if (!this.running) return;
    this.running = false;
    this.put('abort', { game: this.no, took: this.took() });
  }

  /** A player's name, ready for a line; `none` for nobody. */
  name(id: string | null | undefined): string {
    if (!id) return 'none';
    if (!this.seen.has(id)) this.look();
    return quoted(this.seen.get(id)?.name ?? '?');
  }

  /** Several names in one field; `none` for nobody. */
  names(ids: readonly string[]): string {
    if (!ids.length) return 'none';
    this.look();
    return quoted(ids.map((id) => this.seen.get(id)?.name ?? '?').join(','));
  }

  /** Names with a number each, in one field: "Ian:3,Sam:1". */
  tally(of: readonly (readonly [id: string, n: number])[]): string {
    this.look();
    return of.length ? quoted(of.map(([id, n]) => `${this.seen.get(id)?.name ?? '?'}:${Math.round(n)}`).join(',')) : 'none';
  }

  private took(): string {
    return took((this.stoppedAt || this.now()) - this.startedAt);
  }

  private look(): void {
    for (const p of this.players()) this.seen.set(p.id, { id: p.id, name: p.name, bot: p.bot });
  }

  private put(event: string, fields: Fields): void {
    this.sink?.(statLine(event, fields));
  }
}

/** Somebody at the table, as `PeopleLog` sees them. */
export type Person = Named & { connected: boolean; watcher: boolean };

/**
 * Who comes, goes, drops off and changes their name. It compares the table with how it was the
 * last time it looked, so no game has to say: `check` after anything that may have changed it.
 * Bots are counted, never named.
 */
export class PeopleLog {
  private known = new Map<string, Person & { since: number }>();

  constructor(
    private readonly people: () => Iterable<Person>,
    private readonly phase: () => string,
    private readonly sink: Sink = toStdout,
    private readonly now: () => number = Date.now,
  ) {}

  check(): void {
    const here = new Map<string, Person>();
    let players = 0;
    let bots = 0;
    for (const p of this.people()) {
      if (p.bot) bots++;
      else {
        here.set(p.id, p);
        if (!p.watcher) players++;
      }
    }
    const put = (event: string, fields: Fields): void => this.sink(statLine(event, fields));
    for (const [id, was] of this.known) {
      if (here.has(id)) continue;
      this.known.delete(id);
      put('leave', { name: quoted(was.name), stayed: took(this.now() - was.since), players, bots });
    }
    for (const [id, p] of here) {
      const was = this.known.get(id);
      if (was && was.name !== p.name) put('rename', { from: quoted(was.name), to: quoted(p.name) });
      const name = quoted(p.name);
      if (!was || was.watcher !== p.watcher) put(p.watcher ? 'watch' : 'join', { name, players, bots, phase: this.phase() });
      if ((was?.connected ?? true) !== p.connected) put(p.connected ? 'back' : 'lost', { name, phase: this.phase() });
      // a copy: the table changes its players in place
      if (!was) this.known.set(id, { id, name: p.name, bot: false, connected: p.connected, watcher: p.watcher, since: this.now() });
      else [was.name, was.connected, was.watcher] = [p.name, p.connected, p.watcher];
    }
  }

  /** Look once a second too: a seat can also be given up by the game itself, with no message and no close. */
  watch(): void {
    setInterval(() => this.check(), 1000);
  }
}
