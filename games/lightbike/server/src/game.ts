/**
 * The whole game as a pure state machine: no sockets, no timers, no wall clock. `index.ts` feeds
 * it player actions and elapsed time, and asks it what to send.
 */
import {
  BOT_NAMES,
  CLEARED_MS,
  COUNTDOWN_MS,
  DEFAULT_LENGTH,
  DEFAULT_PACE,
  FAST_FINISH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  ROUND_END_MS,
  TARGETS,
  TICK_HZ,
  TICK_MS,
} from '../../shared/src/constants.js';
import { makeArena } from '../../shared/src/arenas.js';
import type { ArenaMessage, SnapMessage } from '../../shared/src/protocol.js';
import type { ClearedView, Exit, Phase, PlayerStats, PlayerView, ResultView, Settings, StateView, You } from '../../shared/src/types.js';
import { Roster, seatView, type Joined, type Seated } from '@tggame/base/party/roster';
import { pilot, type Rng } from './bots.js';
import { World } from './world.js';
import { places } from '@tggame/base/server/stats';
import { MAX_CATCH_UP_MS } from '@tggame/base/shared/loop';

/** Players plus spectators a server will hold on to. */
const MAX_PEOPLE = 30;

type Player = Seated;

export type JoinResult = Joined | 'full';

const freshStats = (id: string): PlayerStats => ({ id, score: 0, wins: 0, cuts: 0, own: 0, walls: 0, firsts: 0, cells: 0, shaves: 0 });

export class Game extends Roster<Player> {
  phase: Phase = 'lobby';
  /** Bumped each time a match starts. */
  gameNo = 0;
  settings: Settings = { pace: DEFAULT_PACE, length: DEFAULT_LENGTH, boost: true, bust: true, brake: true, slip: true, erase: true };
  /** 1-based round number; 0 in the lobby. */
  round = 0;
  /** Bumped each time a floor is laid. */
  roundSeq = 0;
  /** The round being ridden, or the last one. */
  world: World | null = null;
  /** Fixed ticks run so far, and the time they add up to. Never reset, so snapshots stay in order. */
  tick = 0;
  simTimeMs = 0;
  /** Bumped whenever something in `viewFor` changed without a player asking for it (a score, a phase). */
  rev = 0;

  private acc = 0;
  /** Left of the pause after the last crash, or of the result screen. */
  private phaseLeftMs = 0;
  /** The sim time the bikes set off at, and (once it is decided) the one the round stood still at. */
  private goAtMs = 0;
  private endAtMs = 0;
  /** Steps the floor took in the last tick of riding. */
  private rate = 1;
  /** Each seat's round trip as the server measured it, in ms. */
  private pings = new Map<string, number>();
  /** The round is decided and the last crash is playing out. */
  private decided = false;
  private cleared: ClearedView | null = null;
  private result: ResultView | null = null;
  private stats = new Map<string, PlayerStats>();

  constructor(rng: Rng = Math.random) {
    super(rng, MAX_PLAYERS, PLAYER_COLORS);
  }

  // ---- joining and leaving

  join(rawName: unknown, token: string | undefined, watch = false): JoinResult {
    const back = this.resume(token, watch);
    if (back) {
      // whatever the autopilot was doing with their bike, they take over with hands off the buttons
      this.world?.handsOff(back.id);
      this.world?.forget(back.id);
      return back;
    }
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // mid-match arrivals watch until the next round
    const player: Player = this.newSeat(rawName, 'Rider', this.phase === 'lobby', watch);
    this.players.set(player.id, player);
    return { id: player.id, token: player.token, resumed: false };
  }

