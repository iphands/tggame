/**
 * One round on the court: the bodies, the snowballs in the air, and what a landing does (a hit
 * sends somebody to jail, a catch sends the thrower there and lets a teammate out, a hit from jail
 * frees the thrower). Pure: no sockets, no clocks, no chance. `Game` owns the ticks.
 */
import { CATCH_MS, HOLD_CAP_MS, TICK_MS, halfAt } from '../../shared/src/constants.js';
import {
  F_AWAY,
  applyCmd,
  catchable,
  landsOn,
  moverFlags,
  newMover,
  peakOf,
  placeIn,
  startSpots,
  stepMover,
  type Cmd,
  type Flight,
  type Mover,
} from '../../shared/src/sim.js';
import type { BallSnap, BodySnap, Fx, Standing } from '../../shared/src/types.js';

export type Body = Mover & {
  id: string;
  /** The tick it went to jail: whoever has been there longest is let out first. */
  jailedAt: number;
};

export type Ball = Flight & {
  id: number;
  owner: string;
  /** The owner's throw command (0 for a bot's, or one done as it arrived). */
  seq: number;
  team: 0 | 1;
};

/**
 * A landing on a player whose commands up to its tick are not all in yet: it waits for them
 * (`heard`), never longer than `HOLD_CAP_MS`.
 */
type Held = {
  ball: Ball;
  victim: string;
  /** The tick it is settled on at the latest. */
  until: number;
  /** They could have caught it, had they pressed in time: it came down right on them, and nothing stopped their arms. */
  couldCatch: boolean;
};

/** A catch pressed this many ticks before a landing (or on it) is in time for it. */
const CATCH_TICKS = Math.ceil(CATCH_MS / TICK_MS);
const HOLD_CAP_TICKS = Math.round(HOLD_CAP_MS / TICK_MS);

export class World {
  readonly bodies: Body[] = [];
  readonly balls: Ball[] = [];
  /** Ticks of play so far (not the count before it): the squeeze goes by it. */
  steps = 0;
  fx: Fx[] = [];
  private held: Held[] = [];
  /**
   * The newest tick a player's commands have been stamped for, of those the server has (Infinity
   * for a body nobody steers from afar: a bot, a dropped player). Stamps never go down and the
   * line keeps them in order, so once this passes a landing's tick nothing of theirs that could
   * change it is still on its way. `Game` keeps it.
   */
  heard: (id: string) => number = () => Infinity;

  constructor(
    teams: readonly { id: string; team: 0 | 1 }[],
    private readonly stats: Map<string, Standing>,
    /** Hands out snowball ids, unique for the whole server, so a screen never mixes two rounds' balls up. */
    private readonly nextBall: () => number,
  ) {
    for (const team of [0, 1] as const) {
      const ids = teams.filter((t) => t.team === team).map((t) => t.id);
      const spots = startSpots(team, ids.length);
      ids.forEach((id, i) => this.bodies.push({ ...newMover(team, spots[i].x, spots[i].y), id, jailedAt: 0 }));
    }
  }

  body(id: string): Body | undefined {
    return this.bodies.find((b) => b.id === id);
  }

  /** How deep each half is right now. */
  get half(): number {
    return halfAt(this.steps * TICK_MS);
  }

  /** Bodies of `team` still on the court (not in jail). */
  onCourt(team: number): number {
    let n = 0;
    for (const b of this.bodies) if (b.team === team && !b.jailed) n++;
    return n;
  }

  /** How many of `team` are in the round at all. */
  members(team: number): number {
    let n = 0;
    for (const b of this.bodies) if (b.team === team) n++;
    return n;
  }

  /**
   * Do one command for a body, on game tick `tick`. `live`: the round is on (in the count before
   * it only the stick and winding up do anything). A throw puts a ball in the air from this tick.
   */
  command(id: string, cmd: Cmd, tick: number, live: boolean, seq = 0): void {
    const b = this.body(id);
    if (!b) return;
    const { thr } = applyCmd(b, cmd, live);
    if (!thr) return;
    const ball: Ball = { ...thr, t0: tick, t1: tick + thr.ticks, peak: peakOf(thr), id: this.nextBall(), owner: id, seq, team: b.team };
    this.balls.push(ball);
    const st = this.stats.get(id);
    if (st) st.throws++;
    this.fx.push(['b', ...ballSnap(ball)]);
  }

