/**
 * The rules both sides run: one tick of an animal and of a flea, what a command does to each, and
 * where a jump goes. The server runs these for everybody; a client runs them for its own body,
 * from the newest snapshot through the commands it has sent since (`client/src/predict.ts`).
 *
 * A flea is never at a place in the world. It is at (u, v) in a *frame*: the grass (0, the world
 * itself), the cat (1) or the dog (2), whose frame has u toward the nose and v toward its right
 * side. So a flea's own crawling is the same arithmetic on every screen, however late the animal
 * under it is drawn.
 *
 * Pure: no clocks, no chance. Time comes in as ticks.
 */
import {
  CAT,
  CRAWL,
  DOG,
  FUR_COLS,
  FUR_ROWS,
  GRASS_CRAWL,
  GROOM_AHEAD,
  GROOM_REACH,
  HOP_MS,
  HOP_R,
  HOSE_R,
  HOSE_SLOW,
  JUMP_MS,
  JUMP_R,
  JUMP_WAIT_MS,
  LICK_MS,
  LICK_WAIT_MS,
  NECK,
  NUZZLE_MS,
  NUZZLE_WAIT_MS,
  PETS,
  PET_ACCEL,
  SCRATCH_MS,
  SCRATCH_WAIT_MS,
  TAP,
  TAP_MS,
  TAP_R,
  TICK_MS,
  YARD_H,
  YARD_W,
  type Kind,
} from './constants.js';

/** The grass, the cat, the dog. An animal's frame is its kind and one. */
export const GRASS = 0;
export type Frame = 0 | 1 | 2;
export const frameOf = (kind: Kind): Frame => (kind + 1) as Frame;

/** Where an animal is and which way it faces: all a frame needs. */
export type Place = { x: number; y: number; a: number };
export type Places = readonly [Place, Place];

/** A point in frame `f` in the world. */
export function toWorld(f: number, u: number, v: number, pets: Places): { x: number; y: number } {
  if (f === GRASS) return { x: u, y: v };
  const p = pets[f - 1];
  const c = Math.cos(p.a);
  const s = Math.sin(p.a);
  return { x: p.x + u * c - v * s, y: p.y + u * s + v * c };
}

/** A point in the world in frame `f`. */
export function toFrame(f: number, x: number, y: number, pets: Places): { u: number; v: number } {
  if (f === GRASS) return { u: x, v: y };
  const p = pets[f - 1];
  const c = Math.cos(p.a);
  const s = Math.sin(p.a);
  const dx = x - p.x;
  const dy = y - p.y;
  return { u: dx * c + dy * s, v: -dx * s + dy * c };
}

/** A direction in the world in frame `f`. */
export function dirIn(f: number, x: number, y: number, pets: Places): { x: number; y: number } {
  if (f === GRASS) return { x, y };
  const a = pets[f - 1].a;
  return { x: x * Math.cos(a) + y * Math.sin(a), y: -x * Math.sin(a) + y * Math.cos(a) };
}

/** The nearest spot a flea may be to (u, v) in frame `f`: on the fur (`share` of the way to its edge at most), or in the yard. */
export function keepIn(f: number, u: number, v: number, share = 1): { u: number; v: number } {
  if (f === GRASS) {
    const hw = YARD_W / 2 - 12;
    const hh = YARD_H / 2 - 12;
    return { u: Math.min(hw, Math.max(-hw, u)), v: Math.min(hh, Math.max(-hh, v)) };
  }
  const { a, b } = PETS[f - 1];
  const d = Math.hypot(u / a, v / b);
  if (d <= share) return { u, v };
  return { u: (u / d) * share, v: (v / d) * share };
}

