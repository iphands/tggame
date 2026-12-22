/**
 * One night in one house: the mice, the things they carry, the noise, the light on the landing,
 * and Jean Ralphio and Obie doing their plan beat by beat. Pure: time comes from `step`, chance
 * from the injected RNG.
 */
import {
  CAGE_MS, CAGE_TOUCH, CAT, CHEESE_QUIET, CHEESE_R, CREAK_OUT, DOG, FALL_MS, HEAVE_MS, HEAVE_R, ITEMS, LEAP_MS, LEVEL_NOISE, LIGHT_MS, MEOW_AFTER_MS, MEOW_AGAIN_MS, MOUSE_R, NOISE, NOISE_FADE, NOISE_MAX, NOISE_REST_MS, NUDGE_MS, PET_CARRY_SPEED, PET_CLEAR, PET_SPEED, PET_TURN, RUN, SEEN_CAP_TICKS, SIGNAL_EARLY_MS, STIR_AT_NOISE,
  STIR_EVERY_MS, STUN_SAFE_MS, TICK_MS, TIPTOE, WARN_MS, slip, type Kind, type Level,
} from '../../shared/src/constants.js';
import { heaveNeed, padNeed, type Beat, type Board, type House } from '../../shared/src/houses.js';
import { cagesOf, heading } from '../../shared/src/nav.js';
import {
  DID_BONK, applyCmd, caughtAt, chimeAt, counts, needOf, newItem, newMouse, settle, slotFor, stepItem, stepMouse, vacuum, type Cmd, type Item, type Mouse,
} from '../../shared/src/sim.js';
import {
  ACT_HAPPY, ACT_HEAVE, ACT_IDLE, ACT_LEAP, ACT_NUDGE, ACT_SIT, ACT_SLEEP, ACT_TUG, ACT_WALK, M_AWAY, M_STUN, M_TIPTOE, NEED_HEAVE, PRIZE_CARRIED, PRIZE_DOWN, PRIZE_FALLING, PRIZE_HOME, PRIZE_UP,
  type Ending, type Fx, type ItemSnap, type MouseSnap, type NoiseKind, type PetSnap, type PrizeSnap, type Standing,
} from '../../shared/src/types.js';

const DT = TICK_MS / 1000;
/** Jean Ralphio looks over the edge for this long, if there is nothing soft down there, before he does it anyway. */
export const PATIENCE_MS = 14000;
/** A door stays open this long once an animal has been let through. */
const DOOR_MS = 2600;
/** After it is decided, the picture runs on for this long. */
const END_MS = 1800;

export type Crew = Mouse & {
  id: string;
  /** The newest tick this player's screen is known to have shown; null for a bot, who sees everything now. */
  seen: number | null;
  /** Already caught by this light. */
  caught: boolean;
  /** The board it is on, so one crossing squeaks once. */
  board: number;
};

export type Pet = {
  kind: Kind;
  x: number;
  y: number;
  a: number;
  up: number;
  act: number;
  /** How far into the beat it is, and how long into the act. */
  beat: number;
  t: number;
  actMs: number;
  need: number;
  waited: number;
  board: number;
  from: { x: number; y: number } | null;
};

export class World {
  readonly mice = new Map<string, Crew>();
  readonly items: Item[];
  readonly pets: [Pet, Pet];
  readonly prize: { x: number; y: number; up: number; state: number; t: number };
  readonly flags = new Set<string>();
  readonly cheese: boolean[];
  /** Mice on each pad just now. */
  pads: number[];
  private readonly doorMs: number[];
  noise = 0;
  peak = 0;
  playMs = 0;
  /** Ms since somebody stirred (-1: nobody has), and the tick they did. */
  stir = -1;
  private stirTick = -1e9;
  private nextStirMs: number;
  private readonly stirsAt = new Set<number>(STIR_AT_NOISE);
  private quietMs = 0;
  private fall: { x: number; y: number; slot?: string } | null = null;
  ending: Ending | null = null;
  private endMs = 0;
  eaten = 0;
  fx: Fx[] = [];