  /** One tick on game tick `tick`. `live`: the round is on, so the squeeze closes and balls come down. */
  step(tick: number, live: boolean): void {
    const half = this.half;
    for (const b of this.bodies) stepMover(b, half);
    if (!live) return;
    this.steps++;
    for (let i = 0; i < this.balls.length; ) {
      const ball = this.balls[i];
      if (ball.t1 > tick) {
        i++;
        continue;
      }
      this.balls.splice(i, 1);
      this.land(ball, tick);
    }
    for (let i = 0; i < this.held.length; ) {
      const h = this.held[i];
      const victim = this.body(h.victim);
      if (victim && !victim.jailed && h.until > tick && this.heard(h.victim) <= h.ball.t1) {
        i++;
        continue;
      }
      this.held.splice(i, 1);
      if (victim && !victim.jailed) this.hit(h.ball, victim, tick);
      else this.fx.push(['l', h.ball.id]);
    }
  }

  /** A ball comes down: on the nearest enemy still on the court under it, or on the snow. */
  private land(ball: Ball, tick: number): void {
    let victim: Body | null = null;
    let best = Infinity;
    for (const b of this.bodies) {
      if (b.team === ball.team || b.jailed || !landsOn(ball.x1, ball.y1, b.x, b.y)) continue;
      const d = Math.hypot(b.x - ball.x1, b.y - ball.y1);
      if (d < best) [best, victim] = [d, b];
    }
    if (!victim) {
      this.fx.push(['l', ball.id]);
      return;
    }
    const close = catchable(ball.x1, ball.y1, victim.x, victim.y);
    if (victim.catchMs > 0 && close) return this.caught(ball, victim, tick);
    if (this.heard(victim.id) <= ball.t1) {
      this.held.push({ ball, victim: victim.id, until: tick + HOLD_CAP_TICKS, couldCatch: close && victim.diveMs <= 0 && victim.catchWaitMs <= 0 });
      return;
    }
    this.hit(ball, victim, tick);
  }

  /**
   * A catch that arrived late, stamped for tick `stampTick`: if a landing on this body is being
   * held, and the catch was in time for it on the player's own screen, it is a catch after all.
   */
  lateCatch(id: string, stampTick: number, tick: number): void {
    const i = this.held.findIndex((h) => h.victim === id && h.couldCatch && stampTick <= h.ball.t1 && stampTick > h.ball.t1 - CATCH_TICKS);
    if (i < 0) return;
    const [h] = this.held.splice(i, 1);
    const b = this.body(id);
    if (b && !b.jailed) this.caught(h.ball, b, tick);
  }

  private hit(ball: Ball, victim: Body, tick: number): void {
    this.jail(victim, tick);
    const thrower = this.body(ball.owner);
    const by = this.stats.get(ball.owner);
    if (by) by.hits++;
    // a hit from jail sets the thrower free
    let freed = '';
    if (thrower && thrower.jailed) {
      this.free(thrower);
      freed = thrower.id;
    }
    this.fx.push(['h', ball.id, victim.id, freed]);
  }

  private caught(ball: Ball, catcher: Body, tick: number): void {
    catcher.ball = true;
    catcher.catchMs = 0;
    catcher.scoopMs = 0;
    const st = this.stats.get(catcher.id);
    if (st) st.catches++;
    const thrower = this.body(ball.owner);
    if (thrower && !thrower.jailed) this.jail(thrower, tick);
    // the catcher's teammate longest in jail comes back
    let freed: Body | null = null;
    for (const b of this.bodies) if (b.team === catcher.team && b.jailed && (!freed || b.jailedAt < freed.jailedAt)) freed = b;
    if (freed) this.free(freed);
    this.fx.push(['c', ball.id, catcher.id, ball.owner, freed?.id ?? '']);
  }

  private jail(b: Body, tick: number): void {
    b.jailed = true;
    b.jailedAt = tick;
    b.ball = false;
    placeIn(b, this.half);
    const st = this.stats.get(b.id);
    if (st) st.outs++;
  }

  private free(b: Body): void {
    b.jailed = false;
    b.ball = false;
    placeIn(b, this.half);
    const st = this.stats.get(b.id);
    if (st) st.frees++;
  }

  removeBody(id: string): void {
    const i = this.bodies.findIndex((b) => b.id === id);
    if (i >= 0) this.bodies.splice(i, 1);
    this.held = this.held.filter((h) => h.victim !== id);
  }

  drainFx(): Fx[] {
    const fx = this.fx;
    this.fx = [];
    return fx;
  }

  bodyList(away: (id: string) => boolean): BodySnap[] {
    return this.bodies.map((b) => [b.id, Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10, moverFlags(b) | (away(b.id) ? F_AWAY : 0), Math.round(Math.atan2(b.fy, b.fx) * 100)]);
  }

  ballList(): BallSnap[] {
    return this.balls.map(ballSnap).concat(this.held.map((h) => ballSnap(h.ball)));
  }
}

export function ballSnap(b: Ball): BallSnap {
  const r = (v: number): number => Math.round(v * 10) / 10;
  return [b.id, b.owner, b.seq, r(b.x0), r(b.y0), r(b.x1), r(b.y1), b.t0, b.t1, r(b.peak)];
}
