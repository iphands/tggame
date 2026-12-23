/**
 * The tower as data: what there is to stand on, and the way up. Heights (`h`) are counted up from
 * the ground; the simulation's `y` points down, as on a screen, so a ledge at `h` is at `y = -h`.
 *
 * Whatever moves is a pure function of the tick, so it is never sent: both sides work it out.
 */
import { PHYS, TICK_HZ, TOWER_W } from './constants.js';

export type LedgeKind = 'ground' | 'roof' | 'chimney' | 'cradle' | 'top';
/** Goes to and fro by `dx` either side of where it is, once in `period` ticks, starting `phase` of the way round. */
export type Moves = { dx: number; period: number; phase: number };
export type Ledge = { h: number; x: number; w: number; kind: LedgeKind; moves?: Moves };
export type Tower = {
  ledges: Ledge[];
  /** The ledge that wins, and how high it is. */
  goal: number;
  height: number;
  /** For each ledge, the next on the shortest way up (its own number at the top; -1 where there is none). */
  next: number[];
};

type Row = [h: number, x: number, w: number, kind?: LedgeKind, moves?: [dx: number, seconds: number, phase?: number]];

/** The rooftops at sunset: wide roofs to begin with, then chimneys, and window cleaners' cradles. */
const ROOFTOPS: Row[] = [
  [130, 110, 230], [130, 560, 240],
  [265, 330, 230],
  [405, 70, 210], [405, 630, 210],
  [565, 360, 180],
  [735, 120, 180], [735, 600, 190],
  [900, 385, 140, 'chimney'],
  [1080, 385, 130, 'cradle', [190, 5.5]],
  [1260, 50, 230], [1260, 640, 210],
  [1440, 390, 140, 'chimney'],
  [1640, 180, 140],
  [1830, 400, 120, 'chimney'],
  [2020, 640, 170],
  [2205, 390, 120, 'cradle', [150, 4.6, 0.25]],
  // a long roof, to catch whoever comes down again
  [2400, 60, 480],
  [2590, 440, 120, 'chimney'],
  [2790, 650, 130],
  [2985, 400, 110, 'chimney'],
  [3180, 130, 150],
  [3375, 380, 120, 'cradle', [170, 4.2]],
  [3570, 640, 140],
  [3765, 400, 110, 'chimney'],
  [3965, 110, 170],
];

/** How far up, and how far across from edge to edge, the way up may ask a cat to jump. Both are well inside what one can. */
export const JUMP_H = 230;
export const JUMP_GAP = 165;

const span = (l: Ledge): [number, number] => [l.x - (l.moves?.dx ?? 0), l.x + l.w + (l.moves?.dx ?? 0)];

/** Is `b` one jump up from `a`? (Something that goes to and fro is waited for.) */
export function reaches(a: Ledge, b: Ledge): boolean {
  const up = b.h - a.h;
  if (up <= 0 || up > JUMP_H) return false;
  const [a0, a1] = span(a);
  const [b0, b1] = span(b);
  return Math.max(b0 - a1, a0 - b1) <= JUMP_GAP;
}

export function build(rows: Row[]): Tower {
  const ledges: Ledge[] = [{ h: 0, x: 0, w: TOWER_W, kind: 'ground' }];
  for (const [h, x, w, kind = 'roof', m] of rows) ledges.push({ h, x, w, kind, ...(m ? { moves: { dx: m[0], period: Math.round(m[1] * TICK_HZ), phase: m[2] ?? 0 } } : {}) });
  const height = Math.max(...ledges.map((l) => l.h)) + 200;
  const goal = ledges.push({ h: height, x: 240, w: 420, kind: 'top' }) - 1;
  // breadth first, down from the top
  const next = ledges.map(() => -1);
  next[goal] = goal;
  for (const queue = [goal]; queue.length; ) {
    const to = queue.shift()!;
    ledges.forEach((l, i) => {
      if (next[i] >= 0 || !reaches(l, ledges[to])) return;
      next[i] = to;
      queue.push(i);
    });
  }
  return { ledges, goal, height, next };
}

/** The one tower there is so far. */
export const TOWER = build(ROOFTOPS);

/** Where a ledge's left end is at tick `k`. */
export const ledgeX = (l: Ledge, k: number): number => (l.moves ? l.x + l.moves.dx * Math.sin((k / l.moves.period + l.moves.phase) * Math.PI * 2) : l.x);

/** The ledges as the rules read them, at one moment. `box`: the ground, which nobody drops through. */
export type Plat = { x: number; y: number; w: number; prevX: number; prevY: number; state: 'solid'; box?: true };
export type Deck = { tower: Tower; k: number; t: number; plats: Plat[] };

export function newDeck(tower: Tower): Deck {
  return { tower, k: 0, t: 0, plats: tower.ledges.map((l) => ({ x: l.x, y: -l.h, w: l.w, prevX: l.x, prevY: -l.h, state: 'solid', ...(l.kind === 'ground' ? { box: true as const } : {}) })) };
}

/** Put everything where it is at tick `k` (and where it was the tick before). */
export function setDeck(d: Deck, k: number, tickMs: number): void {
  d.k = k;
  d.t = k * tickMs;
  const { ledges } = d.tower;
  for (let i = 0; i < ledges.length; i++) {
    if (!ledges[i].moves) continue;
    d.plats[i].prevX = ledgeX(ledges[i], k - 1);
    d.plats[i].x = ledgeX(ledges[i], k);
  }
}

/** Where the n-th of the players starts, by the left side of its body: spread along the ground. */
export const startX = (n: number): number => 60 + ((n * 7) % 16) * ((TOWER_W - 120 - PHYS.playerW) / 15);
