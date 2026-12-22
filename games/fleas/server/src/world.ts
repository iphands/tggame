/**
 * One round in the yard: the cat and the dog, the fleas on them, the fur, the itch, the hose and
 * the tap, and what a lick, a nuzzle, a scratch and a soak do. Pure: no sockets, no clocks, and
 * chance only from the injected RNG. `Game` owns the ticks.
 */
import {
  CAT,
  DOG,
  FUR_COLS,
  FUR_ROWS,
  GROOM_REACH,
  GROOM_SLACK,
  HOLD_CAP_MS,
  JUMP_R,
  JUMP_SLACK,
  KNOCK_MAX,
  KNOCK_MIN,
  KNOCK_MS,
  LICK_R,
  NUZZLE_R,
  PATCH_MS,
  REEL,
  REGROW_MS,
  ROUND_MS,
  SIP_PER_S,
  SPRAY_MS,
  SPRAY_R,
  SPUTTER_MS,
  TAP_FIRST_MS,
  TAP_WAIT_MS,
  TICK_MS,
  itchCap,
  type Kind,
} from '../../shared/src/constants.js';
import {
  DID_GROOM,
  DID_JUMP,
  DID_SCRATCH,
  DID_TAP,
  F_AWAY,
  F_CRAWL,
  F_KNOCKED,
  F_SIP,
  GRASS,
  P_AWAY,
  P_CARRY,
  STRIKE_LICK,
  STRIKE_NUZZLE,
  STRIKE_SCRATCH,
  STRIKE_SOAK,
  applyFleaCmd,
  applyPetCmd,
  crawls,
  drinks,
  fleaAt,
  frameOf,
  grips,
  isNeck,
  keepIn,
  newFlea,
  newPet,
  noseOf,
  patchAt,
  stepFlea,
  stepPet,
  toWorld,
  type Cmd,
  type Flea,
  type Pet,
  type Yard,
} from '../../shared/src/sim.js';
import type { FleaSnap, Fx, HoseSnap, Pair, PetSnap, Standing } from '../../shared/src/types.js';

export type Bug = Flea & {
  id: string;
  /** Drops drunk this round. */
  sips: number;
  /** In the air because it was knocked off, not because it jumped. */
  knocked: boolean;
};

/** Something that has landed on an animal, and the fleas whose screens have not shown it land yet. */
type Strike = {
  kind: number;
  /** The animal it landed on (a frame), and where on it. */
  on: number;
  u: number;
  v: number;
  /** Who did it: the cat 0, the dog 1, the water 2. */
  by: number;
  tick: number;
  waiting: Set<string>;
};

const HOLD_CAP_TICKS = Math.round(HOLD_CAP_MS / TICK_MS);

export class World {
  readonly pets: [Pet, Pet] = [newPet(CAT), newPet(DOG)];
  readonly bugs: Bug[] = [];
  /** How much is left in each patch of each animal's fur, 0 to 1. */
  readonly fur: [Float32Array, Float32Array];
  itch = 0;
  readonly cap: number;
  /** Ms of play so far (not the count before it). */
  playMs = 0;
  hose = { x: REEL.x as number, y: REEL.y as number };
  /** Before the tap works, and since it was turned (-1: off). */
  tapMs = TAP_FIRST_MS;
  waterMs = -1;
  /** Fleas each animal has got off (a soak counts for both). */
  readonly picked: [number, number] = [0, 0];
  fx: Fx[] = [];
  private strikes: Strike[] = [];
  /**
   * Is this flea steered from afar, so that what lands on it waits for its own screen to show it?
   * Not a bot, nor a dropped player. `Game` answers.
   */
  remote: (id: string) => boolean = () => false;
  /** The newest tick each such flea has seen, by the commands of theirs that have been done. */
  private readonly seen = new Map<string, number>();

