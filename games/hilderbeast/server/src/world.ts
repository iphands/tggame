/**
 * One round in the house: bodies, boosts, pills, catches by touch, Beast doors, chores and
 * exits. Pure: time comes from `step()`, chance from the RNG handed in.
 */
import {
  CATCH_COOLDOWN_MS,
  CHORE_ENERGY,
  CONVERT_MS,
  DREAD_FULL_R,
  DREAD_R,
  DREAD_STEPS,
  ENERGY_MAX,
  ENERGY_START,
  F_SCARE_SHIFT,
  F_STEADY,
  F_WORK,
  GHOST_DIZZY_MS,
  GHOST_FLING,
  GHOST_FLING_MS,
  GHOST_SHOVE,
  GHOST_SHOVE_MS,
  GHOST_STEADY_MS,
  ghostWaitMs,
  HEAD_START_MS,
  HELP_RATE,
  NOISE_BLUR,
  NOISE_EVERY_MS,
  NOISE_QUIET_MS,
  PILL_BACK_MS,
  PILL_ENERGY,
  PORTALS_ON,
  PORTAL_COOLDOWN_MS,
  PORTAL_R,
  PORTAL_TRANSIT_MS,
  SCARE_MAX,
  TASK_R,
  TASK_WORK_MS,
  TICK_MS,
  TRAIL_TICKS,
  WINDED_MS,
  tasksNeeded,
  TOUCH_R,
} from '../../shared/src/constants.js';
import { type GameMap, type Spot } from '../../shared/src/map.js';
import { DID_ARRIVED, DID_CREAK, DID_DASH, DID_HURT, DID_STEER, DID_TURNED, applyControls, atExit, endTick, isFree, moverFlags, stepFloor, stepMover, wantsPill, type Mover } from '../../shared/src/body.js';
import { moveBody, sees } from '../../shared/src/sim.js';
import type { Catch, Fx, Mode, Role } from '../../shared/src/types.js';
import { pick, type Rng } from '@tggame/base/shared/rng';

export type { Rng };

export type Body = Mover & {
  id: string;
  /** Time until this Beast's touch catches again. */
  catchWaitMs: number;
  /** Time until its next trip through a Beast door. */
  portalWaitMs: number;
  /** Working at a chore right now. */
  working: boolean;
  /** Time until this ghost can bump the Beast again. */
  bumpWaitMs: number;
  /** Time until a ghost can bump this Beast again, whichever ghost it is. */
  steadyMs: number;
  /** Where it was at each of the last `TRAIL_TICKS` ticks (a ring: see `World.seen`). */
  trailX: Float64Array;
  trailY: Float64Array;
  /** How many ticks ago its player saw what is on their screen now; 0 for a bot. */
  view: number;
};

export type Pill = Spot & { on: boolean; backMs: number };
export type Task = Spot & {
  /** Its index among the map's chore spots. */
  spot: number;
  /** 0 to 1. */
  progress: number;
  workers: number;
  /** Work still to be done on it before the Beasts can hear any: runs down only while somebody is at it, and never comes back. */
  quietMs: number;
  /** Time until the Beasts next hear it. Once the quiet is used up, work after a break is heard at once. */
  noiseMs: number;
};

export class World {
  readonly bodies: Body[] = [];
  readonly pills: Pill[];
  readonly tasks: Task[];
/** The two ways out (Escape), in the order they open: the first with one chore to spare, the second with the last chore. */
  readonly exits: Spot[];
  /** How many of them are open: 0, 1 or 2. */
  open = 0;
  /** Everything that happened since the last `drainFx()`. */
  fx: Fx[] = [];
  readonly catches: Catch[] = [];
  readonly escaped: string[] = [];
  /** Time played, countdown not included: so many steps of a tick each, exactly. */
  timeMs = 0;
  steps = 0;
  /** Where in each body's ring of past places the present is written. */
  private ring = 0;
  /** Bumped whenever somebody changes side, so the game knows to tell everyone. */
  sidesRev = 0;

