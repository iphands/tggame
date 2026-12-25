/**
 * The whole match as a pure state machine: no sockets, no timers, no wall clock. `index.ts` feeds
 * it player actions and elapsed time, and asks it what to send.
 */
import {
  BOT_THINK_MS,
  BUMPER_BASE,
  BUMPER_CAP,
  COUNTDOWN_MS,
  DEFAULT_KNOCKBACK,
  KO_BEAT_MS,
  KNOCKBACKS_OFFERED,
  MAX_PLAYERS,
  MAX_ROUND_MS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  ROUND_END_MS,
  ROUNDS_TO_WIN,
  TICK_MS,
  type Knockback,
} from '../../shared/src/constants.js';
import type { Phase, PlayerStats, PlayerView, ResultView, RoundResult, Settings, StateView } from '../../shared/src/types.js';
import type { SnapMessage } from '../../shared/src/protocol.js';
import { Roster, seatView, type Joined, type Seated } from '@tggame/base/party/roster';
import { places } from '@tggame/base/server/stats';
import { MAX_CATCH_UP_MS } from '@tggame/base/shared/loop';
import { botThink } from './bots.js';
import { BOT_NAMES } from './names.js';
import { World, type Body, type BumperPlan } from './world.js';

/** Players plus spectators a server will hold on to. */
const MAX_PEOPLE = 20;

type Player = Seated;

/**
 * Whose centre is nearest the middle of the ring. The ring only ever closes in, so this is also the
 * body that fell last: the one that would have outlasted the others.
 */
function innermost(bodies: readonly Body[], cx: number, cy: number): string {
  let bestD = Infinity;
  let id = '';
  for (const b of bodies) {
    const d = Math.hypot(b.x - cx, b.y - cy);
    if (d < bestD) {
      bestD = d;
      id = b.id;
    }
  }
  return id;
}

export type JoinResult = Joined | 'full';

export class Game extends Roster<Player> {
  phase: Phase = 'lobby';
  /** Bumped each time a match starts. */
  gameNo = 0;
  /** 1-based round number; 0 in the lobby. */
  roundNo = 0;
  /** The round being played, or the last one played. */
  world: World | null = null;
  /** Fixed ticks run so far, and the time they add up to. Never reset, so snapshots stay in order. */
  tick = 0;
  simTimeMs = 0;
  /** Round wins per player, for this match. */
  wins = new Map<string, number>();
  stats = new Map<string, PlayerStats>();
  roundResult: RoundResult | null = null;
  result: ResultView | null = null;
  /** What the host picked in the lobby. Every round of a match runs on it. */
  settings: Settings = { knockback: DEFAULT_KNOCKBACK, bumpers: true };

  private acc = 0;
  /** Left of the countdown, or of the pause between rounds. */
  private phaseLeftMs = 0;
  private botThinkMs = 0;
  /** Left of the beat after the last body fell, while its fall is being drawn. */
  private koBeatMs = 0;
  /** Set when somebody has taken the match; the finale follows the round announcement. */
  private champion = '';

  constructor(rng: () => number = Math.random) {
    super(rng, MAX_PLAYERS, PLAYER_COLORS);
  }

  // ---- joining and leaving

  join(rawName: unknown, token: string | undefined, watch = false): JoinResult {
    const back = this.resume(token, watch);
    if (back) return back;
    this.makeRoom(watch);
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // mid-round arrivals watch until the next round
    const player: Player = this.newSeat(rawName, 'Shover', this.phase === 'lobby', watch);
    this.players.set(player.id, player);
    return { id: player.id, token: player.token, resumed: false };
  }

  /**
   * A human joining mid-match should not be left waiting behind a bot: when every seat is taken, the
   * last bot is shoved out to free one, so `promote` can seat the newcomer at the next round. The
   * newcomer still watches until then — this only makes the seat available. A watcher (a TV) never
   * takes a seat, the lobby is `Roster.bumpBot`'s job, and the finale is over, so none of those
   * evict anyone here.
   */
  private makeRoom(watch: boolean): void {
    if (watch) return;
    if (this.phase !== 'countdown' && this.phase !== 'play' && this.phase !== 'roundover') return;
    if (this.participants().length < MAX_PLAYERS) return;
    const bot = [...this.players.values()].reverse().find((p) => p.bot);
    if (bot) this.remove(bot.id);
  }

