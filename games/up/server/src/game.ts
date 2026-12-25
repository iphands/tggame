/**
 * The whole game as a pure state machine: no sockets, no timers, no wall clock. `index.ts` feeds
 * it commands and elapsed time, and asks it what to send.
 */
import { Roster, seatView, type Joined, type Seated } from '@tggame/base/party/roster';
import { due, enqueue, newLine, told, type Line } from '@tggame/base/server/stamped';
import { places, took } from '@tggame/base/server/stats';
import type { Stamp } from '@tggame/base/shared/stamp';
import { AWAY_MS, COUNTDOWN_MS, FINALE_MS, LAST_CALL_MS, LOOKS, MAX_CATCH_UP_MS, MAX_PLAYERS, MIN_PLAYERS, OVER_MS, PLAYER_COLORS, PLEASED_MS, ROUND_MS, TICK_MS } from '../../shared/src/constants.js';
import type { SnapMessage } from '../../shared/src/protocol.js';
import type { Cmd } from '../../shared/src/sim.js';
import { ZONES } from '../../shared/src/layouts.js';
import { build, type Rope } from '../../shared/src/tower.js';
import type { CatSnap, Fx, Phase, ResultView, SelfSnap, StateView } from '../../shared/src/types.js';
import { BOT_NAMES } from './names.js';
import { World } from './world.js';

/** Players plus watchers a server will hold on to. */
const MAX_PEOPLE = 32;
export type JoinResult = Joined | 'full';
type Player = Seated & { look?: number; wins?: number };
/** What everybody is told alike, worked out once a broadcast. */
export type Frame = { cats: CatSnap[]; crumbs: [number, number][]; ropes: Rope[]; gone: number[]; fx: Fx[] };

export class Game extends Roster<Player> {
  phase: Phase = 'lobby';
  gameNo = 0;
  world: World | null = null;
  /** Boxes to come back to after a long fall, or not. */
  boxes = true;
  /** Which layout of each zone this round's tower has. */
  tower: number[] = [0, 0, 0];
  /** Fixed ticks run so far. Never reset, so snapshots stay in order and a stamp always means one tick. */
  tick = 0;
  result: ResultView | null = null;

  private acc = 0;
  /** Ticks left of whatever is on now: whole ticks, so a screen counts the very same ones. */
  private leftTicks = 0;
  /** What the round's clock shows, in ms: it stops when the round is over. */
  private clockMs = 0;
  /** Ticks since the round was over, or -1. */
  private out = -1;
  /** Has a person got to the top, and the clock been cut short for the rest? */
  private called = false;
  /** The last tick that somebody was here and still climbing. */
  private climbedAt = 0;
  private readonly lines = new Map<string, Line<Cmd>>();

  constructor(rng: () => number = Math.random) {
    super(rng, MAX_PLAYERS, PLAYER_COLORS);
  }

  get simTimeMs(): number {
    return this.tick * TICK_MS;
  }
  /** Is there a tower with cats on it? */
  get live(): boolean {
    return this.phase === 'countdown' || this.phase === 'play' || this.phase === 'over';
  }

  // ---- joining and leaving

  join(rawName: unknown, token: string | undefined, watch = false): JoinResult {
    const back = this.resume(token, watch);
    if (back) {
      // a new page counts its commands from one again, and has let go of everything
      this.lines.delete(back.id);
      this.world?.letGo(back.id);
      return back;
    }
    this.makeRoom(watch);
    if (this.players.size >= MAX_PEOPLE) return 'full';
    // whoever turns up in the middle of a round starts there and then, from the ground
    const p: Player = this.newSeat(rawName, 'Cat', this.phase !== 'finale', watch);
    p.look = Math.floor(this.rng() * LOOKS);
    this.players.set(p.id, p);
    if (!p.spectator && this.live) this.world?.add(p.id);
    return { id: p.id, token: p.token, resumed: false };
  }