  constructor(
    readonly mode: Mode,
    ids: string[],
    readonly firstBeast: string,
    /** Indices into the map's chore spots; ignored outside Escape. */
    taskSpots: number[],
    readonly map: GameMap,
    /** Where the first Beast starts. */
    beastAt: Spot = map.den,
    /** Which of the map's exit spots is the way out this round. There is only ever the one. */
    exitNo = 0,
    /** The round's speed setting: everybody's speed is multiplied by it. */
    readonly pace = 1,
  ) {
    let seat = 0;
    for (const id of ids) {
      const beast = id === firstBeast;
      let at = beast || !map.cousinStarts.length ? beastAt : map.cousinStarts[seat % map.cousinStarts.length];
      if (!beast && map.cousinStarts.length) {
        // more Cousins than places to start: the later ones stand a step or two off, each a different way
        const lap = Math.floor(seat / map.cousinStarts.length);
        if (lap > 0) {
          const spot = { x: at.x, y: at.y };
          moveBody(spot, Math.cos(seat * 2.4) * 20 * lap, Math.sin(seat * 2.4) * 20 * lap, map);
          at = spot;
        }
        seat++;
      }
      this.bodies.push({
        id,
        role: beast ? 'beast' : 'cousin',
        x: at.x,
        y: at.y,
        fx: 0,
        fy: 1,
        ix: 0,
        iy: 0,
        boostHeld: false,
        actHeld: false,
        boostTap: false,
        actTap: false,
        energy: ENERGY_START,
        boosting: false,
        boostMs: 0,
        boostWaitMs: 0,
        dashMs: 0,
        dashWaitMs: 0,
        catchWaitMs: 0,
        convertMs: 0,
        portalMs: 0,
        portalWaitMs: 0,
        heldMs: beast ? HEAD_START_MS : 0,
        windedMs: 0,
        working: false,
        slow: false,
        hurtMs: 0,
        creakMs: 0,
        flingMs: 0,
        flingX: 0,
        flingY: 0,
        bumpWaitMs: 0,
        steadyMs: 0,
        trailX: new Float64Array(TRAIL_TICKS).fill(at.x),
        trailY: new Float64Array(TRAIL_TICKS).fill(at.y),
        view: 0,
        out: false,
        ghost: false,
      });
    }
    const first = exitNo % Math.max(1, map.exits.length);
    this.exits = map.exits.length ? [map.exits[first], ...map.exits.filter((_, i) => i !== first)] : [map.den];
    this.pills = map.pills.map((p) => ({ ...p, on: true, backMs: 0 }));
    this.tasks = mode === 'escape' ? taskSpots.map((spot) => ({ ...map.tasks[spot], spot, progress: 0, workers: 0, quietMs: NOISE_QUIET_MS, noiseMs: 0 })) : [];
  }

  /** The exits that are open right now. */
  openExits(): Spot[] {
    return this.exits.slice(0, this.open);
  }

  /** The exit that opens first. */
  get exit(): Spot {
    return this.exits[0];
  }

  /** Is there a way out yet? */
  get exitsOpen(): boolean {
    return this.open > 0;
  }

  body(id: string): Body | undefined {
    return this.bodies.find((b) => b.id === id);
  }

  /** Cousins still in the house. */
  cousins(): Body[] {
    return this.bodies.filter((b) => b.role === 'cousin' && !b.out && !b.ghost);
  }

  beasts(): Body[] {
    return this.bodies.filter((b) => b.role === 'beast');
  }

  /** The controls of one player, as last heard. The stick is cut down to length 1. */
  setInput(id: string, x: number, y: number, boost: boolean, act: boolean): void {
    const b = this.body(id);
    if (b) applyControls(b, x, y, boost, act);
  }

  /** A player left for good. If that was the last Beast, a Cousin takes its place. */
  remove(id: string, rng: Rng): void {
    const i = this.bodies.findIndex((b) => b.id === id);
    if (i < 0) return;
    this.bodies.splice(i, 1);
    this.sidesRev++;
    if (this.beasts().length === 0) {
      const left = this.cousins();
      // whatever the mode, somebody has to be the Beast
      if (left.length > 1) this.turn(pick(rng, left), '');
    }
  }

  // ---- one tick

  step(rng: Rng): void {
    this.timeMs = ++this.steps * TICK_MS;
    for (const b of this.bodies) this.stepBody(b);
    this.remember();
    this.stepTraps();
    this.bumpBeasts();
    this.catchCousins();
    this.stepPills();
    if (this.mode === 'escape') {
      this.stepTasks(rng);
      this.stepExits();
    }
    for (const b of this.bodies) endTick(b);
  }

  /** A tick in which the round stands still (a catch is being shown, the count before the start): nothing moves, and a press made now is not kept. */
  rest(): void {
    for (const b of this.bodies) endTick(b);
    // the past fills up with where everybody stands: that is what every screen shows meanwhile
    this.remember();
  }

  /** Note where everybody is this tick. */
  private remember(): void {
    this.ring = (this.ring + 1) % TRAIL_TICKS;
    for (const b of this.bodies) {
      b.trailX[this.ring] = b.x;
      b.trailY[this.ring] = b.y;
    }
  }