  /** Socket closed. A body in a running round is kept for a reconnect (and steered meanwhile). */
  drop(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'finale' || p.spectator) this.remove(id);
    else p.connected = false;
  }

  /** The player chose to go: the seat is given up for good. */
  leave(id: string): void {
    this.remove(id);
  }

  addBot(by: string): void {
    if (!this.canAddBot(by)) return;
    const bot = this.botSeat(BOT_NAMES, 'Rival');
    this.players.set(bot.id, bot);
  }

  /** Nobody is left: clear the ring (bots included) so the next visitor finds an open lobby. */
  reset(): void {
    this.players.clear();
    this.toLobby();
  }

  // ---- the match

  /** The host picks how bumps are shared out (from the rules on offer), and whether the table gets bumpers: in the lobby only, and only from the host. */
  configure(by: string, knockback?: Knockback, bumpers?: boolean): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (knockback !== undefined && KNOCKBACKS_OFFERED.includes(knockback)) this.settings.knockback = knockback;
    if (bumpers !== undefined) this.settings.bumpers = bumpers;
  }

  /** This round's table: bumpers when the host wants them, and one more allowed per round of the match. */
  private bumperPlan(): BumperPlan {
    return { on: this.settings.bumpers, max: Math.min(BUMPER_CAP, BUMPER_BASE + this.roundNo - 1) };
  }

  start(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (this.participants().length < MIN_PLAYERS) return;
    this.gameNo++;
    this.wins.clear();
    this.stats.clear();
    this.result = null;
    this.roundResult = null;
    this.roundNo = 0;
    this.champion = '';
    this.nextRound();
    this.log.start(this.participants());
  }

  /** Where this player's body should head. */
  aim(id: string, x: number, y: number): void {
    if (this.phase !== 'countdown' && this.phase !== 'play') return;
    this.world?.setAim(id, x, y);
  }

  /** This player lunges towards their aim point. */
  dash(id: string): void {
    if (this.phase !== 'play') return;
    this.world?.dash(id);
  }

  /** Advance by real elapsed time, in fixed ticks. */
  step(dtMs: number): void {
    this.acc += Math.min(dtMs, MAX_CATCH_UP_MS);
    while (this.acc >= TICK_MS - 1e-6) {
      this.acc -= TICK_MS;
      this.tickOnce();
    }
  }

  private tickOnce(): void {
    this.tick++;
    this.simTimeMs += TICK_MS;
    const world = this.world;
    if (this.phase === 'countdown' && world) {
      this.autopilot(world, false);
      world.step(this.rng, false);
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) this.phase = 'play';
    } else if (this.phase === 'play' && world) {
      this.autopilot(world, true);
      world.step(this.rng, true);
      if (world.t >= MAX_ROUND_MS) this.endRound(world, true);
      else if (world.aliveCount <= 1) {
        // the last body is down: let its fall be seen before the round is called over
        this.koBeatMs -= TICK_MS;
        if (this.koBeatMs <= 0) this.endRound(world, false);
      } else this.koBeatMs = KO_BEAT_MS;
    } else if (this.phase === 'roundover') {
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) {
        if (this.champion) this.finish();
        else this.nextRound();
      }
    }
  }

  /** Bots, and the bodies of humans who dropped off, steer themselves. */
  private autopilot(world: World, live: boolean): void {
    this.botThinkMs -= TICK_MS;
    if (this.botThinkMs > 0) return;
    this.botThinkMs = BOT_THINK_MS;
    for (const body of world.bodies) {
      if (!body.alive) continue;
      const p = this.players.get(body.id);
      if (p && (p.bot || !p.connected)) botThink(world, body, this.rng, live);
    }
  }

  private nextRound(): void {
    // whoever has been watching gets a body now
    this.promote();
    const ids = this.participants().map((p) => p.id);
    for (const id of ids) if (!this.stats.has(id)) this.stats.set(id, { id, kos: 0, falls: 0, powers: 0 });
    this.roundNo++;
    this.world = new World(ids, this.stats, this.settings.knockback, this.bumperPlan());
    this.phase = 'countdown';
    this.phaseLeftMs = COUNTDOWN_MS;
    this.botThinkMs = 0;
    this.koBeatMs = KO_BEAT_MS;
  }

  /**
   * The round is over. `timedOut`: the guard ran out with bodies left, so whoever holds the middle
   * takes it. Otherwise the last body standing does — and when the ring has closed so far that the
   * last two went out together, the one that was nearest the middle does, since it would have
   * outlasted them. A round is never left without a winner for want of a clock.
   */
  private endRound(world: World, timedOut: boolean): void {
    const alive = world.survivors();
    let winner = '';
    if (timedOut) winner = innermost(alive, world.cx, world.cy);
    else if (alive.length === 1) winner = alive[0].id;
    else winner = innermost(world.bodies.filter((b) => !b.alive), world.cx, world.cy);
    if (winner) {
      this.wins.set(winner, (this.wins.get(winner) ?? 0) + 1);
      if ((this.wins.get(winner) ?? 0) >= ROUNDS_TO_WIN) this.champion = winner;
    }
    this.roundResult = { no: this.roundNo, winner, wins: this.participants().map((p) => ({ id: p.id, wins: this.wins.get(p.id) ?? 0 })) };
    this.log.round({ winner: this.log.name(winner) });
    this.phase = 'roundover';
    this.phaseLeftMs = ROUND_END_MS;
  }

  private finish(): void {
    this.phase = 'finale';
    const standings = [...this.stats.values()]
      .filter((s) => this.players.has(s.id))
      .map((s) => ({ ...s, wins: this.wins.get(s.id) ?? 0 }))
      .sort((a, b) => b.wins - a.wins || b.kos - a.kos || a.falls - b.falls);
    this.result = { champion: this.champion, rounds: this.roundNo, standings };
    const place = places(standings, (s) => `${s.wins}/${s.kos}/${s.falls}`);
    this.log.end({ winner: this.log.name(this.champion) }, standings.map(({ id, wins, kos, falls, powers }, i) => ({ id, place: place[i], stats: { wins, kos, falls, powers } })));
  }

  private remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (p.spectator || this.phase === 'lobby' || this.phase === 'finale') return;
    this.world?.removeBody(id);
    if (this.participants().length === 0) return this.toLobby();
    const world = this.world;
    if (world && this.phase === 'play' && world.aliveCount <= 1) this.endRound(world, false);
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.roundNo = 0;
    this.world = null;
    this.roundResult = null;
    this.result = null;
    this.champion = '';
    this.settleLobby();
  }

  // ---- what goes over the wire

  viewFor(id: string): StateView {
    const players: PlayerView[] = [...this.players.values()].map((p) => ({ ...seatView(p), wins: this.wins.get(p.id) ?? 0 }));
    return {
      game: this.gameNo,
      phase: this.phase,
      selfId: id,
      hostId: this.hostId(),
      players,
      settings: { ...this.settings },
      round: this.roundNo,
      roundResult: this.roundResult,
      result: this.result,
    };
  }

  /** True while there is something to send snapshots about. */
  get live(): boolean {
    return !!this.world && (this.phase === 'countdown' || this.phase === 'play' || this.world.fx.length > 0);
  }

  /** Positions, the ring and what just happened. Drains the events: call once per broadcast. */
  snapshot(): SnapMessage | null {
    const world = this.world;
    if (!world) return null;
    return {
      type: 'snap',
      simTimeMs: Math.round(this.simTimeMs),
      cd: this.phase === 'countdown' ? Math.max(0, Math.round(this.phaseLeftMs)) : 0,
      round: this.roundNo,
      ringR: Math.round(world.ringR * 10) / 10,
      bodies: world.bodyList(),
      powers: world.powerList(),
      bumpers: world.bumperList(),
      fx: world.drainFx(),
    };
  }
}