/** Which patch of fur (u, v) is in, on an animal. */
export function patchAt(kind: Kind, u: number, v: number): number {
  const { a, b } = PETS[kind];
  const col = Math.min(FUR_COLS - 1, Math.max(0, Math.floor(((u / a + 1) / 2) * FUR_COLS)));
  const row = Math.min(FUR_ROWS - 1, Math.max(0, Math.floor(((v / b + 1) / 2) * FUR_ROWS)));
  return row * FUR_COLS + col;
}
/** The middle of a patch. */
export function patchMid(kind: Kind, i: number): { u: number; v: number } {
  const { a, b } = PETS[kind];
  return { u: (((i % FUR_COLS) + 0.5) / FUR_COLS) * 2 * a - a, v: ((Math.floor(i / FUR_COLS) + 0.5) / FUR_ROWS) * 2 * b - b };
}
/** Is any of a patch really fur (the grid's corners lie outside the oval)? */
export function patchOnFur(kind: Kind, i: number): boolean {
  const p = patchMid(kind, i);
  return Math.hypot(p.u / PETS[kind].a, p.v / PETS[kind].b) <= 1;
}
/** Can an animal reach this part of itself? Its neck and ears, not its back. */
export const isNeck = (kind: Kind, u: number): boolean => u > PETS[kind].a * NECK;

// ---------------------------------------------------------------- what players do

export type Cmd =
  | { k: 'in'; x: number; y: number; f: number }
  | { k: 'sip'; on: boolean }
  | { k: 'jump'; x: number; y: number; f: number }
  | { k: 'groom'; x: number; y: number }
  | { k: 'scratch' }
  | { k: 'tap' }
  | { k: 'hose' };

// ---------------------------------------------------------------- an animal

export const ACT_NONE = 0;
export const ACT_GROOM = 1;
export const ACT_SCRATCH = 2;
export const ACT_TAP = 3;

/** Everything an animal's tick reads and writes. */
export type Pet = Place & {
  kind: Kind;
  vx: number;
  vy: number;
  ix: number;
  iy: number;
  /** What it is busy with, and for how long it has been. It stands still meanwhile. */
  act: number;
  actMs: number;
  /** The spot on its friend a groom is aimed at. */
  u: number;
  v: number;
  /** Before the next groom and the next scratch. */
  groomWait: number;
  scratchWait: number;
  /** The dog has the hose in its mouth. */
  carry: boolean;
};

/** What of the yard a command looks at. */
export type Yard = { hoseX: number; hoseY: number; tapReady: boolean };

export function newPet(kind: Kind): Pet {
  // side by side in the middle, close enough to be friends and not on top of each other
  return { kind, x: kind === CAT ? -30 : 30, y: kind === CAT ? -95 : 95, a: kind === CAT ? 0 : Math.PI, vx: 0, vy: 0, ix: 0, iy: 0, act: ACT_NONE, actMs: 0, u: 0, v: 0, groomWait: 0, scratchWait: 0, carry: false };
}

/** Where an animal's nose is. */
export const noseOf = (p: Place, kind: Kind): { x: number; y: number } => ({ x: p.x + Math.cos(p.a) * PETS[kind].nose, y: p.y + Math.sin(p.a) * PETS[kind].nose });

/**
 * The spot on its friend an animal would groom from here: just past its nose, on the friend's fur.
 * Null when the friend is out of reach. In the friend's frame.
 */
export function groomSpot(me: Place, kind: Kind, pets: Places): { u: number; v: number } | null {
  const friend = frameOf(kind === CAT ? DOG : CAT);
  const nose = noseOf(me, kind);
  const at = toFrame(friend, nose.x + Math.cos(me.a) * GROOM_AHEAD, nose.y + Math.sin(me.a) * GROOM_AHEAD, pets);
  const spot = keepIn(friend, at.u, at.v, 0.88);
  const w = toWorld(friend, spot.u, spot.v, pets);
  return Math.hypot(w.x - nose.x, w.y - nose.y) <= GROOM_REACH ? spot : null;
}

/** How long each thing an animal does takes. */
export const actTime = (kind: Kind, act: number): number => (act === ACT_GROOM ? (kind === CAT ? LICK_MS : NUZZLE_MS) : act === ACT_SCRATCH ? SCRATCH_MS : act === ACT_TAP ? TAP_MS : 0);

