/**
 * One round of sumo: the ring, the bodies on it and the power-ups lying on it.
 * Pure and deterministic: time comes from `step`, chance from the RNG it is given.
 */
import {
  ARENA,
  BUMPER_EVERY_MS,
  BUMPER_FIRST_MS,
  BUMPER_KICK,
  BUMPER_MIN_POP,
  BUMPER_R,
  BUMPER_RIM_MARGIN,
  BUMPER_RESTITUTION,
  BUMPER_SPACING,
  DASH_CD_MS,
  DEFAULT_KNOCKBACK,
  FALL_MARGIN,
  FLAG_FEATHER,
  FLAG_GREASE,
  FLAG_HEAVY,
  FLAG_OVER,
  HIT_SPEED,
  MAX_POWERS,
  OUT_VARIANTS,
  POWER_EVERY_MS,
  POWER_MS,
  POWER_R,
  POWER_RING_SHARE,
  POWER_SPACING,
  POWERS,
  PUSH_MEMORY_MS,
  TICK_MS,
  ringRadius,
  type Knockback,
} from '../../shared/src/constants.js';
import type { Rng } from '@tggame/base/shared/rng';
import {
  applyDash,
  applyShove,
  bodyRadius,
  collideBodies,
  collideBumper,
  dashMult,
  knockMasses,
  offRing,
  restitutionOf,
  startPos,
  stepBody,
  tuning,
  type BodyState,
  type Ring,
} from '../../shared/src/sim.js';
import type { BumperSnap, Fx, PlayerStats, PowerSnap } from '../../shared/src/types.js';

export type Body = BodyState & {
  id: string;
  alive: boolean;
  /** Sim time this body may dash again. */
  dashAt: number;
  /** Sim time each power (an index into `POWERS`) stops being carried; 0 is none. */
  until: number[];
  /** The last body to bump this one, and when: they get the credit if it falls soon after. */
  pusher: string;
  pushedAt: number;
};

export type PowerUp = { id: number; kind: number; x: number; y: number };

/** A pinball bumper standing on the ring: fixed where it dropped, firing whatever touches it. */
export type Bumper = { id: number; x: number; y: number };

/** Whether this round's table gets bumpers, and how many it may hold at once. */
export type BumperPlan = { on: boolean; max: number };

/** The plain ring, the way it has always been. */
export const NO_BUMPERS: BumperPlan = { on: false, max: 0 };

const DT_S = TICK_MS / 1000;
const round1 = (n: number): number => Math.round(n * 10) / 10;

export class World {
  readonly cx = ARENA / 2;
  readonly cy = ARENA / 2;
  /** Milliseconds since the round began. */
  t = 0;
  readonly bodies: Body[] = [];
  powers: PowerUp[] = [];
  bumpers: Bumper[] = [];
  fx: Fx[] = [];
  private nextPower = 0;
  private nextPowerId = 1;
  private nextBumper = BUMPER_FIRST_MS;
  private nextBumperId = 1;

  constructor(
    ids: readonly string[],
    private readonly stats: Map<string, PlayerStats>,
    /** How bumps are shared out: the mode the host picked in the lobby. */
    readonly knockback: Knockback = DEFAULT_KNOCKBACK,
    /** Whether the table gets bumpers this round, and how many: worked out from the host's pick. */
    readonly bumperPlan: BumperPlan = NO_BUMPERS,
  ) {
    ids.forEach((id, i) => {
      const p = startPos(i, ids.length, this.cx, this.cy, ringRadius(0));
      this.bodies.push({ id, x: p.x, y: p.y, vx: 0, vy: 0, ax: this.cx, ay: this.cy, alive: true, dashAt: 0, until: [0, 0, 0, 0], pusher: '', pushedAt: -Infinity });
    });
  }

  /** The ring's radius right now. */
  get ringR(): number {
    return ringRadius(this.t);
  }

  get aliveCount(): number {
    let n = 0;
    for (const b of this.bodies) if (b.alive) n++;
    return n;
  }

  survivors(): Body[] {
    return this.bodies.filter((b) => b.alive);
  }

  body(id: string): Body | undefined {
    return this.bodies.find((b) => b.id === id);
  }

  /** The `FLAG_…` bits for whatever this body is carrying right now. */
  flagsOf(b: Body): number {
    return (
      (b.until[0] > this.t ? FLAG_HEAVY : 0) |
      (b.until[1] > this.t ? FLAG_GREASE : 0) |
      (b.until[2] > this.t ? FLAG_OVER : 0) |
      (b.until[3] > this.t ? FLAG_FEATHER : 0)
    );
  }