  constructor(
    readonly house: House,
    ids: string[],
    private readonly stats: Map<string, Standing>,
    private readonly rng: () => number,
    private readonly level: Level = 'med',
  ) {
    this.items = house.items.map(newItem);
    this.cheese = house.cheese.map(() => true);
    this.pads = house.pads.map(() => 0);
    this.doorMs = house.doors.map(() => 0);
    this.prize = { ...house.at, up: 1, state: PRIZE_UP, t: 0 };
    const pet = (kind: Kind): Pet => ({ kind, ...house.start[kind], a: kind ? Math.PI : 0, up: 0, act: ACT_IDLE, beat: 0, t: 0, actMs: 0, need: 0, waited: 0, board: -1, from: null });
    this.pets = [pet(CAT), pet(DOG)];
    this.nextStirMs = this.stirGap();
    for (const id of ids) this.add(id);
  }

  // ---- the crew

  /** A mouse comes out of the hole: at the start, or whenever somebody turns up. */
  add(id: string): void {
    const n = this.mice.size;
    const { hole } = this.house;
    const a = n * 2.4;
    const out = 20 + 9 * Math.sqrt(n);
    this.mice.set(id, { ...newMouse(hole.x + Math.cos(a) * out, hole.y + Math.sin(a) * out * 0.6), id, seen: null, caught: false, board: -1 });
  }
  remove(id: string): void {
    this.mice.delete(id);
  }
  /** It has let go of everything (its player is on a new page). */
  letGo(id: string): void {
    const m = this.mice.get(id);
    if (m) Object.assign(m, { ix: 0, iy: 0, hold: -1, seen: null });
  }
  command(id: string, cmd: Cmd, live: boolean, seen?: number): void {
    const m = this.mice.get(id);
    if (!m) return;
    if (seen !== undefined) m.seen = Math.max(m.seen ?? 0, seen);
    applyCmd(m, cmd, this.items, live && !this.ending);
  }
  holders(i: number): Crew[] {
    return [...this.mice.values()].filter((m) => m.hold === i);
  }
  /** Is a door open: held, or not yet swung shut behind somebody? */
  doorOpen(d: number): boolean {
    return this.doorMs[d] > 0 || this.house.pads.some((p, i) => p.door === d && this.padOn(i));
  }
  padOn(i: number): boolean {
    return this.pads[i] >= padNeed(this.house.pads[i], this.mice.size);
  }

  /** The night is over, and the picture has run on long enough. */
  get over(): Ending | null {
    return this.ending && this.endMs >= END_MS ? this.ending : null;
  }

  // ---- noise

  private stirGap(): number {
    const [a, b] = STIR_EVERY_MS;
    return a + (b - a) * this.rng();
  }

  private credit(id: string, what: 'jobs' | 'cheese' | 'spotted' | 'squeaks' | 'bonks' | 'rescues'): void {
    const st = this.stats.get(id);
    if (st) st[what]++;
  }

  /** `faint`: it adds up, but does not keep the rest from dying down. */
  private loud(amount: number, faint = false): void {
    if (this.ending || chimeAt(this.house, this.playMs).on) return;
    this.noise = Math.min(NOISE_MAX, this.noise + amount * LEVEL_NOISE[this.level]);
    this.peak = Math.max(this.peak, this.noise);
    if (!faint) this.quietMs = 0;
    for (const at of this.stirsAt) {
      if (this.noise < at) continue;
      this.stirsAt.delete(at);
      this.rouse();
    }
  }
  private noisy(kind: NoiseKind, x: number, y: number, who = '', share = 1): void {
    this.loud(NOISE[kind] * share);
    this.fx.push(['n', kind, Math.round(x), Math.round(y), who]);
  }
  /** Somebody stirs upstairs: in a moment the light will be on. */
  private rouse(): void {
    if (this.stir >= 0) return;
    this.stir = 0;
    this.nextStirMs = this.stirGap();
    for (const m of this.mice.values()) m.caught = false;
  }

  private onBoard(p: { x: number; y: number }, filled: number[]): number {
    return this.house.boards.findIndex((b: Board) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h && filled[b.slot] < 1);
  }

