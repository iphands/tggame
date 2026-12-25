/**
 * The whole match as a pure state machine: no sockets, no timers, no wall clock. `index.ts` feeds
 * it player commands and elapsed time, and asks it what to send.
 */
import {
  BIG_CREW, BOT_THINK_MS, COUNTDOWN_MS, DEFAULT_LEVEL, DEFAULT_NIGHTS, FINALE_MS, LEVELS, MAX_PLAYERS, MIN_CREW, MIN_PLAYERS, NIGHTS_CHOICES, PLAYER_COLORS, ROUND_END_MS, STAR_LEFT, STAR_NOISE, TICK_MS, type Level,
} from '../../shared/src/constants.js';
import { houseOf } from '../../shared/src/houses.js';
import type { Cmd } from '../../shared/src/sim.js';
import type { SnapMessage } from '../../shared/src/protocol.js';
import type { Ending, Fx, ItemSnap, MouseSnap, NightResult, PetSnap, Phase, PlayerView, PrizeSnap, ResultView, SelfSnap, Settings, Standing, StateView } from '../../shared/src/types.js';
import { Roster, seatView, type Joined, type Seated } from '@tggame/base/party/roster';
import { MAX_CATCH_UP_MS } from '@tggame/base/shared/loop';
import { due, enqueue, newLine, told, type Line } from '@tggame/base/server/stamped';
import type { Stamp } from '@tggame/base/shared/stamp';
import { think, type Mind } from './bots.js';
import { BOT_NAMES } from './names.js';
import { World } from './world.js';

/** Players plus spectators a server will hold on to. */
const MAX_PEOPLE = 32;

export type JoinResult = Joined | 'full';

/** One broadcast's worth of the night, worked out once and then given to each player with their own part. */
export type Frame = { fx: Fx[]; mice: MouseSnap[]; items: ItemSnap[]; pets: [PetSnap, PetSnap]; prize: PrizeSnap; cheese: string };

export class Game extends Roster<Seated> {
  phase: Phase = 'lobby';
  /** Bumped each time a match starts. */
  gameNo = 0;
  /** Which night it is (from 1; 0 in the lobby), and how many times one has been started. */
  night = 0;
  tries = 0;
  /** Which go at this night it is: a night is played until the prize is home. */
  go = 0;
  /** This house has its extra jobs. */
  big = false;
  /** The night being played, or the last one played. */
  world: World | null = null;
  /** Fixed ticks run so far. Never reset, so snapshots stay in order and a stamp always means one tick. */
  tick = 0;
  readonly stats = new Map<string, Standing>();
  nights: NightResult[] = [];
  nightResult: NightResult | null = null;
  result: ResultView | null = null;
  settings: Settings = { nights: DEFAULT_NIGHTS, level: DEFAULT_LEVEL };

  private acc = 0;
  private phaseLeftMs = 0;
  /** Ticks left of the count into the night: whole ticks, so a screen counts the very same ones. */
  private countLeft = 0;
  private botThinkMs = 0;
  /** Each human's stamped commands, waiting for the ticks they name; with each, what their screen was showing. */
  private readonly lines = new Map<string, Line<{ cmd: Cmd; seen?: number }>>();
  private readonly minds = new Map<string, Mind>();

  constructor(rng: () => number = Math.random) {
    super(rng, MAX_PLAYERS, PLAYER_COLORS);
  }

  /** The simulation's clock: always exactly `tick` ticks. */
  get simTimeMs(): number {
    return this.tick * TICK_MS;
  }
  private get playing(): boolean {
    return this.phase === 'countdown' || this.phase === 'play';
  }

  // ---- joining and leaving

  join(rawName: unknown, token: string | undefined, watch = false): JoinResult {
    const back = this.resume(token, watch);
    if (back) {
      // a new page counts its commands from one again, and has let go of everything
      this.lines.delete(back.id);
      this.minds.delete(back.id);
      this.world?.letGo(back.id);
      return back;
    }
    this.makeRoom(watch);
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // many paws: whoever turns up in the middle of a night joins in there and then
    const player = this.newSeat(rawName, 'Mouse', this.phase !== 'finale', watch);
    this.players.set(player.id, player);
    if (!player.spectator && this.phase !== 'lobby') this.enrol(player.id);
    return { id: player.id, token: player.token, resumed: false };
  }

  private enrol(id: string): void {
    if (!this.stats.has(id)) this.stats.set(id, { id, jobs: 0, cheese: 0, spotted: 0, squeaks: 0, bonks: 0, rescues: 0 });
    if (this.playing && this.world && !this.world.mice.has(id)) this.world.add(id);
  }

