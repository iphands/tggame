/**
 * Where everything on the floor is drawn, worked out from what the server last said.
 *
 * Nothing here is carried from frame to frame except what the eye needs. Every frame, every bike
 * is ridden again from the newest snapshot up to one clock, with the same code the server rides
 * them by (`shared/src/ride.ts`): our own bike with the turns we have sent that the server has not
 * had yet, the others with the turns the server says they have booked. So how unevenly snapshots
 * arrive does not matter, a new snapshot moves a bike only when it says something the old one
 * could not have known, and after a stall only the newest counts.
 *
 * The clock is one round trip and a little ahead of the snapshots (`lead.ts`), so that the cell a
 * turn is booked for is still ahead of the server's bike when the turn lands. Our own bike is
 * drawn at that time. Everybody else's bike is drawn where it is known to be (`edge`), with a dim
 * stretch from there to where it will be by our own time if it rides on. The stretch is a warning
 * and no more: only lines that are known to be there stop our bike.
 *
 * Pure: no DOM, and every clock is passed in.
 */
import { SnapshotBuffer } from '@tggame/base/client/interp';
import { BUST_COST, FLAG_BOOST, FLAG_BRAKE, FLAG_BUST, FLAG_BUST_SHIFT, LATE_MAX_MS, SHRINK_AFTER_MS, SHRINK_EVERY_MS, TICK_MS } from '../../shared/src/constants';
import type { Rect } from '../../shared/src/arenas';
import { solidGrid } from '../../shared/src/arenas';
import type { ArenaMessage, SnapMessage } from '../../shared/src/protocol';
import { WALL, bookTurn, cellAt, stepBikes, type Bike, type Brake, type Floor, type Hooks } from '../../shared/src/ride';
import { DX, DY, heading, queueTurn, relative, type Rider, type Turn } from '../../shared/src/sim';
import type { How } from '../../shared/src/types';
import { buildGrid, wallRim } from './grid';
import { LeadSteer, RideClock, leadFor } from './lead';

/** Never ride a snapshot on by more than this: beyond it the line has stalled, and everything stands. */
export const REPLAY_MAX_MS = 700;
/** How fast a drawn correction fades, per second (about 100 ms to mostly gone). */
const ERR_DECAY = 14;
/** A correction this many cells long is cut, not slid. */
const CUT_CELLS = 3;
/** Less than this is the rounding of the wire, not a correction. */
const CORRECT_EPS = 0.15;
/**
 * Where a rival's bike is drawn: at the `edge` (where it is known to be, with the dim stretch
 * ahead of it), or at the `tip` of that stretch (where it will be if it rides on, which is put
 * right by a jump whenever it turns).
 */
const RIVAL_SPRITE: 'edge' | 'tip' = 'edge';

/** A rider's line and bike, as the server last described them. */
export type Line = {
  id: string;
  /** Its place among the riders, in the server's order; cells of its line hold `idx + 1`. */
  idx: number;
  /** The line for sure: x, y pairs from the start through every corner (and the cell it crashed in). */
  pts: number[];
  dead: boolean;
  /** When (by the local clock) its line began to fade, or 0. */
  goneAt: number;
  x: number;
  y: number;
  dir: number;
  p: number;
  speed: number;
  flags: number;
  odo: number;
  /** Turns the server has booked for it and not yet taken. */
  queue: Turn[];
  /** The count of the last snapshot that mentioned it. */
  seen: number;
};

/** A snapshot, kept as what a replay starts from. */
type Scene = {
  simMs: number;
  /** The sim time the bikes set off at, while they are still counting down. */
  go: number;
  /** How long the round has been ridden. */
  age: number;
  rate: number;
  ring: number;
  grid: Uint8Array;
  bikes: Line[];
  /** The last of our turns and brakes the server has had, and our bar. */
  ack: number;
  energy: number;
  /** And our skid: what is left of it, how long a whole one is, and how long we have been held. */
  skid: number;
  skidMs: number;
  heldMs: number;
};