  // ---- a tick

  step(tick: number, live: boolean): void {
    if (this.ending) this.endMs += TICK_MS;
    const { house } = this;
    const crew = this.mice.size;
    const share = slip(crew);
    let running = 0;
    let filled = counts(house, this.items);

    // what is being carried, then the mice: the same order as on a player's own page
    this.items.forEach((it, i) => {
      if (it.slot >= 0) return;
      const by = this.holders(i);
      if (!by.length) {
        it.vx = it.vy = 0;
        return;
      }
      const sx = by.reduce((s, m) => s + m.ix, 0);
      const sy = by.reduce((s, m) => s + m.iy, 0);
      const need = needOf(it.kind, crew);
      stepItem(it, sx, sy, by.length, need, house);
      if (live && by.length < need && Math.hypot(it.vx, it.vy) > 22) this.loud(NOISE.scrape * DT);
      const slot = slotFor(it, house, filled);
      if (slot < 0) return;
      settle(it, slot, house);
      filled = counts(house, this.items);
      this.fx.push(['p', slot]);
      for (const m of by) {
        m.x = it.x + m.ox;
        m.y = it.y + m.oy;
        m.hold = -1;
        this.credit(m.id, 'jobs');
      }
    });
    this.pads = house.pads.map(() => 0);
    const seenStir = (m: Crew): number => {
      if (this.stirTick < 0) return -1;
      const saw = m.seen === null ? tick : Math.max(m.seen, tick - SEEN_CAP_TICKS);
      return (saw - this.stirTick) * TICK_MS;
    };
    for (const m of this.mice.values()) {
      const it = this.items[m.hold];
      if (it) {
        m.x = it.x + m.ox;
        m.y = it.y + m.oy;
      } else stepMouse(m, house);
      if (vacuum(m, house, tick) & DID_BONK) {
        this.noisy('bonk', m.x, m.y, m.id, share);
        this.credit(m.id, 'bonks');
      }
      if (!live || this.ending || m.cage > 0) continue;
      const pace = Math.hypot(m.ix, m.iy);
      if (m.hold < 0 && m.stun <= 0 && pace > TIPTOE) running++;
      const board = this.onBoard(m, filled);
      if (board !== m.board) {
        m.board = board;
        if (board >= 0 && pace > TIPTOE && m.stun <= 0) {
          this.noisy('squeak', m.x, m.y, m.id, share);
          this.credit(m.id, 'squeaks');
        }
      }
      if (!m.caught && pace > 0.05 && m.stun <= 0 && caughtAt(seenStir(m))) {
        m.caught = true;
        this.noisy('spotted', m.x, m.y, m.id, share);
        this.credit(m.id, 'spotted');
        this.cage(m);
        continue;
      }
      // (a signal is given by standing there: running through on the way to something else is not one)
      if (m.hold < 0) house.pads.forEach((p, i) => (this.pads[i] += Math.hypot(m.x - p.x, m.y - p.y) <= p.r && (p.door !== undefined || pace <= TIPTOE) ? 1 : 0));
      house.cheese.forEach(([x, y], i) => {
        if (!this.cheese[i] || Math.hypot(m.x - x, m.y - y) > CHEESE_R) return;
        this.cheese[i] = false;
        this.eaten++;
        this.credit(m.id, 'cheese');
        const quiet = Math.min(this.noise, CHEESE_QUIET);
        this.noise -= quiet;
        this.fx.push(['c', i, m.id, Math.round(quiet)]);
      });
    }
    if (running) this.loud((NOISE.patter * DT * running) / crew, true);
    if (live && !this.ending) this.rescues();
    this.doorMs.forEach((ms, i) => (this.doorMs[i] = Math.max(0, ms - TICK_MS)));

    if (live && !this.ending) this.night(tick);
    for (const p of this.pets) this.stepPet(p, live, filled);
    this.stepPrize(filled);
  }