  /** Socket closed. A bike in a running match is kept for a reconnect (and rides itself meanwhile). */
  drop(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'finale' || p.spectator) this.remove(id);
    else {
      p.connected = false;
      this.world?.handsOff(id);
      // nobody far away is steering it now
      this.notePing(id, 0);
    }
  }

  /** The player chose to go: the seat is given up for good. */
  leave(id: string): void {
    this.remove(id);
  }

  addBot(by: string): void {
    if (!this.canAddBot(by)) return;
    const bot = this.botSeat(BOT_NAMES, 'Bikebot');
    this.players.set(bot.id, bot);
  }

  /** Nobody is left: clear the table (bots included) so the next visitor finds an open lobby. */
  reset(): void {
    this.players.clear();
    this.toLobby();
  }

  // ---- game flow

  configure(by: string, change: Partial<Settings>): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    for (const key of ['pace', 'length', 'boost', 'bust', 'brake', 'slip', 'erase'] as const) {
      if (change[key] !== undefined) (this.settings as Record<string, unknown>)[key] = change[key];
    }
  }

  start(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (this.participants().length < MIN_PLAYERS) return;
    this.gameNo++;
    this.round = 0;
    this.result = null;
    this.stats.clear();
    this.layRound();
    this.log.start(this.participants());
  }

  turn(id: string, d: number, at?: number, seq?: number, t?: number): void {
    if (this.phase === 'countdown' || this.phase === 'play') this.world?.turn(id, d, at, seq, t);
  }

  /** The seat's round trip, as the server measured it: what a rider could have seen rests on it. */
  notePing(id: string, rttMs: number): void {
    this.pings.set(id, rttMs);
    this.world?.setPing(id, rttMs);
  }

  boost(id: string, on: boolean): void {
    if (this.phase === 'countdown' || this.phase === 'play') this.world?.boost(id, on);
  }

  brake(id: string, on: boolean, t?: number, seq?: number): void {
    if (this.phase === 'countdown' || this.phase === 'play') this.world?.brake(id, on, t, seq);
  }

  bust(id: string, t?: number): void {
    if (this.phase === 'play' && !this.decided) this.world?.bust(id, t);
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
    if (world) world.now = this.simTimeMs;
    const before = this.phase;
    if (this.phase === 'countdown') {
      if (this.simTimeMs >= this.goAtMs - 1e-6) this.phase = 'play';
    } else if (this.phase === 'play' && world) {
      if (!this.decided) this.ride(world);
      else if ((this.phaseLeftMs -= TICK_MS) <= 0) this.closeRound(world);
    } else if (this.phase === 'cleared') {
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) {
        if (this.cleared?.last) this.finish();
        else this.layRound();
      }
    }
    if (this.phase !== before) this.rev++;
  }

  /** One tick of riding; several when only bots are left to watch. */
  private ride(world: World): void {
    const steps = this.humansRiding(world) ? 1 : FAST_FINISH;
    this.rate = steps;
    for (let i = 0; i < steps && !this.decided; i++) {
      this.autopilot(world);
      const out = world.out.length;
      world.step();
      if (world.out.length !== out) this.rev++;
      if (world.settled) {
        this.decided = true;
        this.phaseLeftMs = ROUND_END_MS;
        this.endAtMs = this.simTimeMs;
        world.stop();
      }
    }
  }

  private humansRiding(world: World): boolean {
    return world.bikes.some((b) => {
      const p = this.players.get(b.id);
      return b.alive && !!p && !p.bot && p.connected;
    });
  }

  /** Bots, and the bikes of humans who dropped off, steer themselves just before each cell. */
  private autopilot(world: World): void {
    for (const b of world.bikes) {
      if (!b.alive) continue;
      const p = this.players.get(b.id);
      if (p && !p.bot && p.connected) continue;
      // decide while the next cell is still a tick or two off
      if (b.speed === 0 || b.p + (b.speed * 2) / TICK_HZ >= 1) pilot(world, b, this.rng);
    }
  }

  private layRound(): void {
    // whoever has been watching gets a bike now
    this.promote();
    const ids = this.participants().map((p) => p.id);
    if (ids.length < MIN_PLAYERS) return this.finish();
    for (const id of ids) if (!this.stats.has(id)) this.stats.set(id, freshStats(id));
    this.round++;
    this.roundSeq++;
    // the first round is always on the open floor; after that the floors take turns
    this.world = new World(makeArena(this.round - 1, ids.length), ids, this.settings, this.stats, this.rng);
    for (const id of ids) this.world.setPing(id, this.pings.get(id) ?? 0);
    this.cleared = null;
    this.decided = false;
    this.rate = 1;
    this.phase = 'countdown';
    this.goAtMs = this.simTimeMs + COUNTDOWN_MS;
  }

  private closeRound(world: World): void {
    const survivor = world.bikes.find((b) => b.alive);
    const order = [...(survivor ? [{ id: survivor.id, by: '', how: '' as const }] : []), ...[...world.out].reverse()];
    const exits: Exit[] = order.map((o, i) => ({ id: o.id, by: o.by, how: o.how, place: i + 1, gained: world.gained.get(o.id) ?? 0 }));
    const winner = world.winner();
    if (winner) this.stats.get(winner)!.wins++;
    this.cleared = { no: this.round, winner, exits, last: this.leader() !== '' };
    this.log.round({ winner: this.log.name(winner), points: this.log.tally(exits.map((e) => [e.id, e.gained])) });
    this.phase = 'cleared';
    this.phaseLeftMs = CLEARED_MS;
  }

  /** Whoever has reached the target and leads alone, or ''. */
  private leader(): string {
    const ranked = [...this.stats.values()].filter((s) => this.players.has(s.id)).sort((a, b) => b.score - a.score);
    const top = ranked[0];
    if (!top || top.score < TARGETS[this.settings.length]) return '';
    return ranked[1]?.score === top.score ? '' : top.id;
  }

  private finish(): void {
    const stats = [...this.stats.values()].filter((s) => this.players.has(s.id)).map((s) => ({ ...s }));
    const best = Math.max(0, ...stats.map((s) => s.score));
    const top = stats.filter((s) => s.score === best);
    this.phase = 'finale';
    this.result = { winner: top.length === 1 ? top[0].id : '', rounds: this.round, stats };
    const ranked = [...stats].sort((a, b) => b.score - a.score || b.wins - a.wins);
    const place = places(ranked, (s) => s.score);
    this.log.end({ winner: this.log.name(this.result.winner) }, ranked.map(({ id, score, wins, cuts, own, walls }, i) => ({ id, place: place[i], stats: { score, wins, cuts, own, walls } })));
  }

  private remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (p.spectator || this.phase === 'lobby' || this.phase === 'finale') return;
    this.world?.retire(id);
    if (this.participants().length === 0) this.toLobby();
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.round = 0;
    this.world = null;
    this.cleared = null;
    this.result = null;
    this.decided = false;
    this.settleLobby();
  }

  // ---- what goes over the wire

  viewFor(id: string): StateView {
    const players: PlayerView[] = [...this.players.values()].map((p) => ({ ...seatView(p), score: this.stats.get(p.id)?.score ?? 0 }));
    return {
      game: this.gameNo,
      phase: this.phase,
      selfId: id,
      hostId: this.hostId(),
      players,
      settings: { ...this.settings },
      round: this.round && this.world ? { no: this.round, arena: this.world.arena.name, target: TARGETS[this.settings.length] } : null,
      cleared: this.cleared,
      result: this.result,
    };
  }

  /** The floor as it stands, for everyone when it is laid and for anyone who joins part-way. */
  arenaMessage(): ArenaMessage | null {
    const world = this.world;
    if (!world) return null;
    const { name, w, h, blocks } = world.arena;
    return { type: 'arena', seq: this.roundSeq, name, w, h, blocks, ring: world.ring, trails: world.trails(), speed: world.base, slip: world.slip };
  }

  /** True while there is something to send snapshots about. */
  get live(): boolean {
    return !!this.world && (this.phase === 'countdown' || this.phase === 'play');
  }

  /** Positions and what just happened. Drains the events: call once per broadcast. */
  snapshot(): SnapMessage | null {
    const world = this.world;
    if (!world) return null;
    const counting = this.phase === 'countdown';
    return {
      type: 'snap',
      simTimeMs: Math.round(this.simTimeMs),
      ...(counting ? { go: Math.round(this.goAtMs) } : {}),
      ...(this.decided ? { end: Math.round(this.endAtMs) } : {}),
      ...(this.rate !== 1 && !counting ? { rate: this.rate } : {}),
      age: Math.round(world.ageMs),
      bikes: world.bikeList(),
      fx: world.drainFx(),
    };
  }

  /** What a snapshot says to this rider alone, or null with no bike going. Drains: call once per broadcast. */
  youFor(id: string): You | null {
    return this.world?.you(id) ?? null;
  }
}
