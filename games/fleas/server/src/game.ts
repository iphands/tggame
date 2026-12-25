/**
 * The whole match as a pure state machine: no sockets, no timers, no wall clock. `index.ts` feeds
 * it player commands and elapsed time, and asks it what to send.
 */
import {
  BOT_SKILL_LEVELS,
  BOT_THINK_MS,
  CAT,
  COUNTDOWN_MS,
  DEFAULT_BOT_SKILL,
  DEFAULT_TURNS,
  DOG,
  FINALE_MS,
  MAX_PLAYERS,
  MIN_FLEAS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  ROUND_END_MS,
  ROUND_MS,
  TICK_MS,
  TURNS,
  type BotSkill,
} from '../../shared/src/constants.js';
import type { Cmd } from '../../shared/src/sim.js';
import type { SnapMessage } from '../../shared/src/protocol.js';
import type { FleaSnap, Fx, HoseSnap, Pair, PetSnap, Phase, PlayerView, ResultView, RoundResult, SelfSnap, Settings, Standing, StateView } from '../../shared/src/types.js';
import { Roster, seatView, type Joined, type Seated } from '@tggame/base/party/roster';
import { places, took } from '@tggame/base/server/stats';
import { MAX_CATCH_UP_MS } from '@tggame/base/shared/loop';
import { due, enqueue, newLine, told, type Line } from '@tggame/base/server/stamped';
import type { Stamp } from '@tggame/base/shared/stamp';
import { fleaThink, newFleaMind, newPetMind, petThink, type FleaMind, type PetMind } from './bots.js';
import { BOT_NAMES } from './names.js';
import { World } from './world.js';

/** Players plus spectators a server will hold on to. */
const MAX_PEOPLE = 32;
/** Whoever comes and goes, no match is longer than this. */
const MAX_ROUNDS = 24;

export type JoinResult = Joined | 'full';

/** One broadcast's worth of the round, worked out once and then given to each player with their own part. */
export type Frame = { fx: Fx[]; pets: [PetSnap, PetSnap]; fleas: FleaSnap[]; hose: HoseSnap; fur: [string, string]; furChanged: boolean };

export class Game extends Roster<Seated> {
  phase: Phase = 'lobby';
  /** Bumped each time a match starts. */
  gameNo = 0;
  /** 1-based round number; 0 in the lobby. */
  roundNo = 0;
  /** The round being played, or the last one played. */
  world: World | null = null;
  /** Fixed ticks run so far. Never reset, so snapshots stay in order and a stamp always means one tick. */
  tick = 0;
  readonly stats = new Map<string, Standing>();
  rounds: RoundResult[] = [];
  roundResult: RoundResult | null = null;
  result: ResultView | null = null;
  settings: Settings = { turns: DEFAULT_TURNS, botSkill: DEFAULT_BOT_SKILL };

