/**
 * Who is in a platformer's round, and when: seats and their tokens, bots, names, the lobby's
 * auto-start, the line of stamped commands each human has waiting, and the fixed-tick clock.
 * The game extends this with its rules. What runs every tick (`runTick`, doing the stamped
 * commands that are due, the simulation) is the game's own.
 */
import { randomBytes } from 'node:crypto';
import { botName, freeColor, uniqueName, HOUSE_HOST } from '../../shared/names.js';
import { MAX_CATCH_UP_MS, TICK_MS } from '../../shared/loop.js';
import type { Rng } from '../../shared/rng.js';
import { sanitizeName } from '../../shared/text.js';
import { GameLog } from '../../server/stats.js';
import { enqueue, newLine, told, due, type Line } from '../../server/stamped.js';
import type { Stamp } from '../../shared/stamp.js';
import { NO_INPUT, applyInput, type MoveState } from '../sim.js';
import type { SelfCore } from '../protocol.js';
import type { Phase } from '../types.js';

/** How long a body is kept for a player whose connection dropped mid-round. */
export const SEAT_HOLD_MS = 20_000;
export { MAX_LEAD_TICKS, MAX_QUEUED, type Line, type Queued } from '../../server/stamped.js';

export type TablePlayer = Pick<MoveState, 'input' | 'prevJump' | 'jumpBufferMs'> & {
  id: string;
  name: string;
  color: string;
  bot: boolean;
  life: 'alive' | 'respawning' | 'out' | 'waiting';
};

export type TableWorld<P> = { t: number; phase: Phase; players: Map<string, P>; rng: Rng };

export type TableRules = {
  /** Most bodies in a round, bots included. */
  capacity: number;
  /** The lobby arms its auto-start with this many in it… */
  fallbackStartPlayers: number;
  /** …starts at once with this many… */
  quickStartPlayers: number;
  /** …and otherwise after this long. */
  fallbackWaitMs: number;
  /** Set, the lobby never counts itself down: the host alone starts each round (`hostId`). */
  hostStarts?: boolean;
};

export type JoinedSeat = { id: string; name: string; color: string; token: string; resumed: boolean };

export abstract class Table<P extends TablePlayer, A> {
  protected readonly lines = new Map<string, Line<A>>();
  /** Each human's seat token, by player id: a dropped player gets their body back with it. */
  protected readonly tokens = new Map<string, string>();
  /** Humans whose socket dropped mid-round, and the sim ms their seat is given up at. */
  protected readonly gone = new Map<string, number>();

  /** Told when a round starts and ends: the server prints it. */
  readonly log = new GameLog(() => this.w.players.values());

  abstract readonly w: TableWorld<P>;
  tick = 0;
  protected fallbackSince: number | null = null;
  /** How many started the round being played. */
  protected startCount = 0;
  private acc = 0;
  private idSeq = 1;

  protected constructor(
    private readonly rules: TableRules,
    private readonly colors: readonly string[],
    private readonly botNames: readonly string[],
  ) {}

  /** A new body. A bot's comes with its brain. */
  protected abstract makePlayer(id: string, name: string, color: string, bot: boolean): P;
  protected abstract placeAtSpawn(p: P, i: number): void;
  protected abstract resetToLobby(): void;
  /** lobby → starting. */
  protected abstract beginCountdown(): void;
  /** One fixed tick of everything. */
  protected abstract runTick(): void;
  /** Take a player out for good. The game does what its rules need, then calls `vacate`. */
  abstract leave(id: string): void;

  get phase(): Phase {
    return this.w.phase;
  }

  get players(): Map<string, P> {
    return this.w.players;
  }

  get simTimeMs(): number {
    return this.w.t;
  }

  humanCount(): number {
    let n = 0;
    for (const p of this.w.players.values()) if (!p.bot) n++;
    return n;
  }

  botCount(): number {
    return this.w.players.size - this.humanCount();
  }

  /**
   * Who starts the round: the house host (EasyE) when they are at the table, else the first human
   * seated. Null when no human is here. Bots are never the host.
   */
  hostId(): string | null {
    const humans = [...this.w.players.values()].filter((p) => !p.bot);
    const house = humans.find((p) => p.name.toLowerCase() === HOUSE_HOST);
    return (house ?? humans[0])?.id ?? null;
  }