/** A turn of ours the server may not have had yet. */
type Sent = Turn & { seq: number };
/** The same of the brake: pressed or let go. */
type SentBrake = Brake & { seq: number };

/** A bike while it is being ridden on in a replay. */
type Riding = Bike & {
  id: string;
  flags: number;
  /** Corners it made since the snapshot: x, y pairs. */
  made: number[];
};

/** Where a bike is at one moment of a replay, in cells (the middle of cell 0 is 0.5). */
type Spot = { x: number; y: number; dir: number; /** How many numbers of `made` lie behind it. */ made: number; held: boolean; skid: number };

type Ridden = { id: string; edge: Spot; tip: Spot; made: number[]; flags: number; cornerOdo: number; rider: Rider };

export type Drawn = {
  id: string;
  mine: boolean;
  /** Where the bike is drawn. */
  x: number;
  y: number;
  dir: number;
  flags: number;
  /** Stopped at the face of something. */
  held: boolean;
  /** What is left of its skid, 0 to 1 (our own bike's only). */
  skid: number;
  /** The line: the corners known for sure, then the ones made since, up to the bike. */
  pts: readonly number[];
  more: readonly number[];
  /** For another rider: the corners beyond the bike and the far end of where it is headed, or null. */
  ahead: readonly number[] | null;
  tipX: number;
  tipY: number;
};

export type Frame = {
  /** The sim time the others' bikes are drawn at, and the one our own is. */
  edgeMs: number;
  tipMs: number;
  bikes: Drawn[];
  me: Drawn | null;
};

/** Something the play screen may want to react to with sound or sparks. */
export type FloorEvent =
  | { kind: 'crash'; id: string; x: number; y: number; dir: number; by: string; how: How }
  | { kind: 'bust'; id: string }
  | { kind: 'shrink'; ring: number }
  /** Our own bike took a turn. */
  | { kind: 'turn' };

const centre = (b: { x: number; y: number; dir: number }, p: number): [number, number] => [b.x + 0.5 + DX[b.dir] * p, b.y + 0.5 + DY[b.dir] * p];

export class Predictor {
  /** The floor. `seq` is -1 with none laid. */
  seq = -1;
  name = '';
  w = 0;
  h = 0;
  blocks: Rect[] = [];
  /** How far the rim has moved in, as last heard. */
  ring = 0;
  /** The pace, in cells per second. */
  base = 0;
  slip = false;
  readonly lines = new Map<string, Line>();
  /** Our own rider, or '' when only watching. */
  selfId = '';
  /** Our bar, 0 to 1, as last heard. */
  energy = 1;
  /** How far ahead of the snapshots our own bike is ridden, in ms. */
  leadMs = 0;
  onEvent: ((e: FloorEvent) => void) | null = null;
  /** For the net graph and for tests. */
  readonly net = { leadMs: 0, corrections: 0, lastCells: 0, worstCells: 0, cuts: 0, late: 0 };
  private readonly steer = new LeadSteer();

  private solid: Uint8Array = new Uint8Array(0);
  private grids: Uint8Array[] = [new Uint8Array(0), new Uint8Array(0)];
  private scratch: Uint8Array = new Uint8Array(0);
  private buffer = new SnapshotBuffer<{ simTimeMs: number }>();
  private edgeClock = new RideClock();
  private tipClock = new RideClock();
  private scene: Scene | null = null;
  /** The scene the last frame was drawn from. */
  private drawnFrom: Scene | null = null;
  private snapNo = 0;
  /** The round is decided: the sim time it stood still at, and the frame held since. */
  private ended = false;
  private last: Frame | null = null;
  private lastAt = 0;
  private sent: Sent[] = [];
  /** Counts our turns and brakes together, as the server acknowledges them. */
  private seqNo = 0;
  /** The brake as our hand has it, and the presses and releases the snapshots do not show yet. */
  private brakeOn = false;
  private brakes: SentBrake[] = [];
  /** The sim time we last set off the buster at: ours to show until the snapshots have got that far. */
  private bustAt = 0;
  /** Our last turn made at a wall: snapshots list it among the booked ones without its time. */
  private timed: Turn | null = null;
  /** Our own bike at the clock's time, for booking turns on. */
  private rider: Rider | null = null;
  private soundedOdo = 0;
  /** Corrections still being eased away, in cells. */
  private eased = new Map<string, { ox: number; oy: number }>();
  private goMs = 0;