  setAim(id: string, x: number, y: number): void {
    const b = this.body(id);
    if (!b || !b.alive) return;
    b.ax = Math.min(ARENA, Math.max(0, x));
    b.ay = Math.min(ARENA, Math.max(0, y));
  }

  /** May this body dash right now? */
  canDash(b: Body): boolean {
    return b.alive && b.dashAt <= this.t;
  }

  /** Lunge. False when the body is out, cooling down, or has nowhere to go. */
  dash(id: string): boolean {
    const b = this.body(id);
    if (!b || !this.canDash(b)) return false;
    if (!applyDash(b, dashMult(this.flagsOf(b)))) return false;
    b.dashAt = this.t + DASH_CD_MS;
    this.fx.push(['dash', id]);
    return true;
  }

  /** Someone left for good: their body goes with them. */
  removeBody(id: string): void {
    const i = this.bodies.findIndex((b) => b.id === id);
    if (i >= 0) this.bodies.splice(i, 1);
  }

  /**
   * One tick. `live` is false during the countdown: bodies may slide and bump, but the ring holds
   * them in, nothing spawns and nobody falls.
   */
  step(rng: Rng, live: boolean): void {
    this.t += TICK_MS;
    const ringR = this.ringR;
    const ring: Ring = { cx: this.cx, cy: this.cy, r: ringR };

    for (const b of this.bodies) {
      if (!b.alive) continue;
      stepBody(b, this.flagsOf(b), DT_S);
      if (!live) this.holdIn(b, ringR);
    }

    // bodies meet bodies
    const alive = this.bodies.filter((b) => b.alive);
    const springy = restitutionOf(this.knockback);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const fa = this.flagsOf(a);
        const fb = this.flagsOf(b);
        const ta = tuning(fa);
        const tb = tuning(fb);
        // the mode's idea is worth mass: whoever holds its advantage shoves harder, and is shoved less
        const m = knockMasses(this.knockback, a, b, ring);
        const speed = collideBodies(a, b, bodyRadius(fa), bodyRadius(fb), ta.mass * m.a, tb.mass * m.b, springy);
        if (speed <= 0) continue;
        applyShove(this.knockback, a, b, speed);
        // last to bump gets the credit if one of them falls soon after
        a.pusher = b.id;
        a.pushedAt = this.t;
        b.pusher = a.id;
        b.pushedAt = this.t;
        if (speed > HIT_SPEED) this.fx.push(['hit', a.id, b.id, Math.round(speed)]);
      }
    }

    // bodies meet bumpers: the table fires whoever arrives fast enough. A pop is not a bump — it
    // never touches `pusher`, so the credit for a fall stays with the last body that earned it
    for (const b of alive) {
      for (const p of this.bumpers) {
        const pop = collideBumper(b, p.x, p.y, BUMPER_R, bodyRadius(this.flagsOf(b)), BUMPER_RESTITUTION, BUMPER_KICK, BUMPER_MIN_POP);
        if (pop > 0) this.fx.push(['bumperHit', p.id, b.id, Math.round(pop)]);
      }
    }

    if (!live) return;

    // the closing ring abandons whatever lies outside it
    this.powers = this.powers.filter((p) => Math.hypot(p.x - this.cx, p.y - this.cy) <= ringR);
    this.bumpers = this.bumpers.filter((p) => Math.hypot(p.x - this.cx, p.y - this.cy) <= ringR);
    this.spawnPowers(rng, ringR);
    this.spawnBumpers(rng, ringR);
    this.grabPowers();
    this.fallOut(rng, ringR);
  }

  /** During the countdown the rim is a wall: slide along it rather than fall. */
  private holdIn(b: Body, ringR: number): void {
    const dx = b.x - this.cx;
    const dy = b.y - this.cy;
    const d = Math.hypot(dx, dy);
    const wall = ringR - bodyRadius(this.flagsOf(b)) * 0.5;
    if (d <= wall) return;
    const nx = d > 0.001 ? dx / d : 1;
    const ny = d > 0.001 ? dy / d : 0;
    b.x = this.cx + nx * wall;
    b.y = this.cy + ny * wall;
    const outward = b.vx * nx + b.vy * ny;
    if (outward > 0) {
      b.vx -= outward * nx;
      b.vy -= outward * ny;
    }
  }

  private spawnPowers(rng: Rng, ringR: number): void {
    if (this.t < this.nextPower || this.powers.length >= MAX_POWERS) return;
    this.nextPower = this.t + POWER_EVERY_MS;
    const reach = ringR * POWER_RING_SHARE;
    for (let attempt = 0; attempt < 30; attempt++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * reach;
      const x = this.cx + Math.cos(a) * r;
      const y = this.cy + Math.sin(a) * r;
      const clear = (px: number, py: number): boolean =>
        this.bodies.every((b) => !b.alive || Math.hypot(b.x - px, b.y - py) > POWER_SPACING) &&
        this.powers.every((p) => Math.hypot(p.x - px, p.y - py) > POWER_SPACING);
      if (!clear(x, y)) continue;
      const kind = Math.floor(rng() * POWERS.length);
      const power = { id: this.nextPowerId++, kind, x: round1(x), y: round1(y) };
      this.powers.push(power);
      this.fx.push(['spawn', power.id, kind, power.x, power.y]);
      return;
    }
  }

  /**
   * Drop another bumper once the ring has started to close: never before, and never past the
   * round's share. It must sit wholly on the clay — clear of the straw, of the bodies, of the
   * bumpers already standing and of any power-up lying about — or the slot waits for the next one.
   */
  private spawnBumpers(rng: Rng, ringR: number): void {
    if (!this.bumperPlan.on || this.t < this.nextBumper || this.bumpers.length >= this.bumperPlan.max) return;
    this.nextBumper = this.t + BUMPER_EVERY_MS;
    const reach = ringR - BUMPER_R - BUMPER_RIM_MARGIN;
    if (reach <= 0) return; // the ring has closed too far to fit one; the next slot may yet
    for (let attempt = 0; attempt < 30; attempt++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * reach;
      const x = this.cx + Math.cos(a) * r;
      const y = this.cy + Math.sin(a) * r;
      const clear = (px: number, py: number): boolean =>
        this.bodies.every((b) => !b.alive || Math.hypot(b.x - px, b.y - py) > BUMPER_SPACING) &&
        this.bumpers.every((p) => Math.hypot(p.x - px, p.y - py) > BUMPER_SPACING) &&
        this.powers.every((p) => Math.hypot(p.x - px, p.y - py) > BUMPER_R + POWER_R);
      if (!clear(x, y)) continue;
      const bumper = { id: this.nextBumperId++, x: round1(x), y: round1(y) };
      this.bumpers.push(bumper);
      this.fx.push(['bumperSpawn', bumper.id, bumper.x, bumper.y]);
      return;
    }
  }

  private grabPowers(): void {
    for (let i = this.powers.length - 1; i >= 0; i--) {
      const p = this.powers[i];
      for (const b of this.bodies) {
        if (!b.alive) continue;
        if (Math.hypot(b.x - p.x, b.y - p.y) > bodyRadius(this.flagsOf(b)) + POWER_R) continue;
        b.until[p.kind] = this.t + POWER_MS[POWERS[p.kind]];
        this.powers.splice(i, 1);
        this.fx.push(['grab', p.id, b.id, p.kind]);
        const s = this.stats.get(b.id);
        if (s) s.powers++;
        break;
      }
    }
  }

  private fallOut(rng: Rng, ringR: number): void {
    for (const b of this.bodies) {
      if (!b.alive) continue;
      if (!offRing(b.x, b.y, this.cx, this.cy, ringR, FALL_MARGIN)) continue;
      b.alive = false;
      b.vx = b.vy = 0;
      const fell = this.stats.get(b.id);
      if (fell) fell.falls++;
      if (b.pusher && b.pusher !== b.id && this.t - b.pushedAt <= PUSH_MEMORY_MS) {
        const pusher = this.stats.get(b.pusher);
        if (pusher) pusher.kos++;
      }
      // which way it goes out is picked here, so every client draws the same fall
      this.fx.push(['ko', b.id, OUT_VARIANTS[Math.floor(rng() * OUT_VARIANTS.length)]]);
    }
  }

  // ---- what goes over the wire

  /** Every body still in the ring: `[id, x, y, vx, vy, ax, ay, flags, dashReady]`. */
  bodyList(): [string, number, number, number, number, number, number, number, number][] {
    return this.bodies
      .filter((b) => b.alive)
      .map((b) => [b.id, round1(b.x), round1(b.y), Math.round(b.vx), Math.round(b.vy), round1(b.ax), round1(b.ay), this.flagsOf(b), b.dashAt <= this.t ? 1 : 0]);
  }

  powerList(): PowerSnap[] {
    return this.powers.map((p) => [p.id, p.kind, p.x, p.y]);
  }

  /** Every bumper still standing on the ring: `[id, x, y]`. */
  bumperList(): BumperSnap[] {
    return this.bumpers.map((p) => [p.id, p.x, p.y]);
  }

  drainFx(): Fx[] {
    const fx = this.fx;
    this.fx = [];
    return fx;
  }
}