// what an animal did on a tick or with a command
export const DID_START = 1;
export const DID_GROOM = 2;
export const DID_SCRATCH = 4;
export const DID_TAP = 8;
export const DID_HOSE = 16;
// and a flea
export const DID_JUMP = 32;
export const DID_LAND = 64;

/** Do one of an animal's commands. `live`: the round is on (before it, only the stick does anything). */
export function applyPetCmd(p: Pet, c: Cmd, yard: Yard, live: boolean): number {
  if (c.k === 'in') {
    const d = Math.hypot(c.x, c.y);
    const k = c.f !== GRASS ? 0 : d > 1 ? 1 / d : 1;
    p.ix = c.x * k;
    p.iy = c.y * k;
    return 0;
  }
  if (!live || p.act !== ACT_NONE) return 0;
  const start = (act: number): number => {
    p.act = act;
    p.actMs = 0;
    return DID_START;
  };
  switch (c.k) {
    case 'groom': {
      if (p.groomWait > 0 || p.carry) return 0;
      const s = keepIn(frameOf(p.kind === CAT ? DOG : CAT), c.x, c.y);
      p.u = s.u;
      p.v = s.v;
      return start(ACT_GROOM);
    }
    case 'scratch':
      return p.scratchWait > 0 || p.carry ? 0 : start(ACT_SCRATCH);
    case 'tap': {
      const n = noseOf(p, p.kind);
      const near = Math.min(Math.hypot(p.x - TAP.x, p.y - TAP.y), Math.hypot(n.x - TAP.x, n.y - TAP.y)) <= TAP_R;
      return p.kind === CAT && yard.tapReady && near ? start(ACT_TAP) : 0;
    }
    case 'hose': {
      if (p.kind !== DOG) return 0;
      if (p.carry) p.carry = false;
      else {
        const n = noseOf(p, p.kind);
        if (Math.min(Math.hypot(n.x - yard.hoseX, n.y - yard.hoseY), Math.hypot(p.x - yard.hoseX, p.y - yard.hoseY)) > HOSE_R) return 0;
        p.carry = true;
      }
      return DID_HOSE;
    }
    default:
      return 0;
  }
}

/** One tick of an animal. Returns what it finished (`DID_GROOM`, `DID_SCRATCH`, `DID_TAP`). */
export function stepPet(p: Pet): number {
  const dt = TICK_MS / 1000;
  const like = PETS[p.kind];
  let did = 0;
  p.groomWait = Math.max(0, p.groomWait - TICK_MS);
  p.scratchWait = Math.max(0, p.scratchWait - TICK_MS);
  if (p.act !== ACT_NONE) {
    p.actMs += TICK_MS;
    if (p.actMs >= actTime(p.kind, p.act) - 1e-6) {
      if (p.act === ACT_GROOM) {
        did = DID_GROOM;
        p.groomWait = p.kind === CAT ? LICK_WAIT_MS : NUZZLE_WAIT_MS;
      } else if (p.act === ACT_SCRATCH) {
        did = DID_SCRATCH;
        p.scratchWait = SCRATCH_WAIT_MS;
      } else did = DID_TAP;
      p.act = ACT_NONE;
      p.actMs = 0;
    }
  }
  const push = p.act === ACT_NONE ? Math.hypot(p.ix, p.iy) : 0;
  const k = Math.min(1, PET_ACCEL * dt);
  let sp = 0;
  if (push > 0.05) {
    // it turns toward the stick and walks the way it is turned: an animal does not slide sideways
    const want = Math.atan2(p.iy, p.ix);
    const off = Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a));
    const most = like.turn * dt;
    p.a += Math.max(-most, Math.min(most, off));
    p.a = Math.atan2(Math.sin(p.a), Math.cos(p.a));
    // turning on the spot when it has to go right about, at full speed when it is lined up
    sp = like.speed * Math.min(1, push) * (p.carry ? HOSE_SLOW : 1) * Math.max(0.15, Math.cos(off));
  }
  p.vx += (Math.cos(p.a) * sp - p.vx) * k;
  p.vy += (Math.sin(p.a) * sp - p.vy) * k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const hw = YARD_W / 2 - like.b;
  const hh = YARD_H / 2 - like.b;
  if (Math.abs(p.x) > hw) {
    p.x = Math.sign(p.x) * hw;
    p.vx = 0;
  }
  if (Math.abs(p.y) > hh) {
    p.y = Math.sign(p.y) * hh;
    p.vy = 0;
  }
  return did;
}

