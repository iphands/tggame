/**
 * The whole game as a pure state machine: no sockets, no timers, no clock of
 * its own. `index.ts` feeds it player actions and the current time, and asks
 * it what each player is allowed to see.
 */
import {
  BETWEEN_MS,
  BOT_EUREKA,
  BOT_GUESS_MS,
  CHAT_BURST,
  CHAT_GAP_MS,
  GUESS_FAIR_CAP_MS,
  CHAT_KEEP,
  DEFAULT_ROUNDS,
  DRAWER_GRACE_MS,
  DRAW_LIMITS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  ROUND_MS,
  ROUND_OPTIONS,
} from '../../shared/src/constants.js';
import { givesAway, hasInk, sameWord, sanitizeChat, sanitizeStroke } from '../../shared/src/drawing.js';
import { awardAt, hintAt } from '../../shared/src/round.js';
import { WORDS } from '../../shared/src/words.js';
import type { InkEvent } from '../../shared/src/protocol.js';
import type { ChatLine, Drawing, Phase, PlayerView, ResultView, Settings, StateView, Task } from '../../shared/src/types.js';
import { Roster, seatView, shuffle, type Joined, type Seated } from '@tggame/base/party/roster';
import { BOT_NAMES, botGuess, type Rng } from './bots.js';
import { places, quoted } from '@tggame/base/server/stats';
import { randRange } from '@tggame/base/shared/rng';

/** Players plus spectators a server will hold on to. */
const MAX_PEOPLE = 40;

type Player = Seated & {
  score: number;
  /** When the connection went away (only meaningful while `connected` is false). */
  goneAt: number;
  /** When their chat lines so far are paid for, at one per `CHAT_GAP_MS` (see `chat`). */
  chatPaidAt: number;
};

/** A chat line plus who may read it (everyone when `only` is absent). */
type StoredLine = ChatLine & { only?: string[] };

export type JoinResult = Joined | 'full' | 'booted';

export class Game extends Roster<Player> {
  phase: Phase = 'lobby';
  /** Bumped each time a game starts. */
  gameNo = 0;
  settings: Settings = { rounds: DEFAULT_ROUNDS, hints: true };
  /** 1-based round number; a pass does not advance it. */
  round = 0;
  /** Bumped every time a drawer gets a word. Never reset, so it identifies a canvas. */
  turnNo = 0;
  drawerId: string | null = null;
  /** The canvas of the current turn. */
  strokes: Drawing = [];

  private word = '';
  private startedAt = 0;
  private points = 0;
  private result: ResultView | null = null;
  private betweenUntil = 0;
  private deck: string[] = [];
  /** Who draws next when the drawer was removed before their turn ended. */
  private heir: string | null = null;
  /** Target id → ids of the players who want them gone. */
  private boots = new Map<string, Set<string>>();
  /** Seat tokens that were voted out; they do not get back in until the table is cleared. */
  private banned = new Set<string>();
  private lines: StoredLine[] = [];
  private seq = 0;
  private ink: InkEvent[] = [];
  private kicked: string[] = [];
  private resync = false;
  /** Per bot: when it speaks next, and when (if ever) it works the answer out this turn. */
  private plans = new Map<string, { nextAt: number; eurekaAt: number | null }>();
  /** The time of the last action or tick; views are computed as of this moment. */
  private clock = 0;
  /** Each human's round trip to the server in ms, capped. */
  private lag = new Map<string, number>();
  /** The earliest correct guess so far, not yet declared the winner (see `settleGuess`). */
  private claim: { id: string; at: number } | null = null;

  constructor(rng: Rng = Math.random) {
    super(rng, MAX_PLAYERS, PLAYER_COLORS);
  }

  // ---- joining and leaving

  join(rawName: unknown, token: string | undefined, now: number, watch = false): JoinResult {
    this.tick(now);
    if (token && this.banned.has(token)) return 'booted';
    const back = this.resume(token, watch);
    if (back) return back;
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // mid-game arrivals sit straight down while there is a free seat
    const player: Player = { ...this.newSeat(rawName, 'Doodler', true, watch), score: 0, goneAt: 0, chatPaidAt: 0 };
    this.players.set(player.id, player);
    this.info(`${player.name} ${player.spectator ? 'is watching' : 'sat down'}.`);
    return { id: player.id, token: player.token, resumed: false };
  }

