/**
 * The whole match as a pure state machine: no sockets, no timers, no wall clock. `index.ts` feeds
 * it player commands and elapsed time, and asks it what to send.
 */
import {
  BOT_THINK_MS,
  COUNTDOWN_MS,
  DEFAULT_ROUNDS,
  LAST_BEAT_MS,
  MAX_PLAYERS,
  MAX_ROUND_MS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  BOT_SKILL_LEVELS,
  type BotSkill,
  DEFAULT_BOT_SKILL,
  FINALE_MS,
  ROUND_END_MS,
  ROUND_GOALS,
  TEAMS,
  TICK_MS,
} from '../../shared/src/constants.js';
import { moverFlags, type Cmd } from '../../shared/src/sim.js';
import type { SnapMessage } from '../../shared/src/protocol.js';
import type { BodySnap, Fx, Phase, PlayerView, ResultView, RoundResult, SelfSnap, Settings, Standing, StateView } from '../../shared/src/types.js';
import { Roster, seatView, type Joined, type Seated } from '@tggame/base/party/roster';
import { MAX_CATCH_UP_MS } from '@tggame/base/shared/loop';
import { due, enqueue, newLine, told, type Line } from '@tggame/base/server/stamped';
import type { Stamp } from '@tggame/base/shared/stamp';
import { botThink, newMind, type Mind } from './bots.js';
import { BOT_NAMES } from './names.js';
import { World, type Body } from './world.js';

/** Players plus spectators a server will hold on to. */
const MAX_PEOPLE = 32;

type Player = Seated;
type Team = 0 | 1;

export type JoinResult = Joined | 'full';

/** One broadcast's worth of the round, worked out once and then given to each player with their own part. */
export type Frame = { fx: Fx[]; bodies: BodySnap[] };

/** A team in the log; -1 is nobody. */
const teamName = (t: -1 | Team): string => (t === -1 ? 'none' : TEAMS[t].name);

export class Game extends Roster<Player> {
  phase: Phase = 'lobby';
  /** Bumped each time a match starts. */
  gameNo = 0;
  /** 1-based round number; 0 in the lobby. */
  roundNo = 0;
  /** The round being played, or the last one played. */
  world: World | null = null;
  /** Fixed ticks run so far. Never reset, so snapshots stay in order and a stamp always means one tick. */
  tick = 0;
  /** Each seated player's team, for the whole match. */
  readonly teams = new Map<string, Team>();
  /** Round wins of each team, for this match. */
  wins: [number, number] = [0, 0];
  readonly stats = new Map<string, Standing>();
  roundResult: RoundResult | null = null;
  result: ResultView | null = null;
  settings: Settings = { rounds: DEFAULT_ROUNDS, botSkill: DEFAULT_BOT_SKILL };

  private acc = 0;
  /** Left of the pause between rounds. */
  private phaseLeftMs = 0;
  /** Ticks left of the count into the round: whole ticks, so a screen counts the very same ones. */
  private countLeft = 0;
  private botThinkMs = 0;
  /** Left of the beat after a side's last body was jailed. */
  private beatMs = LAST_BEAT_MS;
  /** The team that has taken the match, once one has (-1 till then). */
  private champion: -1 | Team = -1;
  /** Each human's stamped commands, waiting for the ticks they name. */
  private readonly lines = new Map<string, Line<Cmd>>();
  /** The newest tick each human's commands have been stamped for, of those that have arrived. */
  private readonly heard = new Map<string, number>();
  /** Screens that have just (re)joined: their next snapshot says every ball in the air. */
  private readonly fresh = new Set<string>();
  private readonly minds = new Map<string, Mind>();
  private ballSeq = 0;

  constructor(rng: () => number = Math.random) {
    super(rng, MAX_PLAYERS, PLAYER_COLORS);
  }

  /** The simulation's clock: always exactly `tick` ticks. */
  get simTimeMs(): number {
    return this.tick * TICK_MS;
  }

  // ---- joining and leaving

