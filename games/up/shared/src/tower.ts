/**
 * The tower: what there is to stand on, what is in the way, and the way up. Built from the hand-made
 * floors of `layouts.ts`. Heights (`h`) are counted up from the ground; the simulation's `y` points
 * down, as on a screen, so a ledge at `h` is at `y = -h`.
 *
 * Whatever moves is a pure function of the tick, so it is never sent: both sides work it out.
 */
import { BISCUIT, CLIMB, PHYS, TICK_HZ, TOWER_W } from './constants.js';
import { ZONES, type Layout } from './layouts.js';

export type LedgeKind = 'ground' | 'floor' | 'plain' | 'chimney' | 'cradle' | 'lift' | 'awning' | 'biscuit' | 'jean' | 'top';
/** Goes to and fro by `dx` and up and down by `dy` either side of where it is, once in `period` ticks, starting `phase` of the way round. */
export type Moves = { dx: number; dy: number; period: number; phase: number };
export type Ledge = { h: number; x: number; w: number; kind: LedgeKind; zone: number; moves?: Moves; wet?: true; /** A cardboard box stands on it, here. */ box?: number };

export type ThingKind = 'duck' | 'cucumber' | 'sprinkler' | 'fan' | 'pigeon' | 'vent';
/** Something in the way. `x` is its middle, `h` its feet. */
export type Thing = {
  kind: ThingKind;
  zone: number;
  x: number;
  h: number;
  /** A duck goes this far either side; warm air rises this high; a fan blows this far. */
  reach: number;
  /** Ticks for once round, and where in it it starts. */
  period: number;
  phase: number;
  /** A fan's and a pigeon's way: 1 right, -1 left. */
  dir: 1 | -1;
};
export type Parcel = { x: number; h: number };

export type Tower = {
  ledges: Ledge[];
  things: Thing[];
  parcels: Parcel[];
  /** The height each zone's floor is at. */
  floors: number[];
  /** The ledge that wins, and how high it is. */
  goal: number;
  height: number;
  /** For each ledge, the next on the shortest way up (its own number at the top; -1 where there is none). */
  next: number[];
};

/** Everything is this heavy, this high up: the Moon is the Moon. */
export const weightAt = (t: Tower, h: number): number => (h > t.floors[2] - 60 ? CLIMB.moon : 1);

/** How far up, and how far across from edge to edge, the way up may ask a cat to jump. Both are well inside what one can. */
export const JUMP_H = [230, 230, 385] as const;
export const JUMP_GAP = [165, 165, 230] as const;

const across = (l: Ledge): [number, number] => [l.x - (l.moves?.dx ?? 0), l.x + l.w + (l.moves?.dx ?? 0)];

/** Is `b` one jump up from `a`? (Something that moves is waited for.) */
export function reaches(a: Ledge, b: Ledge): boolean {
  const up = b.h - (b.moves?.dy ?? 0) - (a.h + (a.moves?.dy ?? 0));
  // (an awning throws a cat higher than it could jump)
  if (b.h <= a.h || up > JUMP_H[a.zone] * (a.kind === 'awning' ? 1.45 : 1)) return false;
  const [a0, a1] = across(a);
  const [b0, b1] = across(b);
  return Math.max(b0 - a1, a0 - b1) <= JUMP_GAP[a.zone];
}

/** A duck turns round this far from the end of its ledge: there is always room at the end to stand and wait. */
const DUCK_EDGE = 72;
const ticks = (s: number): number => Math.round(s * TICK_HZ);