  /** Forget the floor (back in the lobby, or the connection is new). */
  reset(): void {
    this.seq = -1;
    this.lines.clear();
    this.ring = 0;
    this.scene = this.drawnFrom = null;
    this.last = null;
    this.rider = null;
    this.sent = [];
    this.timed = null;
    this.bustAt = 0;
    this.brakeOn = false;
    this.brakes = [];
    this.eased.clear();
    this.ended = false;
  }

  onArena(msg: ArenaMessage): void {
    this.reset();
    this.seq = msg.seq;
    this.name = msg.name;
    this.w = msg.w;
    this.h = msg.h;
    this.blocks = msg.blocks;
    this.ring = msg.ring;
    this.base = msg.speed;
    this.slip = msg.slip;
    this.solid = solidGrid({ no: 0, name: msg.name, w: msg.w, h: msg.h, blocks: msg.blocks });
    for (let i = 0; i < this.solid.length; i++) if (this.solid[i]) this.solid[i] = WALL;
    if (this.scratch.length !== this.solid.length) {
      this.scratch = new Uint8Array(this.solid.length);
      this.grids = [new Uint8Array(this.solid.length), new Uint8Array(this.solid.length)];
    }
    this.soundedOdo = 0;
    this.energy = 1;
    for (const [id, gone, pts] of msg.trails) this.line(id, pts, gone === 1);
  }

  private line(id: string, pts: number[], dead: boolean): Line {
    const x = pts[pts.length - 2];
    const y = pts[pts.length - 1];
    const l: Line = { id, idx: this.lines.size, pts, dead, goneAt: 0, x, y, dir: 0, p: 0, speed: 0, flags: 0, odo: 0, queue: [], seen: 0 };
    this.lines.set(id, l);
    return l;
  }

  onSnap(msg: SnapMessage, localNow: number): void {
    if (this.seq < 0) return;
    this.buffer.push(msg, localNow);
    this.snapNo++;
    for (const [id, x, y, dir, p, speed, flags, odo, ...booked] of msg.bikes) {
      const l = this.lines.get(id) ?? this.line(id, [x, y], false);
      l.x = x;
      l.y = y;
      l.dir = dir;
      l.p = p / 1000;
      l.speed = speed / 100;
      l.flags = flags;
      l.odo = odo;
      l.queue.length = 0;
      for (let i = 0; i + 1 < booked.length; i += 2) l.queue.push({ d: booked[i], at: booked[i + 1] });
      l.seen = this.snapNo;
    }
    for (const fx of msg.fx) {
      if (fx[0] === 's') {
        this.ring = fx[1];
        this.onEvent?.({ kind: 'shrink', ring: fx[1] });
        continue;
      }
      const l = this.lines.get(fx[1]);
      if (!l) continue;
      if (fx[0] === 'c') l.pts.push(fx[2], fx[3]);
      else if (fx[0] === 'x') {
        l.pts.push(fx[3], fx[4]);
        l.dead = true;
        this.eased.delete(l.id);
        this.onEvent?.({ kind: 'crash', id: l.id, x: fx[3], y: fx[4], dir: l.dir, by: fx[2], how: fx[5] });
      } else if (fx[0] === 'e') l.goneAt = localNow;
      else if (fx[0] === 'b' && fx[1] !== this.selfId) this.onEvent?.({ kind: 'bust', id: fx[1] });
    }
    let ack = this.scene?.ack ?? 0;
    if (msg.you) {
      ack = msg.you[0];
      this.energy = msg.you[2] / 10_000;
      if (msg.you[1] !== null) this.steer.told(msg.you[1]);
      this.net.late = this.steer.late;
    }
    if (msg.go !== undefined) this.goMs = msg.go;
    this.ended = msg.end !== undefined;

    // what a replay starts from: the cells as they stand, and every bike still riding
    const grid = this.grids[this.drawnFrom?.grid === this.grids[0] ? 1 : 0];
    buildGrid(this.solid, this.w, this.h, this.ring, this.laid(), grid);
    const bikes: Line[] = [];
    for (const l of this.lines.values()) if (l.seen === this.snapNo && !l.dead) bikes.push({ ...l, pts: l.pts.slice(-2), queue: l.queue.map((t) => ({ ...t })) });
    this.scene = { simMs: msg.simTimeMs, go: msg.go ?? -Infinity, age: msg.age, rate: msg.rate ?? 1, ring: this.ring, grid, bikes, ack, energy: this.energy, skid: (msg.you?.[3] ?? 100) / 100, skidMs: msg.you?.[4] || Infinity, heldMs: msg.you?.[5] ?? 0 };
  }