  constructor(
    /** Who steers the cat and the dog ('' when nobody does). */
    readonly pair: Pair,
    fleas: readonly string[],
    private readonly stats: Map<string, Standing>,
    private readonly rng: () => number,
  ) {
    const n = FUR_COLS * FUR_ROWS;
    this.fur = [new Float32Array(n).fill(1), new Float32Array(n).fill(1)];
    this.cap = itchCap(fleas.length);
    fleas.forEach((id, i) => {
      const kind = (i % 2) as Kind;
      const on = frameOf(kind);
      const at = keepIn(on, (rng() * 2 - 1) * 95, (rng() * 2 - 1) * 45, 0.8);
      this.bugs.push({ ...newFlea(on, at.u, at.v), id, sips: 0, knocked: false });
    });
  }

  bug(id: string): Bug | undefined {
    return this.bugs.find((b) => b.id === id);
  }

  /** The animal this player steers, if one. */
  petOf(id: string): Pet | undefined {
    const i = this.pair.indexOf(id);
    return id && i >= 0 ? this.pets[i] : undefined;
  }

  get yard(): Yard {
    return { hoseX: this.hose.x, hoseY: this.hose.y, tapReady: this.tapReady };
  }
  get tapReady(): boolean {
    return this.tapMs <= 0 && this.waterMs < 0;
  }

  /** Has the round been decided? 'bath': they made it. 'itch': the fleas win. */
  get over(): 'bath' | 'itch' | null {
    return this.itch >= this.cap ? 'itch' : this.playMs >= ROUND_MS - 1e-6 ? 'bath' : null;
  }

  // ---------------------------------------------------------------- commands

  /** Do one command, for whatever body this player has. `seen`: the tick their screen was showing when they made it. */
  command(id: string, cmd: Cmd, live: boolean, seen?: number): void {
    const pet = this.petOf(id);
    if (pet) {
      this.commandPet(pet, cmd, live);
      return;
    }
    const b = this.bug(id);
    if (!b) return;
    if (cmd.k === 'jump' && cmd.f !== b.on) cmd = this.inReach(b, cmd);
    if (applyFleaCmd(b, cmd, live) & DID_JUMP) {
      b.knocked = false;
      this.fx.push(['j', id, b.on]);
      const st = this.stats.get(id);
      if (st && b.on !== GRASS && b.air!.f !== b.on) st.jumps++;
    }
    if (seen !== undefined) this.seen.set(id, Math.max(this.seen.get(id) ?? 0, seen));
  }

  commandPet(pet: Pet, cmd: Cmd, live: boolean): void {
    applyPetCmd(pet, cmd, this.yard, live);
  }

  /**
   * A jump to another frame lands where the player saw it would: the animal was drawn a moment
   * ago, so it may be a little further than a jump goes by now. One that is much too far falls
   * short, on the grass.
   */
  private inReach(b: Bug, cmd: Extract<Cmd, { k: 'jump' }>): Cmd {
    const at = fleaAt(b, this.pets);
    const kept = keepIn(cmd.f, cmd.x, cmd.y);
    const to = toWorld(cmd.f, kept.u, kept.v, this.pets);
    const d = Math.hypot(to.x - at.x, to.y - at.y);
    if (d <= JUMP_R + JUMP_SLACK) return cmd;
    return { k: 'jump', f: GRASS, x: at.x + ((to.x - at.x) / d) * JUMP_R, y: at.y + ((to.y - at.y) / d) * JUMP_R };
  }

  // ---------------------------------------------------------------- a tick

  /** One tick on game tick `tick`. `live`: the round is on, so fleas drink and things land. */
  step(tick: number, live: boolean): void {
    for (const p of this.pets) {
      const did = stepPet(p);
      if (did & DID_GROOM) this.groomed(p, tick);
      if (did & DID_SCRATCH) this.strike(STRIKE_SCRATCH, frameOf(p.kind), 0, 0, p.kind, tick);
      if (did & DID_TAP) {
        this.waterMs = 0;
        this.fx.push(['t']);
      }
    }
    const dog = this.pets[DOG];
    if (dog.carry) this.hose = noseOf(dog, DOG);
    for (const b of this.bugs) {
      stepFlea(b);
      if (!b.air) b.knocked = false;
    }
    if (!live) return;
    this.playMs += TICK_MS;
    this.water(tick);
    this.settle(tick);
    this.drink();
  }