function addZone(t: Pick<Tower, 'ledges' | 'things' | 'parcels'>, zone: number, base: number, layout: Layout): number {
  let top = 0;
  layout.rows.forEach(([rel, x, w, ...tags], n) => {
    const h = base + rel;
    const l: Ledge = { h, x, w, kind: 'plain', zone };
    const mid = x + w / 2;
    const thing = (kind: ThingKind, o: Partial<Thing>): void => void t.things.push({ kind, zone, x: mid, h, reach: 0, period: 1, phase: ((n * 37) % 100) / 100, dir: 1, ...o });
    for (const tag of tags) {
      const [what, args = ''] = tag.split(':');
      const [a, s, phase = 0] = args.split(',').map(Number);
      if (what === 'slide') Object.assign(l, { kind: 'cradle', moves: { dx: a, dy: 0, period: ticks(s), phase } });
      else if (what === 'lift') Object.assign(l, { kind: 'lift', moves: { dx: 0, dy: a, period: ticks(s), phase } });
      else if (what === 'chimney' || what === 'awning' || what === 'biscuit' || what === 'jean') l.kind = what;
      else if (what === 'wet') l.wet = true;
      else if (what === 'box') l.box = x + w * 0.3;
      else if (what === 'parcel') t.parcels.push({ x: tags.length > 1 ? x + w * 0.78 : mid, h: h + 36 });
      else if (what === 'duck') thing('duck', { reach: w / 2 - DUCK_EDGE, period: Math.round(((w / 2 - DUCK_EDGE) * 4 * TICK_HZ) / 80) });
      else if (what === 'cuke') thing('cucumber', { x: x + w * 0.55 });
      else if (what === 'sprinkler') thing('sprinkler', { period: ticks(3.3) });
      else if (what === 'fanR') thing('fan', { x: x + 26, reach: 330, period: ticks(4.2) });
      else if (what === 'fanL') thing('fan', { x: x + w - 26, reach: 330, period: ticks(4.2), dir: -1 });
      else throw new Error(`no such thing on a ledge: ${tag}`);
    }
    t.ledges.push(l);
    top = Math.max(top, h + (l.moves?.dy ?? 0));
  });
  layout.air.forEach((a, n) => {
    const it = { zone, h: base + a[1], phase: 0, dir: 1 as const, period: 1, reach: 0 };
    if (a[0] === 'pigeon') t.things.push({ ...it, kind: 'pigeon', x: TOWER_W / 2, period: ticks(a[2]), phase: a[3] ?? 0, dir: n % 2 ? -1 : 1 });
    else if (a[0] === 'vent') t.things.push({ ...it, kind: 'vent', x: a[2], reach: a[3] });
    else t.parcels.push({ x: a[2], h: base + a[1] });
  });
  return top;
}

/** A tower of one layout from each zone, by number. */
export function build(pick: readonly number[], zones: readonly { layouts: readonly Layout[]; gap: number }[] = ZONES): Tower {
  const t = { ledges: [{ h: 0, x: 0, w: TOWER_W, kind: 'ground', zone: 0 }] as Ledge[], things: [] as Thing[], parcels: [] as Parcel[] };
  const floors: number[] = [];
  let base = 0;
  zones.forEach(({ layouts, gap }, z) => {
    floors.push(base);
    if (z) t.ledges.push({ h: base, x: 110, w: TOWER_W - 220, kind: 'floor', zone: z, box: 300 });
    base = addZone(t, z, base, layouts[pick[z] % layouts.length]) + gap;
  });
  while (floors.length < 3) floors.push(Infinity);
  const goal = t.ledges.push({ h: base, x: 230, w: 440, kind: 'top', zone: zones.length - 1 }) - 1;
  // breadth first, down from the top
  const next = t.ledges.map(() => -1);
  next[goal] = goal;
  for (const queue = [goal]; queue.length; ) {
    const to = queue.shift()!;
    t.ledges.forEach((l, i) => {
      if (next[i] >= 0 || !reaches(l, t.ledges[to])) return;
      next[i] = to;
      queue.push(i);
    });
  }
  return { ...t, floors, goal, height: base, next };
}

const swing = (m: Moves, k: number): number => Math.sin((k / m.period + m.phase) * Math.PI * 2);
/** Where a ledge's left end is at tick `k`, and how high it is. */
export const ledgeX = (l: Ledge, k: number): number => (l.moves?.dx ? l.x + l.moves.dx * swing(l.moves, k) : l.x);
export const ledgeH = (l: Ledge, k: number): number => (l.moves?.dy ? l.h + l.moves.dy * swing(l.moves, k) : l.h);