  // ------------------------------------------------------------ roster

  /** Add a human. Returns null when the round is full of humans. */
  join(name?: string, token?: string): JoinedSeat | null {
    if (token) {
      // back after a dropped connection: the same body, as the round left it
      for (const [id, held] of this.tokens) {
        const p = this.w.players.get(id);
        if (held !== token || !p) continue;
        this.gone.delete(id);
        return { id, name: p.name, color: p.color, token, resumed: true };
      }
    }
    if (this.w.players.size >= this.rules.capacity) {
      // humans take priority over bots
      if (!this.removeBot()) return null;
    }
    const p = this.addPlayer(uniqueName(this.w.players.values(), sanitizeName(name) || `Player ${this.idSeq}`), false);
    this.endPracticeIfJoined();
    const seat = randomBytes(16).toString('hex');
    this.tokens.set(p.id, seat);
    return { id: p.id, name: p.name, color: p.color, token: seat, resumed: false };
  }

  /**
   * The socket closed. Mid-round the body is kept, standing idle, for `SEAT_HOLD_MS` in case the
   * player comes back (a dropped connection must not cost the round); otherwise they simply leave.
   */
  disconnect(id: string): void {
    const p = this.w.players.get(id);
    if (!p) return;
    if (p.bot || this.w.phase === 'lobby' || p.life === 'waiting') return this.leave(id);
    this.gone.set(id, this.w.t + SEAT_HOLD_MS);
    applyInput(p, NO_INPUT);
    const line = this.lines.get(id);
    if (line) line.queue.length = 0;
  }

  /** Is this player's connection down, their body kept for them? */
  isGone(id: string): boolean {
    return this.gone.has(id);
  }

  /** Give up the seats whose players did not come back in time (or at all, once the round is over). */
  protected releaseGone(): void {
    for (const [id, at] of this.gone) if (this.w.t >= at || this.w.phase === 'lobby') this.leave(id);
  }

  addBot(): P | null {
    if (this.w.players.size >= this.rules.capacity || this.humanCount() === 0) return null;
    const p = this.addPlayer(botName(this.w.players.values(), this.botNames, 'Bot', this.w.rng), true);
    this.endPracticeIfJoined();
    return p;
  }

  /** Remove the most recently added bot. */
  removeBot(): boolean {
    const bots = [...this.w.players.values()].filter((p) => p.bot);
    const last = bots[bots.length - 1];
    if (!last) return false;
    this.leave(last.id);
    return true;
  }

  /** A solo practice round restarts with company as soon as someone joins. */
  private endPracticeIfJoined(): void {
    if (this.w.phase === 'playing' && this.startCount < 2) {
      this.resetToLobby();
      this.beginCountdown();
    }
  }

  private addPlayer(name: string, bot: boolean): P {
    const id = `${bot ? 'b' : 'p'}${this.idSeq++}`;
    const p = this.makePlayer(id, name, freeColor(this.w.players.values(), this.colors), bot);
    this.w.players.set(id, p);
    const phase = this.w.phase;
    if (phase === 'playing' || phase === 'ended') {
      p.life = 'waiting'; // watch this round, play the next
    } else if (phase === 'starting') {
      this.placeAtSpawn(p, this.w.players.size - 1);
    }
    return p;
  }

  /** A human picks a new name. Returns it as it ended up (made unique), or null when nothing changed. */
  rename(id: string, name?: string): string | null {
    const p = this.w.players.get(id);
    const wanted = sanitizeName(name);
    if (!p || p.bot || !wanted) return null;
    const next = uniqueName(this.w.players.values(), wanted, id);
    if (next === p.name) return null;
    p.name = next;
    return next;
  }

  /**
   * Forget a player: body, commands, seat. With no human left the bots go too and the table idles
   * in the lobby; true then, and the game has nothing more to settle.
   */
  protected vacate(id: string): boolean {
    this.w.players.delete(id);
    this.lines.delete(id);
    this.tokens.delete(id);
    this.gone.delete(id);
    if (this.humanCount() > 0) return false;
    // nobody left to play with: clear the bots and idle in the lobby
    for (const q of [...this.w.players.values()]) this.w.players.delete(q.id);
    this.lines.clear();
    this.tokens.clear();
    this.gone.clear();
    this.resetToLobby();
    this.fallbackSince = null;
    return true;
  }