  /** Socket closed. A seat in a running game is kept for a reconnect. */
  drop(id: string, now: number): void {
    this.tick(now);
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || p.spectator) this.remove(id, now);
    else {
      p.connected = false;
      p.goneAt = now;
    }
  }

  /** The player chose to go: the seat is given up for good. */
  leave(id: string, now: number): void {
    this.tick(now);
    const p = this.players.get(id);
    if (!p) return;
    this.info(`${p.name} left.`);
    this.remove(id, now);
    this.carryVotes(now);
  }

  addBot(by: string): void {
    if (!this.canAddBot(by)) return;
    const bot: Player = { ...this.botSeat(BOT_NAMES, 'Guessbot'), score: 0, goneAt: 0, chatPaidAt: 0 };
    this.players.set(bot.id, bot);
  }

  // ---- game flow

  configure(by: string, rounds?: number, hints?: boolean): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (rounds !== undefined && (ROUND_OPTIONS as readonly number[]).includes(rounds)) this.settings.rounds = rounds;
    if (hints !== undefined) this.settings.hints = hints;
  }

  start(by: string, now: number): void {
    this.tick(now);
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (this.participants().length < MIN_PLAYERS) return;
    const first = this.nextDrawer(null);
    if (!first) return;
    this.gameNo++;
    for (const p of this.players.values()) p.score = 0;
    this.deck = [];
    this.boots.clear();
    this.round = 1;
    this.info(`Game on: ${this.settings.rounds} rounds.`);
    this.beginTurn(first, now);
    this.log.start(this.participants());
  }

  /** The drawer swaps their word for a fresh one, handing the pen on. The round number stays. */
  pass(id: string, now: number): void {
    this.tick(now);
    if (this.phase !== 'draw' || id !== this.drawerId) return;
    this.settleGuess(now, true); // somebody has it already: that round is won, not passed on
    if (this.phase !== 'draw') return;
    const next = this.nextDrawer(id);
    if (!next) return;
    this.info(`${this.nameOf(id)} passed on “${this.word}”.`);
    this.beginTurn(next, now);
  }

  /** Nobody is left: clear the table (bots and bans included) so the next visitor finds an open lobby. */
  reset(): void {
    this.players.clear();
    this.banned.clear();
    this.lines = [];
    this.toLobby();
  }

  /** Advance the clock: time-outs, the pause between rounds, absent drawers, bots. */
  tick(now: number): void {
    this.clock = now;
    this.carryVotes(now);
    if (this.phase === 'between') {
      if (now < this.betweenUntil) return;
      if (this.round >= this.settings.rounds) return this.finish();
      const next = this.nextDrawer(this.drawerId);
      if (!next || this.participants().length < 2) return this.finish();
      this.round++;
      this.beginTurn(next, now);
      return;
    }
    if (this.phase !== 'draw') return;
    const elapsed = now - this.startedAt;
    // a guess sent before the time ran out may still be on its way from the slowest line
    const over = elapsed >= ROUND_MS + this.guessWait();
    this.settleGuess(now, over);
    if (this.phase !== 'draw') return;
    if (over) {
      this.info(`Time's up! It was “${this.word}”.`);
      this.endRound(null, 0, now);
      return;
    }
    if (elapsed >= ROUND_MS) return; // time is up: only waiting for that
    const drawer = this.players.get(this.drawerId!);
    if (drawer && !drawer.connected && !this.claim && now - drawer.goneAt >= DRAWER_GRACE_MS) {
      const next = this.nextDrawer(drawer.id);
      // only worth passing to somebody who is actually here
      if (next && next !== drawer.id && this.players.get(next)!.connected) {
        this.info(`${drawer.name} wandered off. It was “${this.word}”.`);
        this.beginTurn(next, now);
        return;
      }
    }
    if (this.humansConnected() === 0) return; // nobody to play for
    for (const [id, plan] of this.plans) {
      if (plan.eurekaAt !== null && now >= plan.eurekaAt && hasInk(this.strokes)) {
        this.say(id, this.word, undefined, now);
        return; // the round is over
      }
      if (now >= plan.nextAt) {
        plan.nextAt = now + randRange(this.rng, BOT_GUESS_MS.min, BOT_GUESS_MS.max);
        const guess = botGuess(this.rng);
        if (!sameWord(guess, this.word)) this.say(id, guess, undefined, now);
      }
    }
  }

  // ---- the canvas (drawer only)

  /** Append points to stroke `i`: the last stroke, or a new one right after it. */
  inkAdd(id: string, i: number, c: number, w: number, p: unknown, f?: 1): void {
    if (this.phase !== 'draw' || id !== this.drawerId) return;
    const s = sanitizeStroke({ c, w, p, f });
    const n = s ? s.p.length / 2 : 0;
    const last = this.strokes[this.strokes.length - 1];
    if (!s || this.points + n > DRAW_LIMITS.maxPoints) return this.outOfSync();
    if (s.f && this.strokes.filter((k) => k.f).length >= DRAW_LIMITS.maxFills) return this.outOfSync();
    if (i === this.strokes.length && i < DRAW_LIMITS.maxStrokes) {
      // the stored stroke keeps growing; the event must not grow with it
      this.strokes.push({ ...s, p: s.p.slice() });
    } else if (last && !last.f && !s.f && i === this.strokes.length - 1 && last.p.length / 2 + n <= DRAW_LIMITS.maxPointsPerStroke) {
      for (const v of s.p) last.p.push(v);
    } else {
      return this.outOfSync();
    }
    this.points += n;
    const stroke = this.strokes[i];
    this.ink.push({ type: 'ink', turn: this.turnNo, i, c: stroke.c, w: stroke.w, p: s.p, ...(s.f ? { f: 1 as const } : {}) });
  }

  inkUndo(id: string): void {
    if (this.phase !== 'draw' || id !== this.drawerId) return;
    const s = this.strokes.pop();
    if (!s) return;
    this.points -= s.p.length / 2;
    this.ink.push({ type: 'undo', turn: this.turnNo });
  }

  inkClear(id: string): void {
    if (this.phase !== 'draw' || id !== this.drawerId || !this.strokes.length) return;
    this.strokes = [];
    this.points = 0;
    this.ink.push({ type: 'clear', turn: this.turnNo });
  }

  /** Canvas changes since the last call, for everyone but the drawer (who made them). */
  takeInk(): InkEvent[] {
    const out = this.ink;
    this.ink = [];
    return out;
  }

  /** True once after the drawer sent ink that did not fit: they need the canvas sent again. */
  takeResync(): boolean {
    const r = this.resync;
    this.resync = false;
    return r;
  }

  // ---- chat, guesses, whispers

  /** One line from a player. During a round a seated non-drawer's line is a guess first and chat second. */
  chat(id: string, rawText: unknown, to: string | undefined, now: number): void {
    this.tick(now);
    const p = this.players.get(id);
    const text = sanitizeChat(rawText);
    if (!p || !text) return;
    const paid = Math.max(p.chatPaidAt, now);
    if (paid - now >= CHAT_BURST * CHAT_GAP_MS) return; // a flood, not a bunch
    p.chatPaidAt = paid + CHAT_GAP_MS;
    this.say(id, text, to, now);
  }

  /** A player's round trip to the server, so their guess can be judged by when it was sent. */
  notePing(id: string, rttMs: number): void {
    if (Number.isFinite(rttMs) && rttMs >= 0) this.lag.set(id, Math.min(GUESS_FAIR_CAP_MS, rttMs));
  }

  /** When the held guess will be settled if nothing earlier turns up; null if none is held. */
  guessDueAt(): number | null {
    return this.claim && this.phase === 'draw' ? this.claim.at + this.guessWait() : null;
  }

  /** The slowest line among those who could still turn out to have guessed first. */
  private guessWait(): number {
    let wait = 0;
    for (const q of this.players.values()) {
      if (q.bot || !q.connected || q.spectator || q.id === this.drawerId || q.id === this.claim?.id) continue;
      wait = Math.max(wait, this.lag.get(q.id) ?? 0);
    }
    return wait;
  }

  /**
   * Declare the held guess the winner once nobody on a slower line could still have been first
   * (word of theirs would have arrived by now), or at once with `all`.
   */
  private settleGuess(now: number, all = false): void {
    const claim = this.claim;
    if (!claim || this.phase !== 'draw') return;
    if (!all && claim.at + this.guessWait() > now) return;
    this.claim = null;
    const p = this.players.get(claim.id);
    if (!p) return;
    const award = awardAt(claim.at - this.startedAt);
    const drawer = this.players.get(this.drawerId!);
    p.score += award;
    if (drawer) drawer.score += award;
    this.push({
      kind: 'win',
      text: `${p.name} got it: “${this.word}”! +${award} for ${p.name}${drawer ? ` and ${drawer.name}` : ''}.`,
      fromId: claim.id,
      from: p.name,
      color: p.color,
    });
    this.endRound(claim.id, award, now);
  }

  private say(id: string, text: string, to: string | undefined, now: number): void {
    const p = this.players.get(id);
    if (!p) return;
    const live = this.phase === 'draw';
    if (live && id === this.drawerId && givesAway(text, this.word)) {
      this.info('No spelling it out! Draw it.', [id]);
      return;
    }
    if (to !== undefined) {
      const target = this.players.get(to);
      if (!target || target.bot || to === id) return;
      this.push({ kind: 'whisper', text, fromId: id, from: p.name, color: p.color, toId: to, to: target.name }, [id, to]);
      return;
    }
    if (live && !p.spectator && id !== this.drawerId && sameWord(text, this.word)) {
      // word of it took this player's line to get here: take that off, and it is when they sent it
      const at = Math.max(this.startedAt, now - (p.bot ? 0 : (this.lag.get(id) ?? 0)));
      if (at - this.startedAt >= ROUND_MS) {
        this.info('Too late, time was up!', [id]);
        return;
      }
      if (!this.claim || at < this.claim.at) this.claim = { id, at };
      this.settleGuess(now);
      return;
    }
    this.push({ kind: 'say', text, fromId: id, from: p.name, color: p.color });
  }

  /** Lines `id` may read that are newer than `after`. */
  chatFor(id: string, after: number): ChatLine[] {
    const out: ChatLine[] = [];
    for (const { only, ...line } of this.lines) {
      if (line.seq > after && (!only || only.includes(id))) out.push(line);
    }
    return out;
  }

  // ---- voting someone out

  /** Toggle `by`'s vote to boot `target`. More than half of the seated humans who are here carries it. */
  boot(by: string, target: string, now: number): void {
    this.tick(now);
    const voter = this.players.get(by);
    const t = this.players.get(target);
    if (!voter || !t || by === target || voter.bot || voter.spectator || !voter.connected) return;
    const set = this.boots.get(target) ?? new Set<string>();
    if (!set.delete(by)) set.add(by);
    if (set.size) this.boots.set(target, set);
    else this.boots.delete(target);
    if (this.votesOn(target) >= this.bootNeed()) this.voteOut(t, now);
  }

  /**
   * Votes that were too few become enough when others leave. Somebody who is away is not put out
   * like this: with one player left to vote, their own absence is what would have done it.
   */
  private carryVotes(now: number): void {
    for (const id of [...this.boots.keys()]) {
      const t = this.players.get(id);
      if (t?.connected && this.votesOn(id) >= this.bootNeed()) this.voteOut(t, now);
    }
  }

  private voteOut(t: Player, now: number): void {
    if (!t.bot) {
      this.banned.add(t.token);
      this.kicked.push(t.id);
    }
    this.info(`${t.name} was voted out.`);
    this.remove(t.id, now);
  }

  /** The votes against `target` from players who are here: only they count toward `bootNeed` too. */
  private votesOn(target: string): number {
    let n = 0;
    for (const id of this.boots.get(target) ?? []) if (this.isHere(this.players.get(id))) n++;
    return n;
  }

  /** Connected, or gone so briefly that a locked phone or a tunnel explains it. */
  private isHere(p: Player | undefined): boolean {
    return !!p && (p.connected || this.clock - p.goneAt < DRAWER_GRACE_MS);
  }

  /** Ids voted out since the last call; their sockets must be told and let go. */
  takeKicked(): string[] {
    const out = this.kicked;
    this.kicked = [];
    return out;
  }

  // ---- what a player may see

  viewFor(id: string): StateView {
    const playing = this.phase === 'draw' || this.phase === 'between';
    const players: PlayerView[] = [...this.players.values()].map((p) => ({
      ...seatView(p),
      score: p.score,
      boots: this.votesOn(p.id),
    }));
    const myBoots: string[] = [];
    for (const [target, set] of this.boots) if (set.has(id)) myBoots.push(target);
    return {
      game: this.gameNo,
      phase: this.phase,
      selfId: id,
      hostId: this.hostId(),
      players,
      settings: { ...this.settings },
      round:
        playing && this.drawerId
          ? {
              round: this.round,
              rounds: this.settings.rounds,
              turn: this.turnNo,
              drawerId: this.drawerId,
              startedAt: this.startedAt,
              hint: this.phase === 'draw' && this.settings.hints ? hintAt(this.word, this.clock - this.startedAt) : null,
            }
          : null,
      result: this.phase === 'between' || this.phase === 'finale' ? this.result : null,
      myBoots,
      bootNeed: this.bootNeed(),
    };
  }

  /** The word, for the drawer of a running round. Null for everybody else. */
  taskFor(id: string): Task | null {
    return this.phase === 'draw' && id === this.drawerId ? { word: this.word } : null;
  }

  // ---- internals

  private nameOf(id: string | null): string {
    return (id && this.players.get(id)?.name) || 'someone';
  }

  private bootNeed(): number {
    const voters = this.participants().filter((p) => !p.bot && this.isHere(p)).length;
    return Math.floor(voters / 2) + 1;
  }

  private outOfSync(): void {
    this.resync = true;
  }

  /**
   * Who draws after `afterId` (null: from the top). Bots never draw. Someone who
   * is connected is preferred; failing that any seated human, `afterId` included.
   */
  private nextDrawer(afterId: string | null): string | null {
    const seats = this.participants();
    if (this.heir && seats.some((p) => p.id === this.heir && p.connected)) return this.heir;
    const from = seats.findIndex((p) => p.id === afterId);
    const order = seats.map((_, k) => seats[(from + 1 + k) % seats.length]).filter((p) => !p.bot);
    return (order.find((p) => p.connected) ?? order[0])?.id ?? null;
  }

  private beginTurn(drawerId: string, now: number): void {
    if (!this.deck.length) this.deck = shuffle([...WORDS], this.rng);
    this.heir = null;
    this.drawerId = drawerId;
    this.word = this.deck.pop()!;
    this.startedAt = now;
    this.claim = null;
    this.strokes = [];
    this.points = 0;
    this.ink = [];
    this.result = null;
    this.turnNo++;
    this.phase = 'draw';
    this.plans.clear();
    for (const p of this.participants()) {
      if (!p.bot) continue;
      this.plans.set(p.id, {
        nextAt: now + randRange(this.rng, BOT_GUESS_MS.min, BOT_GUESS_MS.max),
        eurekaAt: this.rng() < BOT_EUREKA.chance ? now + randRange(this.rng, BOT_EUREKA.min, BOT_EUREKA.max) : null,
      });
    }
  }

  private endRound(winnerId: string | null, award: number, now: number): void {
    this.result = { word: this.word, drawerId: this.drawerId!, winnerId, award };
    this.log.round({ word: quoted(this.word), drawer: this.log.name(this.drawerId), guessed: this.log.name(winnerId), points: award });
    this.claim = null;
    this.phase = 'between';
    this.betweenUntil = now + BETWEEN_MS;
    this.plans.clear();
  }

  private finish(): void {
    // cut short mid-round: there is no result to show, and the word stays secret
    if (this.phase === 'draw') this.result = null;
    this.phase = 'finale';
    const ranked = this.participants().sort((a, b) => b.score - a.score);
    const place = places(ranked, (p) => p.score);
    const best = ranked.filter((p, i) => place[i] === 1 && p.score > 0).map((p) => p.id);
    this.log.end({ winner: this.log.names(best) }, ranked.map(({ id, score }, i) => ({ id, place: place[i], stats: { score } })));
    this.plans.clear();
    this.info('Game over!');
  }

  /** Take a player out for good, keeping a running game on its feet. */
  private remove(id: string, now: number): void {
    if (!this.players.has(id)) return;
    // a right guess being held outlives the drawer, and whoever made it
    if (id === this.drawerId || id === this.claim?.id) this.settleGuess(now, true);
    const wasDrawer = this.phase !== 'lobby' && id === this.drawerId;
    if (wasDrawer) {
      const next = this.nextDrawer(id);
      this.heir = next === id ? null : next;
    }
    this.players.delete(id);
    this.plans.delete(id);
    this.boots.delete(id);
    for (const [target, set] of this.boots) {
      set.delete(id);
      if (!set.size) this.boots.delete(target);
    }
    this.promote();
    if (this.phase === 'lobby') {
      // bots do not wait around in an empty lobby
      if (this.humansConnected() === 0) this.players.clear();
      return;
    }
    if (this.phase !== 'draw') return;
    const next = wasDrawer ? this.nextDrawer(null) : this.drawerId;
    if (!next || this.participants().length < 2) return this.finish();
    if (wasDrawer) {
      this.info(`The word was “${this.word}”.`);
      this.beginTurn(next, now);
    }
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.round = 0;
    this.drawerId = null;
    this.heir = null;
    this.word = '';
    this.strokes = [];
    this.points = 0;
    this.ink = [];
    this.result = null;
    this.plans.clear();
    this.boots.clear();
    this.settleLobby();
  }

  private info(text: string, only?: string[]): void {
    this.push({ kind: 'info', text }, only);
  }

  private push(line: Omit<ChatLine, 'seq'>, only?: string[]): void {
    this.lines.push({ ...line, seq: ++this.seq, ...(only ? { only } : {}) });
    if (this.lines.length > CHAT_KEEP) this.lines.splice(0, this.lines.length - CHAT_KEEP);
  }

}