  private *laid(): Generator<{ idx: number; pts: number[]; alive: boolean; x: number; y: number; gone: boolean }> {
    for (const l of this.lines.values()) yield { idx: l.idx, pts: l.pts, alive: !l.dead, x: l.x, y: l.y, gone: l.goneAt > 0 };
  }

  /** What every cell held as of the newest snapshot (as the server's own grid has it), or null. */
  get cells(): Uint8Array | null {
    return this.scene?.grid ?? null;
  }

  /** Is our own bike on the floor and riding? */
  get riding(): boolean {
    const me = this.lines.get(this.selfId);
    return !!me && !me.dead;
  }

  /** Ms until the bikes set off, on our own bike's clock (0 once they have). */
  countdown(tipMs: number): number {
    return this.scene && Number.isFinite(this.scene.go) ? Math.max(0, this.goMs - tipMs) : 0;
  }

  /** Ms until the rim starts moving in, on our own bike's clock (0 once it has). */
  calm(tipMs: number): number {
    const s = this.scene;
    if (!s) return 0;
    const ridden = s.age + Math.max(0, tipMs - Math.max(s.simMs, s.go)) * s.rate;
    return Math.max(0, SHRINK_AFTER_MS - ridden);
  }

  // ---- steering

  /** Turn our bike to face `d`. Returns what to send, or null when the turn cannot be taken. */
  turn(d: number, localNow: number, rttMs: number): { type: 'turn'; d: number; at: number; seq: number; t?: number } | null {
    // book it on the bike as it is at this very moment, not as the last frame had it
    const f = this.frame(localNow, rttMs);
    if (!this.rider || !f?.me || this.ended) return null;
    // made standing at a wall: it has no cell to wait for, so it names the tick
    const t = f.me.held && !this.rider.queue.length ? Math.round(Math.ceil(f.tipMs / TICK_MS) * TICK_MS) : undefined;
    const at = queueTurn(this.rider, d);
    if (!at) return null;
    const seq = ++this.seqNo;
    this.sent.push({ d, at, seq, t });
    if (t !== undefined) this.timed = { d, at, t };
    return t === undefined ? { type: 'turn', d, at, seq } : { type: 'turn', d, at, seq, t };
  }

  /** Set off the buster. Returns what to send, or null when there is too little in the bar or it is on. */
  bust(localNow: number, rttMs: number): { type: 'bust'; t: number } | null {
    const f = this.frame(localNow, rttMs);
    if (!f?.me || this.ended || this.energy < BUST_COST || f.me.flags & FLAG_BUST || this.bustAt > f.edgeMs) return null;
    this.bustAt = Math.round(Math.ceil(f.tipMs / TICK_MS) * TICK_MS);
    this.onEvent?.({ kind: 'bust', id: this.selfId });
    return { type: 'bust', t: this.bustAt };
  }