  private drink(): void {
    const at = new Set<number>();
    for (const b of this.bugs) {
      if (!drinks(b)) continue;
      const kind = (b.on - 1) as Kind;
      const i = patchAt(kind, b.u, b.v);
      at.add(kind * 1000 + i);
      const fur = this.fur[kind];
      if (fur[i] <= 0) continue;
      fur[i] = Math.max(0, fur[i] - TICK_MS / PATCH_MS);
      const sip = (SIP_PER_S * TICK_MS) / 1000;
      b.sips += sip;
      this.itch += sip;
      const st = this.stats.get(b.id);
      if (st) st.sips += sip;
    }
    // fur nobody is drinking from comes back
    for (const kind of [CAT, DOG] as const) {
      const fur = this.fur[kind];
      for (let i = 0; i < fur.length; i++) if (fur[i] < 1 && !at.has(kind * 1000 + i)) fur[i] = Math.min(1, fur[i] + TICK_MS / REGROW_MS);
    }
  }

  private water(tick: number): void {
    if (this.waterMs < 0) {
      this.tapMs = Math.max(0, this.tapMs - TICK_MS);
      return;
    }
    const was = this.waterMs;
    this.waterMs += TICK_MS;
    if (was < SPUTTER_MS && this.waterMs >= SPUTTER_MS) {
      this.fx.push(['w']);
      for (const p of this.pets) if (Math.hypot(p.x - this.hose.x, p.y - this.hose.y) <= SPRAY_R) this.strike(STRIKE_SOAK, frameOf(p.kind), 0, 0, 2, tick);
    }
    if (this.waterMs >= SPUTTER_MS + SPRAY_MS) {
      this.waterMs = -1;
      this.tapMs = TAP_WAIT_MS;
      this.pets[DOG].carry = false;
      this.hose = { x: REEL.x, y: REEL.y };
    }
  }

  /** A lick or a nuzzle lands on the friend, if they are still about where they were when it was aimed. */
  private groomed(p: Pet, tick: number): void {
    const on = frameOf(p.kind === CAT ? DOG : CAT);
    const at = toWorld(on, p.u, p.v, this.pets);
    const nose = noseOf(p, p.kind);
    if (Math.hypot(at.x - nose.x, at.y - nose.y) > GROOM_REACH + GROOM_SLACK) return;
    this.strike(p.kind === CAT ? STRIKE_LICK : STRIKE_NUZZLE, on, p.u, p.v, p.kind, tick);
  }

  private strike(kind: number, on: number, u: number, v: number, by: number, tick: number): void {
    const s: Strike = { kind, on, u, v, by, tick, waiting: new Set() };
    this.fx.push(['s', kind, on, Math.round(u), Math.round(v), by]);
    // whoever is steered from afar is judged when their own screen has shown it land
    for (const b of this.bugs) if (this.remote(b.id) && (this.seen.get(b.id) ?? 0) < tick) s.waiting.add(b.id);
    for (const b of this.bugs) if (!s.waiting.has(b.id)) this.judge(s, b);
    if (s.waiting.size) this.strikes.push(s);
  }

  /** The strikes still waiting on somebody's screen. */
  private settle(tick: number): void {
    for (const s of this.strikes) {
      for (const id of s.waiting) {
        const b = this.bug(id);
        if (b && this.remote(id) && (this.seen.get(id) ?? 0) < s.tick && tick < s.tick + HOLD_CAP_TICKS) continue;
        s.waiting.delete(id);
        if (b) this.judge(s, b);
      }
    }
    this.strikes = this.strikes.filter((s) => s.waiting.size > 0);
  }

  /** Does this strike take this flea, as it is now? In the air it is safe. */
  private judge(s: Strike, b: Bug): void {
    if (b.on !== s.on || b.air) return;
    const d = Math.hypot(b.u - s.u, b.v - s.v);
    const takes =
      s.kind === STRIKE_SOAK
      || (s.kind === STRIKE_LICK && d <= LICK_R)
      || (s.kind === STRIKE_NUZZLE && d <= NUZZLE_R && !grips(b))
      || (s.kind === STRIKE_SCRATCH && isNeck((s.on - 1) as Kind, b.u) && !grips(b));
    if (takes) this.knock(b, s.by);
  }