  /** Caught: it drops what it has, and waits in a cage by the hole. The time counts from when the light goes off. */
  private cage(m: Crew): void {
    const taken = [...this.mice.values()].filter((o) => o.cage > 0);
    const spots = cagesOf(this.house);
    const at = spots.find((s) => !taken.some((o) => o.x === s.x && o.y === s.y)) ?? spots[0];
    const lit = this.stir >= 0 ? Math.max(0, WARN_MS + LIGHT_MS - this.stir) : 0;
    Object.assign(m, { x: at.x, y: at.y, hold: -1, stun: 0, board: -1, cage: CAGE_MS + lit });
  }
  /** A friend's touch opens a cage, once the light is off. */
  private rescues(): void {
    for (const m of this.mice.values()) {
      if (m.cage <= 0 || m.cage > CAGE_MS) continue;
      const by = [...this.mice.values()].find((o) => o.cage <= 0 && o.stun <= 0 && Math.hypot(o.x - m.x, o.y - m.y) <= CAGE_TOUCH);
      if (!by) continue;
      m.cage = 0;
      m.safe = STUN_SAFE_MS;
      this.credit(by.id, 'rescues');
      this.fx.push(['f', m.id, by.id]);
    }
  }

  /** The light, the noise dying down, and the end of the night. */
  private night(tick: number): void {
    this.playMs += TICK_MS;
    if (this.stir >= 0) {
      if (this.stir === 0) this.stirTick = tick;
      this.stir += TICK_MS;
      // (kept a little longer than the light is on, for whoever sees it late)
      if (this.stir >= WARN_MS + LIGHT_MS) this.stir = -1;
    } else if ((this.nextStirMs -= TICK_MS) <= 0) this.rouse();
    this.quietMs += TICK_MS;
    if (this.quietMs > NOISE_REST_MS) this.noise = Math.max(0, this.noise - NOISE_FADE * DT);
    if (this.noise >= NOISE_MAX) this.ending = 'woke';
    else if (this.playMs >= this.house.ms) this.ending = 'dawn';
  }

  // ---- Jean Ralphio and Obie

  private do(p: Pet, act: number): void {
    if (p.act === act) return;
    p.act = act;
    p.actMs = 0;
  }
  private next(p: Pet): void {
    p.beat++;
    p.t = 0;
    p.waited = 0;
    p.need = 0;
    p.from = null;
  }