  /**
   * Hold the brake, or let it go. It names the tick it is from, so that the server slows the bike
   * in the same place. Returns what to send, or null when there is nothing to change.
   */
  brake(on: boolean, localNow: number, rttMs: number): { type: 'brake'; on: boolean; t: number; seq: number } | null {
    const f = this.frame(localNow, rttMs);
    if (!f?.me || this.ended || on === this.brakeOn) return null;
    this.brakeOn = on;
    // (pressed while the bikes still stand: from their first tick)
    const t = Math.max(Math.round(Math.ceil(f.tipMs / TICK_MS) * TICK_MS), Math.round(this.goMs + TICK_MS));
    const seq = ++this.seqNo;
    this.brakes.push({ on, t, seq });
    return { type: 'brake', on, t, seq };
  }

  /** Is `d` straight back the way our bike came (counting the turns it has booked)? */
  isBack(d: number): boolean {
    return !!this.rider && (heading(this.rider) + 2) % 4 === d;
  }

  /** Our own bike as it is ridden right now (as of the last frame), or null. */
  get own(): Readonly<Rider> | null {
    return this.rider;
  }

  /** Left (-1) or right (+1) of the way our bike is, or will be, heading; -1 with no bike. */
  side(side: -1 | 1): number {
    return this.rider ? relative(this.rider, side) : -1;
  }

  // ---- the frame

  /** Everything on the floor as it should be drawn now, or null before the first snapshot. */
  frame(localNow: number, rttMs: number): Frame | null {
    const scene = this.scene;
    const edgeRaw = this.buffer.simTime(localNow);
    if (!scene || edgeRaw === null) return null;
    const dt = Math.max(0, localNow - this.lastAt) / 1000;
    this.lastAt = localNow;
    const mine = scene.bikes.some((b) => b.id === this.selfId);
    // with no bike of our own there is nothing to be ahead for
    this.leadMs = mine ? leadFor(rttMs, this.buffer.jitterMs) * 1000 + this.steer.extraMs : 0;
    this.net.leadMs = this.leadMs;
    const edgeMs = this.edgeClock.read(localNow, edgeRaw);
    const tipMs = Math.max(edgeMs, this.tipClock.read(localNow, edgeRaw + this.leadMs));
    if (this.ended && this.last) return this.still(this.last);

    const ridden = this.replay(scene, edgeMs, tipMs);
    const fade = Math.exp(-dt * ERR_DECAY);
    for (const e of this.eased.values()) {
      e.ox *= fade;
      e.oy *= fade;
    }
    // a new snapshot: whatever it moved, at this same moment, is a correction to ease away
    if (this.drawnFrom && this.drawnFrom !== scene) {
      const before = this.replay(this.drawnFrom, edgeMs, tipMs);
      for (const now of ridden) {
        const was = before.find((b) => b.id === now.id);
        if (!was) continue;
        const [a, b] = now.id === this.selfId || RIVAL_SPRITE === 'tip' ? [was.tip, now.tip] : [was.edge, now.edge];
        const jx = a.x - b.x;
        const jy = a.y - b.y;
        const cells = Math.abs(jx) + Math.abs(jy);
        if (cells < CORRECT_EPS) continue;
        const cut = cells > CUT_CELLS;
        if (now.id === this.selfId) {
          this.net.corrections++;
          this.net.lastCells = cells;
          this.net.worstCells = Math.max(this.net.worstCells, cells);
          if (cut) this.net.cuts++;
        }
        const e = this.eased.get(now.id) ?? { ox: 0, oy: 0 };
        // past a few cells it is a jump: cut, do not slide
        [e.ox, e.oy] = cut ? [0, 0] : [e.ox + jx, e.oy + jy];
        this.eased.set(now.id, e);
      }
    }
    this.drawnFrom = scene;
    // (kept until now: the scene before this one was still waiting for them)
    if (this.sent.length && this.sent[0].seq <= scene.ack) this.sent = this.sent.filter((t) => t.seq > scene.ack);
    if (this.brakes.length) this.brakes = this.brakes.filter((k) => coming(k, scene));

    const bikes: Drawn[] = [];
    let me: Drawn | null = null;
    this.rider = null;
    for (const r of ridden) {
      const l = this.lines.get(r.id);
      if (!l || l.dead) continue;
      const own = r.id === this.selfId;
      const at = own || RIVAL_SPRITE === 'tip' ? r.tip : r.edge;
      const e = this.eased.get(r.id);
      const d: Drawn = {
        id: r.id,
        mine: own,
        x: at.x + (e?.ox ?? 0),
        y: at.y + (e?.oy ?? 0),
        dir: at.dir,
        flags: r.flags,
        held: at.held,
        skid: at.skid,
        pts: l.pts,
        more: r.made.slice(0, at.made),
        ahead: at === r.tip ? null : r.made.slice(at.made),
        tipX: r.tip.x,
        tipY: r.tip.y,
      };
      bikes.push(d);
      if (own) {
        me = d;
        this.rider = r.rider;
        if (r.cornerOdo > this.soundedOdo) {
          this.soundedOdo = r.cornerOdo;
          this.onEvent?.({ kind: 'turn' });
        }
      }
    }
    return (this.last = { edgeMs, tipMs, bikes, me });
  }