  /**
   * Where `viewer`'s own screen shows `b` right now: where `b` was as long ago as that player
   * sees everybody else late (their round trip, and the moment others are drawn behind). A catch
   * or a bump is judged against this, so that touching what you see counts. A bot sees the present.
   */
  seen(b: Body, viewer: Body): Spot {
    const i = (this.ring - Math.min(viewer.view, TRAIL_TICKS - 1) + TRAIL_TICKS) % TRAIL_TICKS;
    return { x: b.trailX[i], y: b.trailY[i] };
  }

  /** How late a player sees everybody else, in ticks (`viewTicks`); 0 for a body nobody far away is steering. */
  setView(id: string, ticks: number): void {
    const b = this.body(id);
    if (b) b.view = Math.max(0, ticks);
  }

  /** A body was put somewhere by hand (a test server's forced catch): it has always been there. */
  settle(b: Body): void {
    b.trailX.fill(b.x);
    b.trailY.fill(b.y);
  }

  /** May this body act on its own right now? */
  private free(b: Body): boolean {
    return isFree(b);
  }

  /** One body's tick (`shared/src/body.ts`), and what only the server keeps and tells of it. */
  private stepBody(b: Body): void {
    if (b.out) return;
    if (b.catchWaitMs > 0) b.catchWaitMs -= TICK_MS;
    if (b.portalWaitMs > 0) b.portalWaitMs -= TICK_MS;
    if (b.ghost && b.bumpWaitMs > 0) b.bumpWaitMs -= TICK_MS;
    if (b.steadyMs > 0) b.steadyMs -= TICK_MS;
    const did = stepMover(b, this);
    if (did & DID_TURNED) this.fx.push(['b', b.id]);
    if (did & DID_ARRIVED) b.portalWaitMs = PORTAL_COOLDOWN_MS;
    if (did & DID_DASH) this.fx.push(['l', b.id]);
    if (did & DID_STEER && b.role === 'beast') this.enterPortal(b);
  }

  /**
   * A Beast that touches a Cousin, with no wall between, has caught them. One each per tick. It is
   * judged by what the Beast saw (`seen`): she is far from the server too, and sees them late.
   */
  private catchCousins(): void {
    for (const beast of this.bodies) {
      if (beast.role !== 'beast' || beast.catchWaitMs > 0 || !this.free(beast)) continue;
      let best: Body | null = null;
      let bestD = TOUCH_R;
      // `<` keeps the earlier seat on a tie, so the outcome never depends on chance
      for (const c of this.bodies) {
        if (c.role !== 'cousin' || c.out || c.ghost) continue;
        // where she is now, against where her own screen shows them: touching what you see counts
        const at = this.seen(c, beast);
        const d = Math.hypot(at.x - beast.x, at.y - beast.y);
        if (d < bestD && sees(this.map, beast.x, beast.y, at.x, at.y)) {
          best = c;
          bestD = d;
        }
      }
      if (!best) continue;
      beast.catchWaitMs = CATCH_COOLDOWN_MS;
      if (this.mode === 'escape') {
        // slow and harmless while the others get away; what was left of a boost is gone, not kept for after
        beast.catchWaitMs = beast.windedMs = WINDED_MS;
        beast.boosting = false;
        beast.boostMs = beast.dashMs = 0;
      }
      this.convert(best, beast.id);
    }
  }

  /**
   * A Cousin has been caught. In Last Cousin Standing they become a Beast; in Escape there is only
   * ever the one Beast, and they become a ghost.
   */
  private convert(c: Body, by: string): void {
    if (c.role !== 'cousin' || c.out || c.ghost) return;
    if (this.mode !== 'escape') return this.turn(c, by);
    c.ghost = true;
    c.boosting = false;
    c.working = false;
    this.sidesRev++;
    this.catches.push({ by, who: c.id, atMs: Math.round(this.timeMs) });
    this.fx.push(['c', by, c.id, Math.round(c.x), Math.round(c.y)]);
  }

  /** A Cousin becomes a Beast: frozen for a moment, then hunting. */
  private turn(c: Body, by: string): void {
    if (c.role !== 'cousin') return;
    c.role = 'beast';
    c.convertMs = CONVERT_MS;
    c.boosting = false;
    c.boostMs = 0;
    c.boostWaitMs = 0;
    c.dashMs = 0;
    c.dashWaitMs = 0;
    c.catchWaitMs = 0;
    c.working = false;
    this.sidesRev++;
    this.catches.push({ by, who: c.id, atMs: Math.round(this.timeMs) });
    this.fx.push(['c', by, c.id, Math.round(c.x), Math.round(c.y)]);
  }