  /** A human joining a full match takes a bot's place. A watcher never costs a bot its seat. */
  private makeRoom(watch: boolean): void {
    if (watch || this.phase === 'lobby' || this.phase === 'finale') return;
    if (this.participants().length < MAX_PLAYERS) return;
    const bot = [...this.players.values()].reverse().find((p) => p.bot);
    if (bot) this.remove(bot.id);
  }

  /** Socket closed. A mouse in a running match is kept for a reconnect (and steered by a bot meanwhile). */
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
    if (this.canAddBot(by)) this.newBot();
  }

  private newBot(): void {
    const bot = this.botSeat(BOT_NAMES, 'Mouse');
    this.players.set(bot.id, bot);
  }

  /** Nobody is left: clear the house (bots included) so the next visitor finds an open lobby. */
  reset(): void {
    this.players.clear();
    this.toLobby();
  }

  private remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.lines.delete(id);
    this.minds.delete(id);
    if (p.spectator || this.phase === 'lobby' || this.phase === 'finale') return;
    this.world?.remove(id);
    if (this.participants().length === 0) this.toLobby();
  }

  /** A player would rather watch: their mouse goes home. */
  protected override unseat(p: Seated): void {
    p.spectator = true;
    this.world?.remove(p.id);
    this.lines.delete(p.id);
  }

  // ---- the match

  /** What the host picks: in the lobby only. */
  configure(by: string, nights?: number, level?: Level): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (nights !== undefined && (NIGHTS_CHOICES as readonly number[]).includes(nights)) this.settings.nights = nights;
    if (level !== undefined && (LEVELS as readonly string[]).includes(level)) this.settings.level = level;
  }

  start(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (this.participants().length < MIN_PLAYERS) return;
    this.gameNo++;
    this.stats.clear();
    this.nights = [];
    this.result = null;
    this.nightResult = null;
    this.tries = 0;
    this.begin(1);
    this.log.start(this.participants());
  }

  private begin(night: number): void {
    // whoever has been waiting gets a seat now, and bots make up the crew
    this.promote();
    while (this.participants().length < MIN_CREW) this.newBot();
    this.go = night === this.night ? this.go + 1 : 1;
    this.night = night;
    this.tries++;
    const ids = this.participants().map((p) => p.id);
    this.big = ids.length >= BIG_CREW;
    this.world = new World(houseOf(night, this.big), ids, this.stats, this.rng, this.settings.level);
    for (const id of ids) this.enrol(id);
    for (const line of this.lines.values()) line.queue.length = 0;
    this.minds.clear();
    this.phase = 'countdown';
    this.countLeft = Math.round(COUNTDOWN_MS / TICK_MS);
    this.botThinkMs = 0;
  }

  private endNight(how: Ending): void {
    const w = this.world!;
    const home = how === 'home';
    const leftMs = Math.max(0, Math.round(w.house.ms - w.playMs));
    this.nightResult = {
      no: this.night,
      how,
      stars: [home, home && leftMs >= w.house.ms * STAR_LEFT, home && w.peak <= STAR_NOISE],
      leftMs,
      peak: Math.round(w.peak),
      cheese: w.eaten,
      of: w.house.cheese.length,
      go: this.go,
    };
    this.nights[this.night - 1] = this.nightResult;
    const { stars, cheese, of, go } = this.nightResult;
    this.log.round({ night: this.night, go, ended: how, stars: stars.filter(Boolean).length, cheese: `${cheese}/${of}` });
    this.phase = 'roundover';
    this.phaseLeftMs = ROUND_END_MS;
  }

  private afterNight(): void {
    if (this.nightResult?.how !== 'home') this.begin(this.night);
    else if (this.night < this.settings.nights) this.begin(this.night + 1);
    else this.finish();
  }

  private finish(): void {
    this.phase = 'finale';
    this.phaseLeftMs = FINALE_MS;
    const standings = [...this.stats.values()].filter((s) => this.players.has(s.id)).sort((a, b) => b.jobs - a.jobs || b.cheese - a.cheese || a.spotted - b.spotted);
    this.result = { nights: this.nights, standings };
    this.log.end({ nights: this.nights.length }, standings.map(({ id, jobs, cheese, spotted, squeaks, bonks, rescues }) => ({ id, stats: { jobs, cheese, spotted, squeaks, bonks, rescues } })));
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.night = 0;
    this.go = 0;
    this.world = null;
    this.nightResult = null;
    this.result = null;
    this.nights = [];
    this.lines.clear();
    this.minds.clear();
    this.settleLobby();
  }

  // ---- commands

  /**
   * A player's command. With a `stamp` it waits for the tick it names, where the player's own
   * screen has already done it; without one (a script) it is done as it arrives. `seen` is the
   * tick their screen was showing.
   */
  command(id: string, cmd: Cmd, stamp?: Stamp, seen?: number): void {
    const { world } = this;
    if (!world || !this.playing || !world.mice.has(id)) return;
    // nobody has seen a tick that has not been
    const saw = seen === undefined ? undefined : Math.min(seen, this.tick);
    if (!stamp) return world.command(id, cmd, this.phase === 'play', saw);
    let line = this.lines.get(id);
    if (!line) this.lines.set(id, (line = newLine()));
    enqueue(line, this.tick, stamp, { cmd, seen: saw });
  }

  private applyDue(world: World, live: boolean): void {
    for (const [id, line] of this.lines) for (const q of due(line, this.tick)) world.command(id, q.act.cmd, live, q.act.seen);
  }

  /** Bots, and the mice of humans who dropped off, look after themselves. */
  private autopilot(world: World): void {
    this.botThinkMs -= TICK_MS;
    if (this.botThinkMs > 0) return;
    this.botThinkMs = BOT_THINK_MS;
    for (const m of world.mice.values()) {
      const p = this.players.get(m.id);
      if (p && !p.bot && p.connected) continue;
      m.seen = null;
      for (const cmd of think(world, m, this.minds, this.rng, this.tick)) world.command(m.id, cmd, true);
    }
  }

  // ---- time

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
    const { world } = this;
    if (world && this.playing) {
      const live = this.phase === 'play';
      this.applyDue(world, live);
      if (live) this.autopilot(world);
      world.step(this.tick, live);
      if (!live) {
        if (--this.countLeft <= 0) this.phase = 'play';
      } else if (world.over) this.endNight(world.over);
    } else if (this.phase === 'roundover') {
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) this.afterNight();
    } else if (this.phase === 'finale') {
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) this.toLobby();
    }
  }

  // ---- what goes over the wire

  viewFor(id: string): StateView {
    const players: PlayerView[] = [...this.players.values()].map(seatView);
    return {
      game: this.gameNo, phase: this.phase, selfId: id, hostId: this.hostId(), players, settings: { ...this.settings },
      night: this.night, nights: this.settings.nights, tries: this.tries, go: this.go, big: this.big, nightResult: this.nightResult, result: this.result,
    };
  }

  /** True while there is something to send snapshots about. */
  get live(): boolean {
    return !!this.world && (this.playing || this.world.fx.length > 0);
  }

  /** Drains the events: call once per broadcast, then `snapFor` for each player. */
  frame(): Frame | null {
    const { world } = this;
    if (!world) return null;
    const away = (id: string): boolean => {
      const p = this.players.get(id);
      return !p || (!p.bot && !p.connected);
    };
    return { fx: world.drainFx(), mice: world.miceList(away), items: world.itemList(), pets: world.petList(), prize: world.prizeSnap(), cheese: world.cheese.map((c) => (c ? '1' : '0')).join('') };
  }

  /** Everything a player's own screen needs to carry their mouse forward from here. Forgets the slack: once per snapshot. */
  private selfFor(id: string, world: World): SelfSnap | null {
    const m = world.mice.get(id);
    if (!m) return null;
    const { x, y, ix, iy, hold, ox, oy, stun, kx, ky, safe, cage } = m;
    const it = world.items[hold];
    const mates = it ? world.holders(hold).filter((o) => o !== m) : [];
    return {
      ...told(this.lines.get(id)), k: this.tick, x, y, ix, iy, hold, ox, oy, stun, kx, ky, safe, cage,
      ...(it ? { item: [it.x, it.y, it.vx, it.vy, mates.reduce((s, o) => s + o.ix, 0), mates.reduce((s, o) => s + o.iy, 0), mates.length] as SelfSnap['item'] } : {}),
    };
  }

  /** What one player is told: everybody, and their own mouse in full. */
  snapFor(id: string, frame: Frame): SnapMessage | null {
    const { world } = this;
    if (!world) return null;
    return {
      type: 'snap',
      simTimeMs: Math.round(this.simTimeMs),
      k: this.tick,
      cd: this.phase === 'countdown' ? Math.round(this.countLeft * TICK_MS) : 0,
      left: Math.max(0, Math.round(world.house.ms - world.playMs)),
      noise: Math.round(world.noise * 10) / 10,
      stir: Math.round(world.stir),
      mice: frame.mice,
      items: frame.items,
      pets: frame.pets,
      prize: frame.prize,
      pads: world.pads,
      open: world.openBits(),
      cheese: frame.cheese,
      ...(world.ending ? { end: world.ending } : {}),
      me: this.selfFor(id, world),
      fx: frame.fx,
    };
  }
}