  /** The round is decided: everything stays where it was drawn, less whoever has crashed since. */
  private still(f: Frame): Frame {
    const bikes = f.bikes.filter((b) => !this.lines.get(b.id)?.dead);
    this.rider = null;
    return (this.last = { ...f, bikes, me: f.me && bikes.includes(f.me) ? f.me : null });
  }

  /** Ride every bike of a scene on to `edgeMs`, note where each is, and on to `tipMs`. */
  private replay(s: Scene, edgeMs: number, tipMs: number): Ridden[] {
    const { w, h } = this;
    this.scratch.set(s.grid);
    const bikes: Riding[] = [];
    const riding: Riding[] = [];
    for (const l of s.bikes) {
      const own = l.id === this.selfId;
      const timed = own ? this.timed : null;
      const queue = l.queue.map((t) => (timed && t.d === timed.d && t.at === timed.at ? { ...timed } : { ...t }));
      const n = l.pts.length;
      const straight = Math.abs(l.x - l.pts[n - 2]) + Math.abs(l.y - l.pts[n - 1]);
      const b: Riding = {
        id: l.id,
        idx: l.idx,
        x: l.x,
        y: l.y,
        dir: l.dir,
        p: l.p,
        odo: l.odo,
        queue,
        alive: true,
        energy: own ? s.energy : 1,
        extra: l.speed > 0 ? l.speed / this.base - 1 : 0,
        speed: l.speed,
        boosting: !!(l.flags & FLAG_BOOST),
        braking: !!(l.flags & FLAG_BRAKE),
        brakes: own ? this.brakes.filter((k) => coming(k, s)) : [],
        bustMs: (l.flags >> FLAG_BUST_SHIFT) * TICK_MS,
        bustAt: own && this.bustAt > s.simMs ? this.bustAt : 0,
        slipping: false,
        arrivedAt: -1,
        flags: l.flags,
        made: [],
        heldMs: own ? s.heldMs : 0,
        skid: own ? s.skid : 1,
        skidMs: own ? s.skidMs : Infinity,
        cornerOdo: l.odo - straight,
        fresh: straight,
        lateMs: LATE_MAX_MS,
      };
      riding.push(b);
      bikes[l.idx] = b;
    }
    // a cell may hold the line of somebody no longer riding: the floor must know them all by place
    for (let i = 0; i < this.lines.size; i++) bikes[i] ??= { ...GONE, idx: i };
    const f: Floor<Riding> = { w, h, occ: this.scratch, bikes, base: this.base, slip: this.slip, tick: 0, now: s.simMs };
    const hooks: Hooks<Riding> = {
      // nobody is out until the server says so: the bike stands at what it met
      crash: () => {},
      turned: (b) => b.made.push(b.x, b.y),
    };
    // our own turns the server had not had when it said this: one it will get late is taken back
    // to its cell here too, as it will be there
    const me = riding.find((b) => b.id === this.selfId);
    if (me) for (const t of this.sent) if (t.seq > s.ack) bookTurn(f, me, t.d, t.at, hooks, t.t);
    let ring = s.ring;
    let age = s.age;
    let cursor = Math.max(s.simMs, s.go);
    const stop = s.simMs + REPLAY_MAX_MS;
    const ride = (to: number): void => {
      to = Math.min(to, stop);
      while (cursor < to - 1e-6) {
        const ms = Math.min(TICK_MS, to - cursor);
        for (let i = 0; i < s.rate; i++) {
          f.tick++;
          f.now = cursor + ms;
          age += ms;
          // the rim moves by the round's own clock, so it can be seen coming
          const due = Math.min(Math.floor(Math.min(w, h) / 2), Math.floor((age - SHRINK_AFTER_MS) / SHRINK_EVERY_MS) + 1);
          if (due > ring) {
            wallRim(this.scratch, w, h, (ring = due));
            for (const b of riding) if (this.scratch[b.y * w + b.x] === WALL) b.alive = false;
          }
          stepBikes(f, hooks, ms / 1000);
        }
        cursor += ms;
      }
    };
    const spot = (b: Riding): Spot => {
      let held = b.heldMs > 0;
      let p = held ? 0.5 : Math.min(1, b.p);
      // it stops at the face of what is in its way, not in the middle of it
      if (p > 0.5) {
        const what = cellAt(f, b.x + DX[b.dir], b.y + DY[b.dir]);
        if (what === WALL || (what && b.bustMs <= 0)) [p, held] = [0.5, true];
      }
      const [x, y] = centre(b, p);
      return { x, y, dir: b.dir, made: b.made.length, held, skid: b.skid };
    };
    ride(edgeMs);
    const edges = riding.map(spot);
    // From here on the others are guesswork. Our bike is not stopped by it: they swerve so often that
    // it would be held, and let go with a jump, ten times for every line that did come to be there.
    for (const b of riding) b.ghost = b.id !== this.selfId;
    ride(tipMs);
    return riding.map((b, i) => ({
      id: b.id,
      edge: edges[i],
      tip: spot(b),
      made: b.made,
      // (a glow that outlasts the buster, or comes a round trip late, gets people killed)
      flags: b.id === this.selfId ? (b.flags & ~(FLAG_BUST | FLAG_BRAKE)) | (b.bustMs > 0 ? FLAG_BUST : 0) | (b.braking && b.energy > 0 ? FLAG_BRAKE : 0) : b.flags,
      cornerOdo: b.cornerOdo,
      rider: { x: b.x, y: b.y, dir: b.dir, p: b.p, odo: b.odo, queue: b.queue },
    }));
  }
}

/** Is this press or release of ours still to happen, as of this scene? The server has not had it, or holds it for its time. */
const coming = (k: SentBrake, s: { ack: number; simMs: number }): boolean => k.seq > s.ack || k.t - 2 > s.simMs;

/** A place in the floor's list of bikes for somebody who is not riding. */
const GONE: Riding = {
  id: '', idx: 0, x: -1, y: -1, dir: 0, p: 0, odo: 0, queue: [], alive: false, energy: 0, extra: 0, speed: 0,
  boosting: false, braking: false, brakes: [], bustMs: 0, bustAt: 0, slipping: false, arrivedAt: -1, flags: 0, made: [], cornerOdo: 0, fresh: 0, lateMs: 0, heldMs: 0, skid: 1, skidMs: 1,
};
