/**
 * The whole game as a pure state machine: no sockets, no timers, no wall clock. `index.ts` feeds
 * it player actions and elapsed time, and asks it what to send.
 */
import {
  BEAST_START_CLEAR,
  BOT_HEARS_CREAK,
  BOT_THINK_MS,
  COUNTDOWN_MS,
  CUTSCENE_MS,
  DEFAULT_MODE,
  ESCAPE_CLOCK_MS,
  LAST_CLOCK_MS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  MODES,
  PLAYER_COLORS,
  SIGHT_R,
  SPEEDS,
  TICK_MS,
  TILE,
  tasksFor,
  viewTicks,
} from '../../shared/src/constants.js';
import type { GameMap, Spot } from '../../shared/src/map.js';
import { MAPS } from '../../shared/src/maps.js';
import type { SnapMessage } from '../../shared/src/protocol.js';
import { sees } from '../../shared/src/sim.js';
import type { BodySnap, Fx, Mode, Phase, PlayerView, ResultView, SelfSnap, Settings, Side, StateView } from '../../shared/src/types.js';
import { Roster, seatView, shuffle, type Joined, type Seated } from '@tggame/base/party/roster';
import { BOT_NAMES, Bots } from './bots.js';
import { World, type Body, type Rng } from './world.js';
import { pick } from '@tggame/base/shared/rng';
import { MAX_CATCH_UP_MS } from '@tggame/base/shared/loop';
import { due, enqueue, newLine, told, type Line } from '@tggame/base/server/stamped';
import type { Fields } from '@tggame/base/server/stats';
import type { Stamp } from '@tggame/base/shared/stamp';

/** Players plus spectators a server will hold on to. */
const MAX_PEOPLE = 48;

type Player = Seated;
/** A player's controls: stick and the two buttons. */
type Ctl = { x: number; y: number; boost: boolean; act: boolean };
/** A catch is shown for this many ticks, exactly: every screen counts the same ones. */
const HOLD_TICKS = Math.round(CUTSCENE_MS / TICK_MS);

export type JoinResult = Joined | 'full';

/** One broadcast's worth of the round, worked out once and then cut down for each player. */
export type Frame = { fx: Fx[]; noisy: boolean };

export class Game extends Roster<Player> {
  phase: Phase = 'lobby';
  /** Bumped each time a round starts. */
  gameNo = 0;
  settings: Settings = { mode: DEFAULT_MODE, map: -1, speed: 0 };
  /** The speed setting of the round being played. */
  private speedNo = 0;
  /** The map of the round being played, or of the last one. */
  private mapNo = -1;
  private exitNo = 0;
  /** The round being played, or the last one played. */
  world: World | null = null;
  /** Fixed ticks run so far, and the time they add up to. Never reset, so snapshots stay in order. */
  tick = 0;
  simTimeMs = 0;

  private acc = 0;
  /** Clock left on the round, and what it started with. */
  private clockMs = 0;
  private roundClockMs = 0;
  /** Ticks left of the count before the round starts. */
  private countLeft = 0;
  private botThinkMs = 0;
  /** Ticks left of the pause while a catch is shown, and how many catches have been shown. */
  private holdTicks = 0;
  private shown = 0;
  /** Each seat's round trip as the server measured it, in ms. */
  private pings = new Map<string, number>();
  /** Each human's stamped controls, waiting for the ticks they name. */
  private lines = new Map<string, Line<Ctl>>();
  private bots = new Bots();
  /** Cousins the round started with. */
  private cousinsAtStart = 0;
  private result: ResultView | null = null;
  /** How often each player has started a round as the Beast, so it goes round. */
  private beastTurns = new Map<string, number>();

  constructor(
    rng: Rng = Math.random,
    /** The maps this table can play. Tests give it the house they know their way about. */
    private readonly maps: GameMap[] = MAPS,
  ) {
    super(rng, MAX_PLAYERS, PLAYER_COLORS);
  }

  /** Changes whenever the state the players are sent may have changed without a message from them. */
  get rev(): string {
    return `${this.phase}:${this.gameNo}:${this.world?.sidesRev ?? 0}`;
  }