  private enterPortal(b: Body): void {
    if (!PORTALS_ON || b.portalWaitMs > 0) return;
    const ends = this.map.portals;
    for (let i = 0; i < ends.length; i++) {
      if (Math.hypot(ends[i].x - b.x, ends[i].y - b.y) > PORTAL_R) continue;
      const to = i ^ 1;
      b.x = ends[to].x;
      b.y = ends[to].y;
      b.portalMs = PORTAL_TRANSIT_MS;
      b.boosting = false;
      b.boostMs = 0;
      this.fx.push(['t', b.id, i, to]);
      return;
    }
  }

  /** Goo, spikes and creaky boards: what the floor does to a Cousin standing on it. Beasts and ghosts are spared. */
  private stepTraps(): void {
    for (const b of this.bodies) {
      const did = stepFloor(b, this, this.timeMs);
      if (did & DID_HURT) this.fx.push(['s', b.id, Math.round(b.x), Math.round(b.y)]);
      // the Beasts hear a creak just as they hear a chore (strength 0: a creak, not a chore)
      if (did & DID_CREAK) this.fx.push(['n', Math.round(b.x), Math.round(b.y), 0]);
    }
  }

  /**
   * A ghost that touches a Beast gives her a shove, and is thrown most of a room back the other
   * way for it, so it cannot simply lean on her. One ghost, one bump, then a wait: the longer the
   * more ghosts there are. After a bump she has a moment in which none can touch her, and in her
   * dash it is the ghost that bounces off.
   */
  private bumpBeasts(): void {
    const waitMs = GHOST_FLING_MS + ghostWaitMs(this.bodies.filter((b) => b.ghost && !b.out).length);
    for (const g of this.bodies) {
      if (!g.ghost || g.out || g.flingMs > 0 || g.bumpWaitMs > 0) continue;
      // (the ghost's own screen decides, as a Beast's does for a catch)
      const beast = this.bodies.find((b) => b.role === 'beast' && this.free(b) && Math.hypot(this.seen(b, g).x - g.x, this.seen(b, g).y - g.y) <= TOUCH_R);
      // (a ghost that touches her too soon keeps its bump)
      const dashing = !!beast && beast.dashMs > 0;
      if (!beast || (beast.steadyMs > 0 && !dashing)) continue;
      // from the ghost to the Beast; a ghost right on top of her shoves the way it faces
      let dx = beast.x - g.x;
      let dy = beast.y - g.y;
      const d = Math.hypot(dx, dy);
      if (d > 1) {
        dx /= d;
        dy /= d;
      } else {
        dx = g.fx;
        dy = g.fy;
      }
      g.flingMs = GHOST_FLING_MS;
      g.flingX = (-dx * GHOST_FLING * 1000) / GHOST_FLING_MS;
      g.flingY = (-dy * GHOST_FLING * 1000) / GHOST_FLING_MS;
      g.bumpWaitMs = waitMs;
      this.fx.push([dashing ? 'k' : 'g', g.id, beast.id, Math.round(beast.x), Math.round(beast.y)]);
      if (dashing) continue;
      beast.flingMs = GHOST_SHOVE_MS;
      beast.flingX = (dx * GHOST_SHOVE * 1000) / GHOST_SHOVE_MS;
      beast.flingY = (dy * GHOST_SHOVE * 1000) / GHOST_SHOVE_MS;
      // dizzy when she lands: never less than what a catch has left her with
      beast.windedMs = Math.max(beast.windedMs, GHOST_SHOVE_MS + GHOST_DIZZY_MS);
      beast.catchWaitMs = Math.max(beast.catchWaitMs, GHOST_SHOVE_MS + GHOST_DIZZY_MS);
      beast.steadyMs = beast.windedMs + GHOST_STEADY_MS;
    }
  }

  private stepPills(): void {
    this.pills.forEach((pill, i) => {
      if (!pill.on) {
        pill.backMs -= TICK_MS;
        if (pill.backMs <= 0) pill.on = true;
        return;
      }
      // the first Cousin in seat order takes it; a full Cousin leaves it for someone else
      for (const b of this.bodies) {
        if (!wantsPill(b, pill)) continue;
        b.energy = Math.min(ENERGY_MAX, b.energy + PILL_ENERGY);
        pill.on = false;
        pill.backMs = PILL_BACK_MS;
        this.fx.push(['p', i, b.id]);
        return;
      }
    });
  }