// ---------------------------------------------------------------- a flea

/** On its way through the air, from (u, v) in frame `f` to where the flea says it is. */
export type Air = { f: number; u: number; v: number; ms: number; total: number };

/** Everything a flea's tick reads and writes. */
export type Flea = {
  /** The frame it is in (or landing in), and where in it. */
  on: number;
  u: number;
  v: number;
  /** The stick, and the frame it was meant in: in any other it is let go of. */
  ix: number;
  iy: number;
  f: number;
  /** The player is holding DRINK. */
  sip: boolean;
  air: Air | null;
  /** Before the next jump. */
  wait: number;
};

export const newFlea = (on: number, u: number, v: number): Flea => ({ on, u, v, ix: 0, iy: 0, f: on, sip: false, air: null, wait: 0 });

/** Is it drinking: on an animal, and asked to? It stands still meanwhile. */
export const drinks = (b: Flea): boolean => b.sip && !b.air && b.on !== GRASS;
/** Is it crawling? */
export const crawls = (b: Flea): boolean => !b.air && !drinks(b) && b.f === b.on && (b.ix !== 0 || b.iy !== 0);
/** Is it holding on tight: on an animal, doing nothing else? */
export const grips = (b: Flea): boolean => b.on !== GRASS && !b.air && !b.sip && !crawls(b);

/** How far a jump may go within one frame. */
const reachIn = (from: number, to: number): number => (from === to && from !== GRASS ? HOP_R : JUMP_R);

/** Do one of a flea's commands. A jump lands where it says (cut to its reach when it stays in its frame: the server checks the others, `World.command`). */
export function applyFleaCmd(b: Flea, c: Cmd, live: boolean): number {
  switch (c.k) {
    case 'in': {
      const d = Math.hypot(c.x, c.y);
      const k = d > 1 ? 1 / d : 1;
      b.ix = c.x * k;
      b.iy = c.y * k;
      b.f = c.f;
      return 0;
    }
    case 'sip':
      b.sip = c.on;
      return 0;
    case 'jump': {
      if (!live || b.air || b.wait > 0) return 0;
      let { x, y } = c;
      const same = c.f === b.on;
      if (same) {
        const d = Math.hypot(x - b.u, y - b.v);
        const most = reachIn(b.on, c.f);
        if (d > most) {
          x = b.u + ((x - b.u) / d) * most;
          y = b.v + ((y - b.v) / d) * most;
        }
      }
      const to = keepIn(c.f, x, y);
      const total = same && b.on !== GRASS ? HOP_MS : JUMP_MS;
      b.air = { f: b.on, u: b.u, v: b.v, ms: 0, total };
      b.on = c.f;
      b.u = to.u;
      b.v = to.v;
      b.wait = total + JUMP_WAIT_MS;
      return DID_JUMP;
    }
    default:
      return 0;
  }
}

/** One tick of a flea. */
export function stepFlea(b: Flea): number {
  b.wait = Math.max(0, b.wait - TICK_MS);
  if (b.air) {
    b.air.ms += TICK_MS;
    if (b.air.ms < b.air.total - 1e-6) return 0;
    b.air = null;
    return DID_LAND;
  }
  if (crawls(b)) {
    const step = ((b.on === GRASS ? GRASS_CRAWL : CRAWL) * TICK_MS) / 1000;
    const p = keepIn(b.on, b.u + b.ix * step, b.v + b.iy * step);
    b.u = p.u;
    b.v = p.v;
  }
  return 0;
}