const turn = (t: Thing, k: number): number => {
  const f = (k / t.period + t.phase) % 1;
  return f < 0 ? f + 1 : f;
};
/** Where a thing's middle is at tick `k`. */
export function thingX(t: Thing, k: number): number {
  if (t.kind === 'duck') {
    const f = turn(t, k);
    return t.x + t.reach * (f < 0.5 ? f * 4 - 1 : 3 - f * 4);
  }
  if (t.kind === 'pigeon') {
    const f = turn(t, k);
    return (t.dir > 0 ? f : 1 - f) * (TOWER_W + 300) - 150;
  }
  return t.x;
}
export const thingH = (t: Thing, k: number): number => (t.kind === 'pigeon' ? t.h + Math.sin(k / 17) * 12 : t.h);
/** Which way it faces. */
export const thingDir = (t: Thing, k: number): 1 | -1 => (t.kind === 'duck' ? (turn(t, k) < 0.5 ? 1 : -1) : t.dir);
/** Is the water on, or the fan? */
export const thingOn = (t: Thing, k: number): boolean => (t.kind === 'sprinkler' ? turn(t, k) < 0.45 : t.kind === 'fan' ? turn(t, k) < 0.62 : true);
/** The last moment before the water comes on: it gurgles. */
export const thingWarns = (t: Thing, k: number): boolean => t.kind === 'sprinkler' && turn(t, k) > 0.82;

/** The ledges as the rules read them, at one moment. `box`: the ground, which nobody drops through. */
export type Plat = { x: number; y: number; w: number; prevX: number; prevY: number; state: 'solid' | 'gone'; box?: true };
/** A rope of yarn: where it hangs, from which height down to which, and from which tick. */
export type Rope = [x: number, top: number, bottom: number, from: number];
/** The tower at one tick, with the little about it that depends on what cats have done. That little is in every snapshot. */
export type Deck = {
  tower: Tower;
  k: number;
  t: number;
  plats: Plat[];
  /** Biscuits that have been stood on: ledge, and the tick it gives way. */
  crumbs: Map<number, number>;
  ropes: Rope[];
  /** Are there boxes to come back to? */
  boxes: boolean;
};

export function newDeck(tower: Tower, boxes = true): Deck {
  return {
    tower, k: 0, t: 0, crumbs: new Map(), ropes: [], boxes,
    plats: tower.ledges.map((l) => ({ x: l.x, y: -l.h, w: l.w, prevX: l.x, prevY: -l.h, state: 'solid', ...(l.kind === 'ground' ? { box: true as const } : {}) })),
  };
}

/** Is this biscuit in crumbs at tick `k`? */
export const crumbled = (d: Deck, i: number, k: number): boolean => {
  const at = d.crumbs.get(i);
  return at !== undefined && k >= at && k < at + BISCUIT.gone;
};

/** Put everything where it is at tick `k` (and where it was the tick before). */
export function setDeck(d: Deck, k: number, tickMs: number): void {
  d.k = k;
  d.t = k * tickMs;
  const { ledges } = d.tower;
  for (let i = 0; i < ledges.length; i++) {
    const l = ledges[i];
    const p = d.plats[i];
    if (l.moves) {
      p.prevX = ledgeX(l, k - 1);
      p.x = ledgeX(l, k);
      p.prevY = -ledgeH(l, k - 1);
      p.y = -ledgeH(l, k);
    } else if (l.kind === 'biscuit') p.state = crumbled(d, i, k) ? 'gone' : 'solid';
  }
}

/** Where the n-th of the players starts, by the left side of its body: spread along the ground. */
export const startX = (n: number): number => 60 + ((n * 7) % 16) * ((TOWER_W - 120 - PHYS.playerW) / 15);