  // ------------------------------------------------------------ commands

  /** Put a stamped command in its player's line, for the tick it names. */
  protected enqueue(id: string, stamp: Stamp, act: A): void {
    let line = this.lines.get(id);
    if (!line) this.lines.set(id, (line = newLine()));
    enqueue(line, this.tick, stamp, act);
  }

  /**
   * Do every line's commands that are due by now, oldest first. A line whose player is gone is
   * still drained (and acked): its commands simply have nobody to run them.
   */
  protected runDue(apply: (p: P, act: A) => void): void {
    for (const [id, line] of this.lines) {
      const p = this.w.players.get(id);
      for (const q of due(line, this.tick)) if (p) apply(p, q.act);
    }
  }

  /**
   * A player's private state for their own client: everything `MoveState` carries (the fields the
   * prediction reads), the command line's ack and slack, the sim clock — and whatever `extra`
   * holds that only this game's step reads. Listed field by field on purpose: `SelfCore` is the
   * contract, and TypeScript fails here when a `MoveState` field is added and not sent.
   */
  protected selfStateOf<M extends MoveState & Pick<TablePlayer, 'id'>, E extends Record<string, unknown> = Record<string, never>>(
    p: M,
    extra?: E,
  ): SelfCore & E {
    return {
      ...told(this.lines.get(p.id)),
      t: this.w.t,
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      face: p.face,
      grounded: p.grounded,
      platIdx: p.platIdx,
      coyoteMs: p.coyoteMs,
      jumpBufferMs: p.jumpBufferMs,
      prevJump: p.prevJump,
      cuttable: p.cuttable,
      airJumpsLeft: p.airJumpsLeft,
      dropFrom: p.dropFrom,
      dropUntil: p.dropUntil,
      prevBottom: p.prevBottom,
      launchUntil: p.launchUntil,
      boostUntil: p.boostUntil,
      input: p.input,
      ...extra,
    } as SelfCore & E;
  }

  /**
   * Force a fresh round right now (lobby START / restart button), `by` the player who asked.
   * Mid-match it only works when you're the only human, so nobody can wipe a shared round;
   * with `hostStarts` only the host may start at all.
   */
  restart(by?: string): void {
    const humans = this.humanCount();
    if (humans === 0) return;
    if (this.rules.hostStarts && by !== this.hostId()) return;
    if (this.w.phase === 'playing' && humans > 1) return;
    this.resetToLobby();
    this.beginCountdown();
  }

  // ------------------------------------------------------------ time

  /** Advance real time; the sim runs as many fixed ticks as fit. */
  step(dtMs: number): void {
    this.acc += Math.min(dtMs, MAX_CATCH_UP_MS);
    while (this.acc >= TICK_MS - 1e-6) {
      this.acc -= TICK_MS;
      this.runTick();
    }
  }

  protected tickLobby(): void {
    if (this.rules.hostStarts) return; // the host starts this table's rounds, not the clock
    const count = this.w.players.size;
    if (count < this.rules.fallbackStartPlayers) {
      this.fallbackSince = null;
      return;
    }
    if (this.fallbackSince === null) this.fallbackSince = this.w.t;
    if (this.humanCount() === 0) return;
    const quick = count >= this.rules.quickStartPlayers;
    const waited = this.w.t - this.fallbackSince >= this.rules.fallbackWaitMs;
    if (quick || waited) this.beginCountdown();
  }

  /** ms until the lobby auto-starts, or null if it isn't armed (never, with `hostStarts`). */
  autoStartMs(): number | null {
    if (this.rules.hostStarts) return null;
    if (this.w.phase !== 'lobby' || this.fallbackSince === null || this.humanCount() === 0) return null;
    if (this.w.players.size >= this.rules.quickStartPlayers) return 0;
    return Math.max(0, Math.round(this.rules.fallbackWaitMs - (this.w.t - this.fallbackSince)));
  }
}