  join(rawName: unknown, token: string | undefined, watch = false): JoinResult {
    const back = this.resume(token, watch);
    if (back) {
      // a new page counts its commands from one again, and lets go of the stick
      this.lines.delete(back.id);
      this.heard.delete(back.id);
      this.fresh.add(back.id);
      const b = this.world?.body(back.id);
      if (b) b.ix = b.iy = 0;
      return back;
    }
    this.makeRoom(watch);
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // mid-match arrivals watch until the next round
    const player: Player = this.newSeat(rawName, 'Snowkid', this.phase === 'lobby', watch);
    this.players.set(player.id, player);
    this.fresh.add(player.id);
    return { id: player.id, token: player.token, resumed: false };
  }

  /**
   * A human joining mid-match should not be left waiting behind a bot: when every seat is taken, the
   * last bot is let go, so `promote` can seat the newcomer at the next round. A watcher never
   * evicts anyone.
   */
  private makeRoom(watch: boolean): void {
    if (watch) return;
    if (this.phase !== 'countdown' && this.phase !== 'play' && this.phase !== 'roundover') return;
    if (this.participants().length < MAX_PLAYERS) return;
    const bot = [...this.players.values()].reverse().find((p) => p.bot);
    if (bot) this.remove(bot.id);
  }

  /** Socket closed. A body in a running round is kept for a reconnect (and steered by a bot meanwhile). */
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
    const bot = this.botSeat(BOT_NAMES, 'Bot');
    this.players.set(bot.id, bot);
  }

  /** Nobody is left: clear the court (bots included) so the next visitor finds an open lobby. */
  reset(): void {
    this.players.clear();
    this.toLobby();
  }

  // ---- the match

  /** The host picks how many round wins take the match and how sharp the bots are: in the lobby only. */
  configure(by: string, rounds?: number, botSkill?: BotSkill): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (rounds !== undefined && (ROUND_GOALS as readonly number[]).includes(rounds)) this.settings.rounds = rounds;
    if (botSkill !== undefined && (BOT_SKILL_LEVELS as readonly string[]).includes(botSkill)) this.settings.botSkill = botSkill;
  }

  start(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (this.participants().length < MIN_PLAYERS) return;
    this.gameNo++;
    this.wins = [0, 0];
    this.stats.clear();
    this.teams.clear();
    this.result = null;
    this.roundResult = null;
    this.roundNo = 0;
    this.champion = -1;
    // humans first, one to each side in turn, then the bots
    const all = this.participants();
    for (const p of [...all.filter((q) => !q.bot), ...all.filter((q) => q.bot)]) this.teams.set(p.id, this.smaller());
    this.nextRound();
    this.log.start(this.participants());
  }

  /** The team with fewer players (team 0 on a tie). */
  private smaller(): Team {
    const [a, b] = this.counts();
    return b < a ? 1 : 0;
  }

  private counts(): [number, number] {
    const n: [number, number] = [0, 0];
    for (const p of this.participants()) {
      const t = this.teams.get(p.id);
      if (t !== undefined) n[t]++;
    }
    return n;
  }

  /**
   * Even sides: whoever has no team joins the smaller one; then a bot is let go from the bigger
   * side, or one is added to the smaller, until they match (or the seats run out).
   */
  private balance(): void {
    for (const p of this.participants()) if (!this.teams.has(p.id)) this.teams.set(p.id, this.smaller());
    for (let guard = 0; guard < MAX_PLAYERS * 2; guard++) {
      const [a, b] = this.counts();
      if (a === b) return;
      const big: Team = a > b ? 0 : 1;
      const small: Team = big === 0 ? 1 : 0;
      const bot = this.participants()
        .reverse()
        .find((p) => p.bot && this.teams.get(p.id) === big);
      if (bot && Math.min(a, b) > 0) {
        this.players.delete(bot.id);
        this.teams.delete(bot.id);
      } else if (this.participants().length < MAX_PLAYERS) {
        const added = this.botSeat(BOT_NAMES, 'Bot');
        this.players.set(added.id, added);
        this.teams.set(added.id, small);
      } else return;
    }
  }

  /**
   * A player's command. With a `stamp` it waits for the tick it names, where the player's own
   * screen has already done it; without one (a bot, a script) it is done as it arrives.
   */
  command(id: string, cmd: Cmd, stamp?: Stamp): void {
    const world = this.world;
    if (!world || (this.phase !== 'countdown' && this.phase !== 'play')) return;
    if (!world.body(id)) return; // somebody watching has nothing to steer
    const live = this.phase === 'play';
    if (!stamp) return world.command(id, cmd, this.tick, live);
    let line = this.lines.get(id);
    if (!line) this.lines.set(id, (line = newLine()));
    // a catch that comes late, for a landing held for it: it is judged as their screen had it
    if (stamp.tick <= this.tick && cmd.k === 'catch' && live) world.lateCatch(id, stamp.tick, this.tick);
    this.heard.set(id, Math.max(this.heard.get(id) ?? 0, stamp.tick));
    enqueue(line, this.tick, stamp, cmd);
  }

  /** The newest tick a player's commands have been stamped for: Infinity for anyone not steering from afar (`World.heard`). */
  private heardUpTo(id: string): number {
    const p = this.players.get(id);
    if (!p || p.bot || !p.connected) return Infinity;
    return this.heard.get(id) ?? Infinity;
  }

  /** Do the stamped commands that are due. */
  private applyDue(world: World, live: boolean): void {
    for (const [id, line] of this.lines) for (const q of due(line, this.tick)) world.command(id, q.act, this.tick, live, q.seq);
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
    const world = this.world;
    if (this.phase === 'countdown' && world) {
      this.applyDue(world, false);
      this.autopilot(world, false);
      world.step(this.tick, false);
      if (--this.countLeft <= 0) this.phase = 'play';
    } else if (this.phase === 'play' && world) {
      this.applyDue(world, true);
      this.autopilot(world, true);
      world.step(this.tick, true);
      this.judge(world);
    } else if (this.phase === 'roundover') {
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) {
        if (this.champion >= 0) this.finish();
        else this.nextRound();
      }
    } else if (this.phase === 'finale') {
      // the results stay up for a read, then the lobby takes everybody back: a rematch is
      // started from there, so no rematch button is needed on the screen
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) this.toLobby();
    }
  }

  /** Is the round decided? A side with nobody left on the court loses it, after a beat so the last hit is seen. */
  private judge(world: World): void {
    const a = world.onCourt(0);
    const b = world.onCourt(1);
    if (world.steps * TICK_MS >= MAX_ROUND_MS) return this.endRound(a > b ? 0 : b > a ? 1 : -1, 'clock');
    if (a > 0 && b > 0) {
      this.beatMs = LAST_BEAT_MS;
      return;
    }
    this.beatMs -= TICK_MS;
    if (this.beatMs <= 0) this.endRound(a === 0 && b === 0 ? -1 : a === 0 ? 1 : 0, 'out');
  }

  /** Bots, and the bodies of humans who dropped off, play by themselves. */
  private autopilot(world: World, live: boolean): void {
    this.botThinkMs -= TICK_MS;
    if (this.botThinkMs > 0) return;
    this.botThinkMs = BOT_THINK_MS;
    for (const body of world.bodies) {
      const p = this.players.get(body.id);
      if (!p || !(p.bot || !p.connected)) continue;
      let mind = this.minds.get(body.id);
      if (!mind) this.minds.set(body.id, (mind = newMind()));
      for (const cmd of botThink(world, body, mind, this.rng, live, this.tick, this.settings.botSkill)) world.command(body.id, cmd, this.tick, live);
    }
  }

  private nextRound(): void {
    // whoever has been waiting gets a seat now, and the sides are evened up
    this.promote();
    this.balance();
    const seated = this.participants().filter((p) => this.teams.has(p.id));
    for (const p of seated) {
      if (!this.stats.has(p.id)) this.stats.set(p.id, { id: p.id, team: this.teams.get(p.id)!, throws: 0, hits: 0, catches: 0, outs: 0, frees: 0 });
    }
    this.roundNo++;
    this.world = new World(
      seated.map((p) => ({ id: p.id, team: this.teams.get(p.id)! })),
      this.stats,
      () => ++this.ballSeq,
    );
    this.world.heard = (id) => this.heardUpTo(id);
    for (const line of this.lines.values()) line.queue.length = 0;
    this.minds.clear();
    this.phase = 'countdown';
    this.countLeft = Math.round(COUNTDOWN_MS / TICK_MS);
    this.botThinkMs = 0;
    this.beatMs = LAST_BEAT_MS;
  }

  private endRound(winner: -1 | Team, why: RoundResult['why']): void {
    if (winner !== -1) {
      this.wins[winner]++;
      if (this.wins[winner] >= this.settings.rounds) this.champion = winner;
    }
    this.roundResult = { no: this.roundNo, winner, why, wins: [this.wins[0], this.wins[1]] };
    this.log.round({ winner: teamName(winner), why, score: this.wins.join('-') });
    this.phase = 'roundover';
    this.phaseLeftMs = ROUND_END_MS;
  }

  private finish(): void {
    this.phase = 'finale';
    this.phaseLeftMs = FINALE_MS;
    const standings = [...this.stats.values()]
      .filter((s) => this.players.has(s.id))
      .sort((a, b) => b.hits + b.catches - (a.hits + a.catches) || a.outs - b.outs);
    this.result = { winner: this.champion === 1 ? 1 : 0, rounds: this.roundNo, wins: [this.wins[0], this.wins[1]], standings };
    this.log.end(
      { winner: teamName(this.result.winner), score: this.wins.join('-') },
      standings.map(({ id, team, throws, hits, catches, outs, frees }) => ({ id, stats: { team: teamName(team), throws, hits, catches, outs, frees } })),
    );
  }

  private remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.lines.delete(id);
    this.heard.delete(id);
    this.fresh.delete(id);
    this.minds.delete(id);
    if (p.spectator || this.phase === 'lobby' || this.phase === 'finale') {
      this.teams.delete(id);
      return;
    }
    this.teams.delete(id);
    this.world?.removeBody(id);
    if (this.participants().length === 0) return this.toLobby();
    const world = this.world;
    // a side that has nobody left at all has lost the round
    if (world && this.phase === 'play') {
      const a = world.members(0);
      const b = world.members(1);
      if (a === 0 || b === 0) this.endRound(a === 0 && b === 0 ? -1 : a === 0 ? 1 : 0, 'left');
    }
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.roundNo = 0;
    this.world = null;
    this.roundResult = null;
    this.result = null;
    this.champion = -1;
    this.teams.clear();
    this.lines.clear();
    this.heard.clear();
    this.minds.clear();
    this.settleLobby();
  }

  // ---- what goes over the wire

  viewFor(id: string): StateView {
    const players: PlayerView[] = [...this.players.values()].map((p) => ({ ...seatView(p), team: p.spectator ? -1 : (this.teams.get(p.id) ?? -1) }));
    return {
      game: this.gameNo,
      phase: this.phase,
      selfId: id,
      hostId: this.hostId(),
      players,
      settings: { ...this.settings },
      round: this.roundNo,
      wins: [this.wins[0], this.wins[1]],
      roundResult: this.roundResult,
      result: this.result,
    };
  }

  /** True while there is something to send snapshots about. */
  get live(): boolean {
    return !!this.world && (this.phase === 'countdown' || this.phase === 'play' || this.world.fx.length > 0);
  }

  /** Drains the events: call once per broadcast, then `snapFor` for each player. */
  frame(): Frame | null {
    const world = this.world;
    if (!world) return null;
    const away = (id: string): boolean => {
      const p = this.players.get(id);
      return !!p && !p.bot && !p.connected;
    };
    return { fx: world.drainFx(), bodies: world.bodyList(away) };
  }

  /** Everything a player's own screen needs to carry their body forward from here. Forgets the slack: once per snapshot. */
  private selfFor(b: Body): SelfSnap {
    return {
      ...told(this.lines.get(b.id)),
      k: this.tick,
      f: moverFlags(b),
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      ix: b.ix,
      iy: b.iy,
      fx: b.fx,
      fy: b.fy,
      t: [b.scoopMs, b.windMs, b.diveMs, b.diveWaitMs, b.catchMs, b.catchWaitMs],
      dd: [b.dx, b.dy],
    };
  }

  /** What one player is told: everybody, their own body in full, and every ball in the air if they have just come. */
  snapFor(id: string, frame: Frame): SnapMessage | null {
    const world = this.world;
    if (!world) return null;
    const me = world.body(id);
    const fresh = this.fresh.delete(id);
    return {
      type: 'snap',
      simTimeMs: Math.round(this.simTimeMs),
      k: this.tick,
      cd: this.phase === 'countdown' ? Math.round(this.countLeft * TICK_MS) : 0,
      rt: world.steps,
      bodies: frame.bodies,
      me: me ? this.selfFor(me) : null,
      ...(fresh ? { balls: world.ballList() } : {}),
      fx: frame.fx,
    };
  }
}