  /** Go toward a point; true once there. */
  private walk(p: Pet, x: number, y: number, speed: number, straight = false): boolean {
    const left = Math.hypot(x - p.x, y - p.y);
    if (left < 5) return true;
    const to = straight ? { x, y } : heading(this.house, p.x, p.y, { x, y }, PET_CLEAR);
    const want = Math.atan2(to.y - p.y, to.x - p.x);
    const off = Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a));
    p.a += Math.max(-PET_TURN * DT, Math.min(PET_TURN * DT, off));
    // turn on the spot first, then trot
    const go = Math.min(left, speed * DT * Math.max(0, Math.cos(off)) ** 2);
    const d = Math.hypot(to.x - p.x, to.y - p.y) || 1;
    p.x += ((to.x - p.x) / d) * Math.min(go, d);
    p.y += ((to.y - p.y) / d) * Math.min(go, d);
    this.do(p, ACT_WALK);
    return false;
  }
  private face(p: Pet, x: number, y: number): void {
    const want = Math.atan2(y - p.y, x - p.x);
    const off = Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a));
    p.a += Math.max(-PET_TURN * DT, Math.min(PET_TURN * DT, off));
  }
  /** Sit and wait for the crew, and say so if it takes too long. */
  private hold(p: Pet, need: number): void {
    this.do(p, ACT_SIT);
    p.need = need;
    p.waited += TICK_MS;
    if (p.waited > MEOW_AFTER_MS && (p.waited - MEOW_AFTER_MS) % MEOW_AGAIN_MS < TICK_MS) this.noisy('meow', p.x, p.y, String(p.kind));
  }

  private stepPet(p: Pet, live: boolean, filled: number[]): void {
    p.actMs += TICK_MS;
    if (this.ending) return this.do(p, this.ending === 'home' ? ACT_HAPPY : ACT_SLEEP);
    if (!live) return this.do(p, ACT_SIT);
    // they know what to do about the light: nothing at all, with their eyes shut
    if (this.stir >= 0 && p.act !== ACT_LEAP) return this.do(p, ACT_SLEEP);
    const { house } = this;
    const beat: Beat | undefined = house.plans[p.kind][p.beat];
    if (!beat) return this.do(p, ACT_SIT);
    p.t += TICK_MS;
    const slotAt = (id: string): number => house.slots.findIndex((s) => s.id === id);
    switch (beat.do) {
      case 'go': {
        const carrying = this.prize.state === PRIZE_CARRIED && p.kind === DOG;
        if (this.walk(p, beat.x, beat.y, carrying ? PET_CARRY_SPEED : PET_SPEED)) this.next(p);
        const board = this.onBoard(p, filled);
        if (board !== p.board) {
          p.board = board;
          if (board >= 0) this.noisy('creak', p.x, p.y, String(p.kind), this.prize.state === PRIZE_UP ? CREAK_OUT : 1);
        }
        return;
      }
      case 'along':
        if (this.walk(p, beat.x, beat.y, PET_SPEED * 0.8, true)) this.next(p);
        return;
      case 'slot': {
        const i = slotAt(beat.slot);
        if (filled[i] >= house.slots[i].n) return this.next(p);
        this.face(p, house.slots[i].x, house.slots[i].y);
        return this.hold(p, 1 + i);
      }
      case 'pad': {
        const pad = house.pads[beat.pad];
        if (this.padOn(beat.pad) || (pad.door !== undefined && this.doorMs[pad.door] > 0)) {
          if (pad.door !== undefined) this.doorMs[pad.door] = DOOR_MS;
          for (const m of this.mice.values()) if (Math.hypot(m.x - pad.x, m.y - pad.y) <= pad.r) this.credit(m.id, 'jobs');
          return this.next(p);
        }
        const door = pad.door === undefined ? null : house.doors[pad.door];
        if (door) this.face(p, door.x + door.w / 2, p.y);
        else this.face(p, pad.x, pad.y);
        return this.hold(p, 101 + beat.pad);
      }
      case 'wait':
        if (this.flags.has(beat.flag)) return this.next(p);
        return this.do(p, ACT_SIT);
      case 'set':
        this.flags.add(beat.flag);
        this.fx.push(['o', beat.flag]);
        return this.next(p);
      case 'up':
      case 'down': {
        p.from ??= { x: p.x, y: p.y };
        const turned = p.act === ACT_LEAP || p.t > 350;
        if (!turned) return this.face(p, beat.x, beat.y);
        if (p.act !== ACT_LEAP) p.t = 0;
        this.do(p, ACT_LEAP);
        const k = Math.min(1, p.t / LEAP_MS);
        p.x = p.from.x + (beat.x - p.from.x) * k;
        p.y = p.from.y + (beat.y - p.from.y) * k;
        p.up = beat.do === 'up' ? k : 1 - k;
        if (k >= 1) {
          this.do(p, ACT_IDLE);
          this.next(p);
        }
        return;
      }
      case 'tug':
        this.face(p, beat.at.x, beat.at.y);
        this.do(p, ACT_TUG);
        if (p.t >= beat.ms) this.next(p);
        return;
      case 'nudge': {
        const i = beat.slot ? slotAt(beat.slot) : -1;
        const ready = i < 0 || filled[i] >= 1;
        this.face(p, this.prize.x, this.prize.y);
        if (p.act !== ACT_NUDGE) {
          if (!ready && p.waited < PATIENCE_MS) {
            this.do(p, ACT_SIT);
            p.need = 1 + i;
            p.waited += TICK_MS;
            return;
          }
          this.do(p, ACT_NUDGE);
          p.t = 0;
        }
        p.need = ready ? 0 : 1 + i;
        if (p.t < NUDGE_MS) return;
        // it would land a moment before the clock strikes: he waits for it
        const lands = chimeAt(house, this.playMs + FALL_MS - 2 * TICK_MS);
        if (!lands.on && lands.ms < SIGNAL_EARLY_MS) return;
        this.prize.state = PRIZE_FALLING;
        this.prize.t = 0;
        this.fall = { x: beat.x, y: beat.y, slot: beat.slot };
        return this.next(p);
      }
      case 'heave': {
        this.do(p, ACT_HEAVE);
        p.need = NEED_HEAVE;
        const by = [...this.mice.values()].filter((m) => m.hold < 0 && m.cage <= 0 && Math.hypot(m.x - p.x, m.y - p.y) <= HEAVE_R);
        // (`actMs` is how far they have got; it slips back when they let go)
        const on = by.length >= heaveNeed(this.mice.size);
        p.actMs = Math.max(0, p.actMs - TICK_MS + (on ? TICK_MS : -TICK_MS * 0.5));
        p.waited = on ? 0 : p.waited + TICK_MS;
        if (p.waited > MEOW_AFTER_MS && (p.waited - MEOW_AFTER_MS) % MEOW_AGAIN_MS < TICK_MS) this.noisy('meow', p.x, p.y, String(p.kind));
        if (p.actMs < HEAVE_MS) return;
        for (const m of by) this.credit(m.id, 'jobs');
        return this.next(p);
      }
      case 'take':
        if (this.prize.state !== PRIZE_DOWN) return this.do(p, ACT_SIT);
        this.prize.state = PRIZE_CARRIED;
        return this.next(p);
      case 'give':
        this.prize.state = PRIZE_HOME;
        Object.assign(this.prize, house.bed);
        this.ending = 'home';
        return;
    }
  }

  private stepPrize(filled: number[]): void {
    const { prize, fall } = this;
    if (prize.state === PRIZE_FALLING && fall) {
      prize.t += TICK_MS;
      const k = Math.min(1, prize.t / FALL_MS);
      prize.x = this.house.at.x + (fall.x - this.house.at.x) * k;
      prize.y = this.house.at.y + (fall.y - this.house.at.y) * k;
      prize.up = 1 - k * k;
      if (k < 1) return;
      prize.state = PRIZE_DOWN;
      const i = this.house.slots.findIndex((s) => s.id === fall.slot);
      this.noisy(i >= 0 && filled[i] >= 1 ? 'soft' : 'crash', prize.x, prize.y);
    } else if (prize.state === PRIZE_CARRIED) {
      const dog = this.pets[DOG];
      prize.x = dog.x + Math.cos(dog.a) * 92;
      prize.y = dog.y + Math.sin(dog.a) * 92;
    }
  }

  // ---- over the wire

  drainFx(): Fx[] {
    const { fx } = this;
    this.fx = [];
    return fx;
  }
  miceList(away: (id: string) => boolean): MouseSnap[] {
    return [...this.mice.values()].map((m) => [m.id, Math.round(m.x * 10) / 10, Math.round(m.y * 10) / 10, m.hold, (Math.hypot(m.ix, m.iy) <= TIPTOE ? M_TIPTOE : 0) | (m.stun > 0 ? M_STUN : 0) | (away(m.id) ? M_AWAY : 0), ...(m.cage > 0 ? ([Math.round(m.cage)] as const) : ([] as const))]);
  }
  itemList(): ItemSnap[] {
    return this.items.map((i) => [Math.round(i.x * 10) / 10, Math.round(i.y * 10) / 10, i.slot]);
  }
  petList(): [PetSnap, PetSnap] {
    const one = (p: Pet): PetSnap => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(p.a * 1000) / 1000, Math.round(p.up * 100) / 100, p.act, Math.round(p.actMs), p.need];
    return [one(this.pets[0]), one(this.pets[1])];
  }
  prizeSnap(): PrizeSnap {
    const { x, y, up, state } = this.prize;
    return [Math.round(x), Math.round(y), Math.round(up * 100) / 100, state];
  }
  openBits(): number {
    return this.house.doors.reduce((b, _, i) => b | (this.doorOpen(i) ? 1 << i : 0), 0);
  }
  /** For bots: the room a mouse takes, and a thing. */
  static readonly room = { mouse: MOUSE_R + 3, of: (i: Item): number => ITEMS[i.kind].r + 2, run: RUN };
}