  /** Off it comes, out onto the grass. */
  private knock(b: Bug, by: number): void {
    const at = toWorld(b.on, b.u, b.v, this.pets);
    const p = this.pets[b.on - 1];
    const a = Math.atan2(at.y - p.y, at.x - p.x) + (this.rng() - 0.5) * 1.6;
    const far = KNOCK_MIN + this.rng() * (KNOCK_MAX - KNOCK_MIN);
    let to = keepIn(GRASS, at.x + Math.cos(a) * far, at.y + Math.sin(a) * far);
    // against a fence, it is flung back over the animal instead
    if (Math.hypot(to.u - at.x, to.v - at.y) < KNOCK_MIN * 0.7) to = keepIn(GRASS, at.x - Math.cos(a) * far, at.y - Math.sin(a) * far);
    b.air = { f: b.on, u: b.u, v: b.v, ms: 0, total: KNOCK_MS };
    b.on = GRASS;
    b.u = to.u;
    b.v = to.v;
    b.wait = KNOCK_MS + 250;
    b.knocked = true;
    const st = this.stats.get(b.id);
    if (st) st.knocked++;
    for (const kind of [CAT, DOG] as const) {
      if (by !== kind && by !== 2) continue;
      this.picked[kind]++;
      const who = this.stats.get(this.pair[kind]);
      if (who) who.picked++;
    }
    this.fx.push(['k', b.id, by]);
  }

  /** A player has gone for good: their flea goes, and an animal of theirs looks after itself. */
  remove(id: string): void {
    const i = this.bugs.findIndex((b) => b.id === id);
    if (i >= 0) this.bugs.splice(i, 1);
    const k = this.pair.indexOf(id);
    if (id && k >= 0) this.pair[k] = '';
    this.seen.delete(id);
  }

  /** A player's page starts afresh: it has let go of everything. */
  letGo(id: string): void {
    const body = this.petOf(id) ?? this.bug(id);
    if (!body) return;
    body.ix = body.iy = 0;
    if ('sip' in body) body.sip = false;
    this.seen.delete(id);
  }

  // ---------------------------------------------------------------- what goes over the wire

  drainFx(): Fx[] {
    const fx = this.fx;
    this.fx = [];
    return fx;
  }

  petList(away: (id: string) => boolean): [PetSnap, PetSnap] {
    const one = (p: Pet): PetSnap => [r1(p.x), r1(p.y), Math.round(p.a * 1000) / 1000, p.act, Math.round(p.actMs), Math.round(p.u), Math.round(p.v), (away(this.pair[p.kind]) ? P_AWAY : 0) | (p.carry ? P_CARRY : 0)];
    return [one(this.pets[0]), one(this.pets[1])];
  }

  fleaList(away: (id: string) => boolean): FleaSnap[] {
    return this.bugs.map((b) => {
      const flags = (drinks(b) ? F_SIP : 0) | (crawls(b) ? F_CRAWL : 0) | (b.knocked ? F_KNOCKED : 0) | (away(b.id) ? F_AWAY : 0);
      const { air } = b;
      return air ? [b.id, b.on, r1(b.u), r1(b.v), flags, air.f, r1(air.u), r1(air.v), Math.round(air.ms), air.total] : [b.id, b.on, r1(b.u), r1(b.v), flags];
    });
  }

  hoseSnap(): HoseSnap {
    return [r1(this.hose.x), r1(this.hose.y), this.pets[DOG].carry ? 1 : 0, Math.round(this.tapMs), Math.round(this.waterMs)];
  }

  /** The fur as digits, a patch each: 0 is dry, 9 is full. */
  furText(): [string, string] {
    const one = (f: Float32Array): string => Array.from(f, (v) => Math.ceil(v * 9 - 1e-6)).join('');
    return [one(this.fur[0]), one(this.fur[1])];
  }
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