  // ---- joining and leaving

  join(rawName: unknown, token: string | undefined, watch = false): JoinResult {
    const back = this.resume(token, watch);
    if (back) {
      // a new page counts its commands from one again, and has its thumbs off whatever the bot was doing
      this.lines.delete(back.id);
      this.world?.setInput(back.id, 0, 0, false, false);
      return back;
    }
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // arrivals during a round watch it, and are in the next one
    const player: Player = this.newSeat(rawName, 'Cousin', this.phase === 'lobby', watch);
    this.players.set(player.id, player);
    return { id: player.id, token: player.token, resumed: false };
  }

  /** Socket closed. A body in a running round is kept for a reconnect (and driven by a bot meanwhile). */
  drop(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'finale' || p.spectator) this.remove(id);
    else {
      p.connected = false;
      this.world?.setView(id, 0);
      // what it had waiting was for hands that are gone: the bot takes over from here
      const line = this.lines.get(id);
      if (line) line.queue.length = 0;
    }
  }

  /** The player chose to go: the seat is given up for good. */
  leave(id: string): void {
    this.remove(id);
  }

  /**
   * A watcher has no seat and no body, and so is sent the whole house. Giving up a body
   * mid-round is the same as leaving the round.
   */
  protected override unseat(p: Player): void {
    p.spectator = true;
    if (this.phase !== 'finale') this.leaveRound(p.id);
  }

  addBot(by: string): void {
    if (!this.canAddBot(by)) return;
    const bot = this.botSeat(BOT_NAMES, 'Cousin');
    this.players.set(bot.id, bot);
  }

  /** Nobody is left: clear the table (bots included) so the next visitor finds an open lobby. */
  reset(): void {
    this.players.clear();
    this.beastTurns.clear();
    this.toLobby();
  }

  // ---- game flow

  configure(by: string, mode?: Mode, map?: number, speed?: number): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (mode !== undefined && MODES.includes(mode)) this.settings.mode = mode;
    if (speed !== undefined && Number.isInteger(speed) && speed >= 0 && speed < SPEEDS.length) this.settings.speed = speed;
    if (map !== undefined && Number.isInteger(map) && map >= -1 && map < this.maps.length) this.settings.map = map;
  }

  start(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (this.participants().length < MIN_PLAYERS) return;
    this.gameNo++;
    this.result = null;
    const ids = this.participants().map((p) => p.id);
    // the Beast is whoever has had the fewest turns, by lot among them
    const fewest = Math.min(...ids.map((id) => this.beastTurns.get(id) ?? 0));
    const pool = ids.filter((id) => (this.beastTurns.get(id) ?? 0) === fewest);
    const beast = pick(this.rng, pool);
    this.beastTurns.set(beast, fewest + 1);
    this.cousinsAtStart = ids.length - 1;
    const mode = this.settings.mode;
    // by lot, never the same map twice running
    let mapNo = this.settings.map;
    while (mapNo < 0 || (this.settings.map < 0 && mapNo === this.mapNo && this.maps.length > 1)) mapNo = Math.floor(this.rng() * this.maps.length);
    this.mapNo = mapNo;
    const map = this.maps[mapNo];
    // which of the map's two exits opens first, by lot
    this.exitNo = Math.floor(this.rng() * map.exits.length);
    const spots = shuffle(
      map.tasks.map((_, i) => i),
      this.rng,
    ).slice(0, tasksFor(this.cousinsAtStart));
    // seats in the hall are dealt by lot too
    this.world = new World(mode, [beast, ...shuffle(ids.filter((id) => id !== beast), this.rng)], beast, spots.sort((a, b) => a - b), map, this.beastStart(map), this.exitNo, SPEEDS[this.settings.speed].x);
    this.speedNo = this.settings.speed;
    this.bots = new Bots();
    this.roundClockMs = this.clockMs = mode === 'escape' ? ESCAPE_CLOCK_MS : LAST_CLOCK_MS;
    this.phase = 'countdown';
    // at least the one tick, in which nothing moves
    this.countLeft = Math.max(1, Math.round(COUNTDOWN_MS / TICK_MS));
    this.holdTicks = 0;
    this.lines.clear();
    this.shown = 0;
    this.botThinkMs = 0;
    this.log.start(this.participants());
  }

  /**
   * Where the Beast starts this round: by lot among the den and the places Cousins will want to
   * go, leaving out any in sight of where a Cousin starts or too near one.
   */
  private beastStart(map: GameMap): Spot {
    const fair = [map.den, ...map.pills, ...map.tasks].filter((at) =>
      map.cousinStarts.every((s) => Math.hypot(s.x - at.x, s.y - at.y) >= BEAST_START_CLEAR * TILE && !sees(map, at.x, at.y, s.x, s.y)),
    );
    return fair.length ? pick(this.rng, fair) : map.den;
  }

  /**
   * For looking at a catch on a private server: stands a Cousin right beside a Beast that is
   * loose, so the next tick catches them. Never called in play (see `DEBUG_CATCH` in `index.ts`).
   */
  debugCatch(): boolean {
    const world = this.world;
    const beast = world?.beasts().find((b) => b.heldMs <= 0 && b.convertMs <= 0);
    const cousin = world?.cousins()[0];
    if (this.phase !== 'play' || !world || !beast || !cousin) return false;
    cousin.x = beast.x + 10;
    cousin.y = beast.y;
    world.settle(cousin);
    beast.catchWaitMs = 0;
    return true;
  }

  /**
   * The seat's round trip, as the server measured it (never what the page claims): how late that
   * player sees everybody else, which is what a catch of theirs is judged by.
   */
  notePing(id: string, rttMs: number): void {
    this.pings.set(id, rttMs);
    const p = this.players.get(id);
    // a body the bot is driving for somebody who dropped off sees the present, as any bot does
    this.world?.setView(id, p && !p.bot && p.connected ? viewTicks(rttMs) : 0);
  }

  /**
   * A player's controls. Whatever they claim, the stick is cut to length 1 and the server does the
   * moving. With a `stamp` they wait for the tick it names, where the player's own screen has
   * already done them; without one (a bot, a script) they are done as they arrive.
   */
  input(id: string, x: number, y: number, boost: boolean, act: boolean, stamp?: Stamp): void {
    const world = this.world;
    if (!world || (this.phase !== 'countdown' && this.phase !== 'play')) return;
    if (!stamp) return world.setInput(id, x, y, boost, act);
    if (!world.body(id)) return; // somebody watching has nothing to steer
    let line = this.lines.get(id);
    if (!line) this.lines.set(id, (line = newLine()));
    enqueue(line, this.tick, stamp, { x, y, boost, act });
  }

  /** Do the stamped controls that are due. Every tick, also while the round stands still, so nothing piles up. */
  private applyDue(world: World): void {
    for (const [id, line] of this.lines) {
      for (const q of due(line, this.tick)) world.setInput(id, q.act.x, q.act.y, q.act.boost, q.act.act);
    }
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
    if (!world) return;
    if (this.phase === 'countdown') {
      this.applyDue(world);
      world.rest();
      if (--this.countLeft <= 0) this.phase = 'play';
    } else if (this.phase === 'play') {
      this.applyDue(world);
      // a catch is being shown: the whole round stands still, clock and all, and is judged after
      if (this.holdTicks > 0) {
        world.rest();
        if (--this.holdTicks === 0) this.judge(world);
        return;
      }
      this.autopilot(world);
      const told = world.fx.length;
      world.step(this.rng);
      // heard right here, once each: the events are gone as soon as they have been sent to the players
      for (const e of world.fx.slice(told)) if (e[0] === 'n') this.bots.hear(e[1], e[2], e[3] > 0 ? 1 : BOT_HEARS_CREAK, this.rng);
      this.clockMs -= TICK_MS;
      // a catch by a Beast (not a Cousin turned because the Beast walked out) stops everything
      const caught = world.catches.slice(this.shown).some((c) => c.by !== '');
      this.shown = world.catches.length;
      if (caught) this.holdTicks = HOLD_TICKS;
      else this.judge(world);
    }
  }

  /** Bots, and the bodies of humans who dropped off, play by themselves. */
  private autopilot(world: World): void {
    this.botThinkMs -= TICK_MS;
    if (this.botThinkMs > 0) return;
    this.botThinkMs = BOT_THINK_MS;
    for (const b of world.bodies) {
      const p = this.players.get(b.id);
      if (p && (p.bot || !p.connected)) this.bots.think(world, b, this.rng, BOT_THINK_MS);
    }
  }

  /** Is the round over? */
  private judge(world: World): void {
    const free = world.cousins().length;
    // Escape goes on until nobody is left in the house to catch: everyone still free must get out
    const out = world.escaped.length > 0;
    if (free === 0) return out ? this.finish(world, 'cousins', 'escaped') : this.finish(world, 'beasts', 'caught');
    // every Beast walked out: nothing left to run from
    if (world.beasts().length === 0) return this.finish(world, 'cousins', 'last');
    if (world.mode === 'last' && free === 1 && this.cousinsAtStart > 1) return this.finish(world, 'cousins', 'last');
    if (this.clockMs <= 0) {
      if (world.mode === 'last') return this.finish(world, 'cousins', 'clock');
      // whoever got out got out, even if others ran out of time
      return out ? this.finish(world, 'cousins', 'escaped') : this.finish(world, 'beasts', 'clock');
    }
  }

  private finish(world: World, winner: ResultView['winner'], why: ResultView['why']): void {
    this.phase = 'finale';
    this.result = {
      mode: world.mode,
      winner,
      why,
      survivors: world.cousins().map((b) => b.id),
      escaped: [...world.escaped],
      firstBeast: world.firstBeast,
      catches: [...world.catches],
      tookMs: Math.round(world.timeMs),
    };
    this.log.end({ winner, why }, world.bodies.map((b) => ({ id: b.id, stats: this.fateOf(world, b) })));
  }

  /** What became of somebody this round, for the log: a Cousin who got out, was caught or is still free, or the first Beast. */
  private fateOf(world: World, b: Body): Fields {
    const caught = world.catches.find((c) => c.who === b.id);
    return {
      role: b.id === world.firstBeast ? 'beast' : 'cousin',
      // nobody caught a Cousin who had to stand in for a Beast that left
      fate: b.id === world.firstBeast ? undefined : b.out ? 'escaped' : caught ? (caught.by ? 'caught' : 'turned') : 'free',
      by: caught?.by ? this.log.name(caught.by) : undefined,
      catches: world.catches.filter((c) => c.by === b.id).length,
    };
  }

  private remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.beastTurns.delete(id);
    if (p.spectator || this.phase === 'lobby' || this.phase === 'finale') return;
    this.leaveRound(id);
  }

  /** Take a body out of the round that is on, and see whether the round can go on without it. */
  private leaveRound(id: string): void {
    this.lines.delete(id);
    const world = this.world;
    if (!world) return;
    world.remove(id, this.rng);
    // a round needs somebody on each side
    if (world.bodies.length < 2) this.toLobby();
    else if (this.phase === 'play') this.judge(world);
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.world = null;
    this.result = null;
    this.lines.clear();
    this.settleLobby();
  }

  // ---- what goes over the wire

  viewFor(id: string): StateView {
    const players: PlayerView[] = [...this.players.values()].map(seatView);
    const world = this.world;
    const sides: Record<string, Side> = {};
    if (world) for (const b of world.bodies) sides[b.id] = b.out ? 'x' : b.ghost ? 'g' : b.role === 'beast' ? 'b' : 'c';
    return {
      game: this.gameNo,
      phase: this.phase,
      selfId: id,
      hostId: this.hostId(),
      players,
      settings: { ...this.settings },
      round: world ? { seq: this.gameNo, mode: world.mode, map: this.mapNo, speed: this.speedNo, exit: this.exitNo, clockMs: this.roundClockMs, tasks: world.tasks.map((t) => t.spot), sides, firstBeast: world.firstBeast } : null,
      result: this.result,
    };
  }

  /** True while there is something to send snapshots about. */
  get live(): boolean {
    return !!this.world && (this.phase === 'countdown' || this.phase === 'play' || this.world.fx.length > 0);
  }

  /** Drains the events: call once per broadcast, then `snapFor` for each player. */
  frame(): Frame | null {
    if (!this.world) return null;
    const fx = this.world.drainFx();
    return { fx, noisy: fx.some((e) => e[0] === 'n') };
  }

  /** May `viewer` see `b`? Their own side always; the other side only in sight, with no wall between. */
  private visible(world: World, viewer: Body | undefined, b: Body): boolean {
    if (b.out) return false;
    // the dead see everything; the living never see the dead
    if (!viewer || viewer.out || viewer.ghost || this.phase === 'finale') return true;
    if (b.ghost) return false;
    if (viewer.role === b.role) return true;
    return b.portalMs <= 0 && sees(world.map, viewer.x, viewer.y, b.x, b.y, SIGHT_R);
  }

  /** Everything a player's own screen needs to carry their body forward from here. Forgets the slack: once per snapshot. */
  private selfFor(world: World, b: Body): SelfSnap {
    return {
      ...told(this.lines.get(b.id)),
      k: this.tick,
      still: this.phase === 'countdown' ? this.countLeft : this.holdTicks,
      f: world.flags(b),
      x: b.x,
      y: b.y,
      ix: b.ix,
      iy: b.iy,
      held: (b.boostHeld ? 1 : 0) | (b.actHeld ? 2 : 0),
      e: b.energy,
      on: b.boosting ? 1 : 0,
      t: [b.boostMs, b.boostWaitMs, b.dashMs, b.dashWaitMs, b.hurtMs, b.heldMs, b.convertMs, b.creakMs, b.windedMs].map((ms) => Math.max(0, ms)) as SelfSnap['t'],
      ...(b.flingMs > 0 ? { fl: [b.flingMs, b.flingX, b.flingY] as [number, number, number] } : {}),
      ...(b.ghost && b.bumpWaitMs > 0 ? { bw: Math.round(b.bumpWaitMs) } : {}),
      dread: world.dread(b),
    };
  }

  /** What one player is told: the bodies they can see and the events they would know of. */
  snapFor(id: string, frame: Frame): SnapMessage | null {
    const world = this.world;
    if (!world) return null;
    const me = world.body(id);
    const seen = new Set<string>();
    const bodies: BodySnap[] = [];
    for (const b of world.bodies) {
      if (!this.visible(world, me, b)) continue;
      seen.add(b.id);
      bodies.push([b.id, Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10, world.flags(b), Math.round(Math.atan2(b.fy, b.fx) * 100)]);
    }
    const all = !me || me.out || me.ghost;
    const near = (i: number): boolean => !!me && sees(world.map, me.x, me.y, world.map.portals[i].x, world.map.portals[i].y, SIGHT_R);
    const fx: Fx[] = [];
    for (const e of frame.fx) {
      if (e[0] === 'l' || e[0] === 's') {
        if (seen.has(e[1])) fx.push(e);
      } else if (e[0] === 't') {
        if (all || me.role === 'beast' || near(e[2]) || near(e[3])) fx.push(e);
      } else if (e[0] === 'n') {
        if (me?.role === 'beast') fx.push(e);
      } else if (e[0] === 'e') {
        if (e[1] === id) fx.push(e);
      } else if (e[0] === 'k') {
        if (seen.has(e[2])) fx.push(e);
      } else {
        fx.push(e);
      }
    }
    if (frame.noisy && me?.working) fx.push(['h']);
    return {
      type: 'snap',
      simTimeMs: Math.round(this.simTimeMs),
      cd: this.phase === 'countdown' ? Math.round(this.countLeft * TICK_MS) : 0,
      go: this.phase === 'finale' ? 0 : Math.max(0, Math.round(world.heldLeft())),
      w: this.phase === 'finale' ? 0 : Math.round(world.windedLeft()),
      hold: Math.round(this.holdTicks * TICK_MS),
      rt: world.steps,
      bodies,
      me: me ? this.selfFor(world, me) : null,
      pl: world.pillBits(),
      tk: world.tasks.map((t) => (t.progress >= 1 ? 100 : Math.floor(t.progress * 100))),
      fx,
    };
  }
}