  private acc = 0;
  private phaseLeftMs = 0;
  /** Ticks left of the count into the round: whole ticks, so a screen counts the very same ones. */
  private countLeft = 0;
  private botThinkMs = 0;
  /** Each human's stamped commands, waiting for the ticks they name; with each, what their screen was showing. */
  private readonly lines = new Map<string, Line<{ cmd: Cmd; seen?: number }>>();
  /** Screens that have just (re)joined: their next snapshot says how the fur is. */
  private readonly fresh = new Set<string>();
  private readonly fleaMinds = new Map<string, FleaMind>();
  private petMinds: [PetMind, PetMind] = [newPetMind(), newPetMind()];
  private furWas = '';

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
      // a new page counts its commands from one again, and has let go of everything
      this.lines.delete(back.id);
      this.fresh.add(back.id);
      this.world?.letGo(back.id);
      return back;
    }
    this.makeRoom(watch);
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // mid-match arrivals watch until the next round
    const player = this.newSeat(rawName, 'Flea', this.phase === 'lobby', watch);
    this.players.set(player.id, player);
    this.fresh.add(player.id);
    return { id: player.id, token: player.token, resumed: false };
  }

  /** A human joining a full match takes a bot's seat, at the next round. A watcher never costs a bot its seat. */
  private makeRoom(watch: boolean): void {
    if (watch || this.phase === 'lobby' || this.phase === 'finale') return;
    if (this.participants().length < MAX_PLAYERS) return;
    const bot = [...this.players.values()].reverse().find((p) => p.bot);
    if (bot) this.remove(bot.id);
  }

  /** Socket closed. A body in a running match is kept for a reconnect (and steered by a bot meanwhile). */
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
    const bot = this.botSeat(BOT_NAMES, 'Flea');
    this.players.set(bot.id, bot);
  }

  /** Nobody is left: clear the yard (bots included) so the next visitor finds an open lobby. */
  reset(): void {
    this.players.clear();
    this.toLobby();
  }

  private remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.lines.delete(id);
    this.fresh.delete(id);
    this.fleaMinds.delete(id);
    if (p.spectator || this.phase === 'lobby' || this.phase === 'finale') return;
    this.world?.remove(id);
    if (this.participants().length === 0) this.toLobby();
  }

  // ---- the match

  /** What the host picks: in the lobby only. */
  configure(by: string, turns?: number, botSkill?: BotSkill): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (turns !== undefined && (TURNS as readonly number[]).includes(turns)) this.settings.turns = turns;
    if (botSkill !== undefined && (BOT_SKILL_LEVELS as readonly string[]).includes(botSkill)) this.settings.botSkill = botSkill;
  }

  start(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    if (this.participants().length < MIN_PLAYERS) return;
    this.gameNo++;
    this.stats.clear();
    this.rounds = [];
    this.result = null;
    this.roundResult = null;
    this.roundNo = 0;
    this.nextRound();
    this.log.start(this.participants());
  }

  /** The people who are here to play (not bots, not dropped). */
  private humans(): Seated[] {
    return this.participants().filter((p) => !p.bot && p.connected);
  }

  private turnsOf(id: string): number {
    const st = this.stats.get(id);
    return st ? st.cat + st.dog : 0;
  }

  /**
   * How many rounds are still to come after this one. Three or more people: until everybody has
   * had their turns, two at a time. Two people are the pair every round, and swap. One plays each
   * animal beside a bot, and then a round as a flea.
   */
  private roundsToCome(): number {
    const all = this.humans();
    const { turns } = this.settings;
    if (all.length <= 2) return Math.max(0, 2 * turns + (all.length === 1 ? 1 : 0) - this.roundNo);
    let owed = 0;
    for (const p of all) owed += Math.max(0, turns - this.turnsOf(p.id));
    return Math.min(Math.ceil(owed / 2), MAX_ROUNDS - this.roundNo);
  }

  /** Who are the cat and the dog next: the people who have been it least, each as the one they have been less. */
  private pickPair(): Pair {
    const all = this.humans();
    const bots = this.participants().filter((p) => p.bot);
    if (all.length >= 2) {
      const [a, b] = all
        .map((p, i) => ({ id: p.id, i, n: this.turnsOf(p.id) }))
        .sort((x, y) => x.n - y.n || x.i - y.i);
      const lean = (id: string): number => (this.stats.get(id)?.cat ?? 0) - (this.stats.get(id)?.dog ?? 0);
      return lean(a.id) > lean(b.id) ? [b.id, a.id] : [a.id, b.id];
    }
    const me = all[0]?.id;
    const last = this.roundNo >= 2 * this.settings.turns + 1;
    if (!me || last) return [bots[0]?.id ?? '', bots[1]?.id ?? ''];
    return this.roundNo % 2 ? [me, bots[0]?.id ?? ''] : [bots[0]?.id ?? '', me];
  }

  private nextRound(): void {
    // whoever has been waiting gets a seat now, and bots make up the fleas
    this.promote();
    while (this.participants().length < Math.min(MAX_PLAYERS, MIN_FLEAS + 2)) this.newBot();
    this.roundNo++;
    const seated = this.participants();
    for (const p of seated) if (!this.stats.has(p.id)) this.stats.set(p.id, { id: p.id, sips: 0, knocked: 0, jumps: 0, cat: 0, dog: 0, picked: 0 });
    const pair = this.pickPair();
    const cat = this.stats.get(pair[CAT]);
    const dog = this.stats.get(pair[DOG]);
    if (cat) cat.cat++;
    if (dog) dog.dog++;
    this.world = new World(pair, seated.map((p) => p.id).filter((id) => !pair.includes(id)), this.stats, this.rng);
    this.world.remote = (id) => {
      const p = this.players.get(id);
      return !!p && !p.bot && p.connected && this.lines.has(id);
    };
    for (const line of this.lines.values()) line.queue.length = 0;
    this.fleaMinds.clear();
    this.petMinds = [newPetMind(), newPetMind()];
    this.furWas = '';
    this.phase = 'countdown';
    this.countLeft = Math.round(COUNTDOWN_MS / TICK_MS);
    this.botThinkMs = 0;
  }

  private endRound(bath: boolean): void {
    const w = this.world!;
    this.roundResult = {
      no: this.roundNo,
      pair: [w.pair[0], w.pair[1]],
      bath,
      itch: Math.min(100, Math.round((w.itch / w.cap) * 100)),
      lastedMs: Math.round(Math.min(ROUND_MS, w.playMs)),
      drank: w.bugs.map((b) => ({ id: b.id, sips: Math.round(b.sips) })).sort((a, b) => b.sips - a.sips),
      picked: [w.picked[0], w.picked[1]],
    };
    this.rounds.push(this.roundResult);
    const { pair, itch, lastedMs } = this.roundResult;
    this.log.round({ cat: this.log.name(pair[CAT]), dog: this.log.name(pair[DOG]), bath, itch, lasted: took(lastedMs) });
    this.phase = 'roundover';
    this.phaseLeftMs = ROUND_END_MS;
  }

  private finish(): void {
    this.phase = 'finale';
    this.phaseLeftMs = FINALE_MS;
    const standings = [...this.stats.values()].filter((s) => this.players.has(s.id)).map((s) => ({ ...s, sips: Math.round(s.sips) })).sort((a, b) => b.sips - a.sips || a.knocked - b.knocked);
    // the best pair with a person in it: bath time beats none, then the least itchy, then the longest lasting
    const human = (r: RoundResult): boolean => r.pair.some((id) => this.players.get(id)?.bot === false);
    const best = this.rounds.filter(human).sort((a, b) => Number(b.bath) - Number(a.bath) || (a.bath ? a.itch - b.itch : b.lastedMs - a.lastedMs))[0];
    this.result = { bestPair: best ?? null, bestFlea: standings[0]?.sips > 0 ? standings[0].id : '', rounds: this.rounds, standings };
    const place = places(standings, (s) => `${s.sips}/${s.knocked}`);
    this.log.end({ winner: this.log.name(this.result.bestFlea) }, standings.map(({ id, sips, knocked, jumps, picked }, i) => ({ id, place: place[i], stats: { sips, knocked, jumps, picked } })));
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.roundNo = 0;
    this.world = null;
    this.roundResult = null;
    this.result = null;
    this.rounds = [];
    this.lines.clear();
    this.fleaMinds.clear();
    this.settleLobby();
  }

  // ---- commands

  /**
   * A player's command. With a `stamp` it waits for the tick it names, where the player's own
   * screen has already done it; without one (a script) it is done as it arrives. `seen` is the
   * tick their screen was drawing the others at.
   */
  command(id: string, cmd: Cmd, stamp?: Stamp, seen?: number): void {
    const world = this.world;
    if (!world || (this.phase !== 'countdown' && this.phase !== 'play')) return;
    if (!world.petOf(id) && !world.bug(id)) return; // somebody watching has nothing to steer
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

  /** Bots, and the bodies of humans who dropped off, play by themselves. */
  private autopilot(world: World, live: boolean): void {
    this.botThinkMs -= TICK_MS;
    if (this.botThinkMs > 0) return;
    this.botThinkMs = BOT_THINK_MS;
    const auto = (id: string): boolean => {
      const p = this.players.get(id);
      return !p || p.bot || !p.connected;
    };
    const skill = this.settings.botSkill;
    for (const kind of [CAT, DOG] as const) {
      if (!auto(world.pair[kind])) continue;
      for (const cmd of petThink(world, kind, this.petMinds[kind], this.rng, live, this.tick, skill)) world.commandPet(world.pets[kind], cmd, live);
    }
    for (const b of world.bugs) {
      if (!auto(b.id)) continue;
      let mind = this.fleaMinds.get(b.id);
      if (!mind) this.fleaMinds.set(b.id, (mind = newFleaMind()));
      for (const cmd of fleaThink(world, b, mind, this.rng, live, this.tick, skill)) world.command(b.id, cmd, live);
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
    const world = this.world;
    if (world && (this.phase === 'countdown' || this.phase === 'play')) {
      const live = this.phase === 'play';
      this.applyDue(world, live);
      this.autopilot(world, live);
      world.step(this.tick, live);
      if (!live) {
        if (--this.countLeft <= 0) this.phase = 'play';
      } else if (world.over) this.endRound(world.over === 'bath');
    } else if (this.phase === 'roundover') {
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) {
        if (this.roundsToCome() > 0) this.nextRound();
        else this.finish();
      }
    } else if (this.phase === 'finale') {
      this.phaseLeftMs -= TICK_MS;
      if (this.phaseLeftMs <= 0) this.toLobby();
    }
  }

  // ---- what goes over the wire

  viewFor(id: string): StateView {
    const players: PlayerView[] = [...this.players.values()].map(seatView);
    return {
      game: this.gameNo,
      phase: this.phase,
      selfId: id,
      hostId: this.hostId(),
      players,
      settings: { ...this.settings },
      round: this.roundNo,
      rounds: this.phase === 'lobby' ? 0 : this.roundNo + (this.phase === 'finale' ? 0 : this.roundsToCome()),
      pair: this.world ? [this.world.pair[0], this.world.pair[1]] : ['', ''],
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
      return !p || (!p.bot && !p.connected);
    };
    const fur = world.furText();
    const furIs = fur.join();
    const furChanged = furIs !== this.furWas;
    this.furWas = furIs;
    return { fx: world.drainFx(), pets: world.petList(away), fleas: world.fleaList(away), hose: world.hoseSnap(), fur, furChanged };
  }

  /** Everything a player's own screen needs to carry their body forward from here. Forgets the slack: once per snapshot. */
  private selfFor(id: string, world: World): SelfSnap | null {
    const p = world.petOf(id);
    const b = p ? undefined : world.bug(id);
    if (!p && !b) return null;
    const t = { ...told(this.lines.get(id)), k: this.tick };
    if (p) return { r: 'pet', ...t, kind: p.kind, x: p.x, y: p.y, vx: p.vx, vy: p.vy, a: p.a, ix: p.ix, iy: p.iy, act: p.act, t: [p.actMs, p.groomWait, p.scratchWait], u: p.u, v: p.v, carry: p.carry };
    const { air } = b!;
    return { r: 'flea', ...t, on: b!.on, u: b!.u, v: b!.v, ix: b!.ix, iy: b!.iy, f: b!.f, sip: b!.sip, wait: b!.wait, air: air ? [air.f, air.u, air.v, air.ms, air.total] : null, sips: Math.floor(b!.sips) };
  }

  /** What one player is told: everybody, their own body in full, and the fur when it has changed. */
  snapFor(id: string, frame: Frame): SnapMessage | null {
    const world = this.world;
    if (!world) return null;
    const fresh = this.fresh.delete(id);
    return {
      type: 'snap',
      simTimeMs: Math.round(this.simTimeMs),
      k: this.tick,
      cd: this.phase === 'countdown' ? Math.round(this.countLeft * TICK_MS) : 0,
      left: Math.max(0, Math.round(ROUND_MS - world.playMs)),
      itch: Math.round(world.itch),
      cap: world.cap,
      pets: frame.pets,
      fleas: frame.fleas,
      hose: frame.hose,
      me: this.selfFor(id, world),
      ...(fresh || frame.furChanged ? { fur: frame.fur } : {}),
      fx: frame.fx,
    };
  }
}