  /** A Cousin works by standing still with the action held. */
  private atWork(b: Body, spot: Spot, r: number): boolean {
    return b.role === 'cousin' && !b.ghost && this.free(b) && b.actHeld && b.ix === 0 && b.iy === 0 && Math.hypot(spot.x - b.x, spot.y - b.y) <= r;
  }

  private stepTasks(rng: Rng): void {
    for (const b of this.bodies) b.working = false;
    this.tasks.forEach((task, i) => {
      if (task.progress >= 1) return;
      const workers = this.bodies.filter((b) => this.atWork(b, task, TASK_R));
      task.workers = workers.length;
      if (task.noiseMs > 0) task.noiseMs -= TICK_MS;
      if (!workers.length) return;
      for (const b of workers) b.working = true;
      task.progress = Math.min(1, task.progress + (TICK_MS / TASK_WORK_MS) * (1 + HELP_RATE * (workers.length - 1)));
      if (task.quietMs > 0) task.quietMs -= TICK_MS;
      if (task.quietMs <= 0 && task.noiseMs <= 0) {
        task.noiseMs = NOISE_EVERY_MS;
        const a = rng() * Math.PI * 2;
        const d = rng() * NOISE_BLUR;
        this.fx.push(['n', Math.round(task.x + Math.cos(a) * d), Math.round(task.y + Math.sin(a) * d), workers.length]);
      }
      if (task.progress >= 1) {
        task.workers = 0;
        this.fx.push(['d', i]);
        for (const b of workers) {
          if (b.energy >= ENERGY_MAX) continue;
          b.energy = Math.min(ENERGY_MAX, b.energy + CHORE_ENERGY);
          this.fx.push(['e', b.id]);
        }
        // the last chore but one opens the first exit, the last chore the second
        const done = this.tasks.filter((t) => t.progress >= 1).length;
        if (this.open < 1 && done >= tasksNeeded(this.tasks.length)) {
          this.open = 1;
          this.fx.push(['o', 0]);
        }
        if (this.open < this.exits.length && done >= this.tasks.length) {
          this.open = this.exits.length;
          this.fx.push(['o', 1]);
        }
      }
    });
  }

  /** A Cousin who touches an open exit is out, there and then. */
  private stepExits(): void {
    if (!this.open) return;
    const ways = this.exits.slice(0, this.open);
    for (const b of this.bodies) {
      if (!atExit(b, ways)) continue;
      b.out = true;
      b.working = false;
      b.boosting = false;
      this.escaped.push(b.id);
      this.sidesRev++;
      this.fx.push(['x', b.id]);
    }
  }

  // ---- what others may know

  flags(b: Body): number {
    let f = moverFlags(b);
    if (b.working) f |= F_WORK;
    if (b.steadyMs > 0) f |= F_STEADY;
    // how scared: anyone who can see this Cousin can see them shiver
    f |= Math.ceil((this.dread(b) * SCARE_MAX) / DREAD_STEPS) << F_SCARE_SHIFT;
    return f;
  }

  /**
   * How near the nearest Beast is to this Cousin, 0 (none within `DREAD_R`) to `DREAD_STEPS`
   * (on top of them). Walls do not matter: this is a feeling, not a sighting. A Beast still in
   * its den or still turning is no threat yet and does not count.
   */
  dread(b: Body): number {
    if (b.role !== 'cousin' || b.out || b.ghost) return 0;
    let near = DREAD_R;
    for (const o of this.bodies) {
      if (o.role !== 'beast' || o.heldMs > 0 || o.convertMs > 0) continue;
      near = Math.min(near, Math.hypot(o.x - b.x, o.y - b.y));
    }
    const k = (DREAD_R - near) / (DREAD_R - DREAD_FULL_R);
    return Math.round(Math.min(1, Math.max(0, k)) * DREAD_STEPS);
  }

  /** Time left until every Beast held at the start is loose. */
  heldLeft(): number {
    let ms = 0;
    for (const b of this.bodies) if (b.role === 'beast' && b.heldMs > ms) ms = b.heldMs;
    return ms;
  }

  /** Time left until no Beast is winded, by a catch or a bump. */
  windedLeft(): number {
    return this.bodies.reduce((ms, b) => Math.max(ms, b.role === 'beast' ? b.windedMs : 0), 0);
  }

  /** Bit `i` set while pill `i` is there. */
  pillBits(): number {
    let bits = 0;
    this.pills.forEach((p, i) => {
      if (p.on) bits |= 1 << i;
    });
    return bits;
  }

  drainFx(): Fx[] {
    const fx = this.fx;
    this.fx = [];
    return fx;
  }
}