/** Where a flea is in the world, and how high (0 to 1 of a jump's arc), with the animals at `pets`. */
export function fleaAt(b: { on: number; u: number; v: number; air: Air | null }, pets: Places): { x: number; y: number; h: number } {
  const to = toWorld(b.on, b.u, b.v, pets);
  if (!b.air) return { x: to.x, y: to.y, h: 0 };
  const from = toWorld(b.air.f, b.air.u, b.air.v, pets);
  const k = Math.min(1, Math.max(0, b.air.ms / b.air.total));
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, h: 4 * k * (1 - k) };
}

/**
 * Where a jump goes, the way (dx, dy) points in the world, with the animals where the jumper sees
 * them: onto an animal it is not on, when one is in reach that way (any way, when the stick is at
 * rest); else a hop along the fur it is on; else out onto the grass.
 */
export function aimJump(b: Flea, dx: number, dy: number, pets: Places): { f: number; u: number; v: number } {
  const at = toWorld(b.on, b.u, b.v, pets);
  const d = Math.hypot(dx, dy);
  const still = d < 0.1;
  if (still && b.on === GRASS) {
    // on the grass with the stick at rest: at the nearer animal, onto it or as far as a hop goes
    const [c, o] = pets.map((p) => ({ x: p.x - at.x, y: p.y - at.y, d: Math.hypot(p.x - at.x, p.y - at.y) }));
    const n = c.d <= o.d ? c : o;
    if (n.d > 1) return aimJump(b, n.x / n.d, n.y / n.d, pets);
  }
  const ux = still ? 1 : dx / d;
  const uy = still ? 0 : dy / d;
  let best: { f: number; u: number; v: number } | null = null;
  let bestD: number = JUMP_R;
  for (const kind of [CAT, DOG] as const) {
    const f = frameOf(kind);
    if (f === b.on) continue;
    // toward a point part of the way out along the aim, so the stick chooses which end to land on
    const probe = still ? at : { x: at.x + ux * JUMP_R * 0.6, y: at.y + uy * JUMP_R * 0.6 };
    const p = toFrame(f, probe.x, probe.y, pets);
    const spot = keepIn(f, p.u, p.v, 0.8);
    let w = toWorld(f, spot.u, spot.v, pets);
    let away = Math.hypot(w.x - at.x, w.y - at.y);
    let to = spot;
    if (away > JUMP_R) {
      // the near edge may still be in reach
      const q = toFrame(f, at.x, at.y, pets);
      to = keepIn(f, q.u, q.v, 0.8);
      w = toWorld(f, to.u, to.v, pets);
      away = Math.hypot(w.x - at.x, w.y - at.y);
    }
    if (away > bestD) continue;
    if (!still && away > 1 && ((w.x - at.x) * ux + (w.y - at.y) * uy) / away < 0.55) continue;
    best = { f, u: to.u, v: to.v };
    bestD = away;
  }
  if (best) return best;
  if (b.on !== GRASS) {
    // the way a still flea hops: toward the middle of the back
    const dir = still ? { x: b.u > 0 ? -1 : 1, y: 0 } : dirIn(b.on, ux, uy, pets);
    const p = { u: b.u + dir.x * HOP_R, v: b.v + dir.y * HOP_R };
    const kept = keepIn(b.on, p.u, p.v);
    if (still || Math.hypot(kept.u - b.u, kept.v - b.v) > HOP_R * 0.4) return { f: b.on, ...kept };
  }
  const g = keepIn(GRASS, at.x + ux * JUMP_R * (b.on === GRASS ? 1 : 0.8), at.y + uy * JUMP_R * (b.on === GRASS ? 1 : 0.8));
  return { f: GRASS, ...g };
}

// a flea's bits, as sent in snapshots
export const F_SIP = 1;
export const F_CRAWL = 2;
export const F_KNOCKED = 4;
export const F_AWAY = 8;
/** An animal's: its player has dropped off, or left. */
export const P_AWAY = 1;
export const P_CARRY = 2;

// what lands on an animal
export const STRIKE_LICK = 0;
export const STRIKE_NUZZLE = 1;
export const STRIKE_SCRATCH = 2;
export const STRIKE_SOAK = 3;