  /** Somebody joining a full round takes a bot's place. A watcher never costs a bot its seat. */
  private makeRoom(watch: boolean): void {
    if (watch || !this.live || this.participants().length < MAX_PLAYERS) return;
    const bot = [...this.players.values()].reverse().find((p) => p.bot);
    if (bot) this.remove(bot.id);
  }

  /** Socket closed. A cat on the tower sits where it is until its player is back. */
  drop(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (!this.live || p.spectator) return this.remove(id);
    p.connected = false;
    this.lines.delete(id);
    this.world?.letGo(id);
  }
  leave(id: string): void {
    this.remove(id);
  }

  /** What a player's cat looks like. Between rounds, or it would be somebody else half way up. */
  setLook(id: string, n: number): void {
    const p = this.players.get(id);
    if (p && this.phase === 'lobby') p.look = n % LOOKS;
  }
  setBoxes(by: string, on: boolean): void {
    if (this.phase === 'lobby' && by === this.hostId()) this.boxes = on;
  }

  addBot(by: string): void {
    if (!this.canAddBot(by)) return;
    const bot: Player = this.botSeat(BOT_NAMES, 'Cat');
    bot.look = Math.floor(this.rng() * LOOKS);
    this.players.set(bot.id, bot);
  }

  /** Nobody is left: an open lobby for whoever comes next. */
  reset(): void {
    this.players.clear();
    this.toLobby();
  }

  private remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.lines.delete(id);
    this.world?.remove(id);
    if (this.live && !p.spectator && !this.participants().length) this.toLobby();
  }

  /** A player would rather watch: their cat goes home. */
  protected override unseat(p: Player): void {
    p.spectator = true;
    this.lines.delete(p.id);
    this.world?.remove(p.id);
  }

  // ---- a round

  start(by: string): void {
    if (this.phase !== 'lobby' || by !== this.hostId()) return;
    this.promote();
    if (this.participants().length < MIN_PLAYERS) return;
    this.gameNo++;
    this.result = null;
    this.lines.clear();
    this.out = -1;
    this.called = false;
    this.climbedAt = this.tick;
    // a tower unlike the last one, floor for floor
    this.tower = this.tower.map((was, z) => (this.gameNo === 1 ? Math.floor(this.rng() * ZONES[z].layouts.length) : (was + 1 + Math.floor(this.rng() * (ZONES[z].layouts.length - 1))) % ZONES[z].layouts.length));
    this.world = new World(build(this.tower), this.participants().map((p) => p.id), this.rng, this.boxes);
    this.clockMs = ROUND_MS;
    this.enter('countdown', COUNTDOWN_MS);
    this.log.start(this.participants());
  }

  private enter(phase: Phase, ms: number): void {
    this.phase = phase;
    this.leftTicks = Math.round(ms / TICK_MS);
  }

  protected toLobby(): void {
    this.phase = 'lobby';
    this.world = null;
    this.result = null;
    this.lines.clear();
    this.settleLobby();
  }

  private finish(): void {
    const w = this.world!;
    w.close();
    const winner = w.tops[0] ?? null;
    this.result = { winner, standings: w.standings() };
    const won = winner && this.players.get(winner);
    if (won) won.wins = (won.wins ?? 0) + 1;
    this.out = 0;
    this.enter('over', OVER_MS);
    const { standings } = this.result;
    const place = places(standings, (s) => s.ms === null ? `${s.h}/${s.best}` : s.id);
    this.log.end({ winner: this.log.name(winner) }, standings.map(({ id, h, ms, tally }, i) => ({ id, place: place[i], stats: { height: h, top: ms === null ? 'no' : took(ms), falls: tally.falls, boops: tally.boops } })));
  }

  /** Is there any person left to wait for? Bots are not waited for, nor for long somebody who has dropped off or wandered off. */
  private climbing(): boolean {
    const left = this.participants().filter((p) => !p.bot && !this.world!.tops.includes(p.id));
    if (left.some((p) => p.connected && this.world!.idleMs(p.id) < AWAY_MS)) this.climbedAt = this.tick;
    // (a page that has lost its line is given as long to come back)
    return left.some((p) => !p.connected) ? (this.tick - this.climbedAt) * TICK_MS < AWAY_MS : left.length > 0 && this.climbedAt === this.tick;
  }
  /** Somebody is at the top: is the round over, or do the rest get their chance? With only bots up there, nobody is kept waiting and the clock is left alone. */
  private lastCall(): boolean {
    const { tops } = this.world!;
    const waits = this.climbing();
    if (!tops.length) return false;
    if (!this.called && tops.some((id) => !this.players.get(id)?.bot)) {
      this.called = true;
      this.leftTicks = Math.min(this.leftTicks, Math.round(LAST_CALL_MS / TICK_MS));
    }
    // (whoever is first with nobody left to wait for is told so by the ending itself)
    return !waits && (tops.length < 2 || tops.every((id) => this.players.get(id)?.bot || this.world!.topMs(id) >= PLEASED_MS));
  }

  /** A player's command. With a `stamp` it waits for the tick it names, where their own page has already done it. */
  command(id: string, cmd: Cmd, stamp?: Stamp): void {
    if (!this.live || !this.world?.climbers.has(id)) return;
    if (!stamp) return this.world.command(id, cmd, this.phase !== 'countdown');
    let line = this.lines.get(id);
    if (!line) this.lines.set(id, (line = newLine()));
    enqueue(line, this.tick, stamp, cmd);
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
    if (this.phase === 'lobby') return;
    if (world && this.live) {
      const go = this.phase !== 'countdown';
      world.begin(this.tick);
      for (const [id, line] of this.lines) for (const q of due(line, this.tick)) world.command(id, q.act, go);
      if (go) {
        for (const p of this.players.values()) if (p.bot) world.think(p.id, (id) => !this.players.get(id)?.bot);
        world.step();
      }
    }
    this.leftTicks--;
    if (this.out >= 0) this.out++;
    const done = this.phase === 'play' && this.lastCall();
    if (this.phase === 'play') this.clockMs = Math.max(0, Math.round(this.leftTicks * TICK_MS));
    if (this.phase === 'play' && (done || this.leftTicks <= 0)) this.finish();
    else if (this.leftTicks > 0) return;
    else if (this.phase === 'countdown') this.enter('play', ROUND_MS);
    else if (this.phase === 'over') this.enter('finale', FINALE_MS);
    else this.toLobby();
  }

  // ---- what goes over the wire

  viewFor(id: string): StateView {
    return { game: this.gameNo, phase: this.phase, selfId: id, hostId: this.hostId(), boxes: this.boxes, tower: this.tower, players: [...this.players.values()].map((p) => ({ ...seatView(p), look: p.look ?? 0, wins: p.wins ?? 0 })), tops: this.world?.tops ?? [], result: this.result };
  }

  /** What everybody is told alike. Forgets the news: once a broadcast. */
  frame(): Frame | null {
    const { world } = this;
    if (!this.live || !world) return null;
    return { cats: world.snaps((id) => !this.players.get(id)?.connected), crumbs: [...world.deck.crumbs], ropes: world.deck.ropes, gone: [...world.taken.keys()], fx: world.news() };
  }

  /** What one player is told: everybody, and their own cat in full. Forgets the slack: once per snapshot. */
  snapFor(id: string, frame: Frame): SnapMessage {
    const cat = this.world?.climbers.get(id)?.cat;
    const me: SelfSnap | null = cat ? { ...told(this.lines.get(id)), cat } : null;
    return { type: 'snap', simTimeMs: Math.round(this.simTimeMs), k: this.tick, cd: this.phase === 'countdown' ? this.leftTicks : 0, left: this.clockMs, out: this.phase === 'over' ? this.out : -1, ...frame, me };
  }
}
