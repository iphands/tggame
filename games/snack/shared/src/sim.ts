/**
 * The rules both sides run: how a mouse moves, takes hold, lifts and drags, and how the vacuum goes
 * round. Pure: no clock, no chance. The server runs it for everybody; a player's page runs the same
 * for its own mouse, and the thing it is holding, ahead of the server (`client/src/predict.ts`).
 */
import {
  CARRY, CARRY_ACCEL, CHIME_EVERY_MS, CHIME_MS, DRAG, FALL_MS, GRAB_REACH, GRAB_SLACK, HOLD_OUT, HOUSE_H, HOUSE_W, ITEMS, LIGHT_GRACE_MS, LIGHT_MS, MOUSE_R, NUDGE_MS, RUN, SIGNAL_EARLY_MS, SLOT_R, STUN_MS, STUN_SAFE_MS, STUN_THROW, TICK_MS, VAC_R, VAC_SPEED, WARN_MS,
  type ItemKind,
} from './constants.js';
import type { House } from './houses.js';

const DT = TICK_MS / 1000;

export type Mouse = {
  x: number;
  y: number;
  /** The stick: length 0 to 1. */
  ix: number;
  iy: number;
  /** Which thing it holds (-1: none), and where round it it stands. */
  hold: number;
  ox: number;
  oy: number;
  /** Bowled over: ms left of it, and the way it was thrown. Then left alone for `safe` ms. */
  stun: number;
  kx: number;
  ky: number;
  safe: number;
  /** In the cage: ms left of it (0: not). */
  cage: number;
};
/** Something to carry. `slot`: the outline it is in (-1: none yet), and then it stays there. */
export type Item = { kind: ItemKind; x: number; y: number; vx: number; vy: number; slot: number };

/** What a player can do: the stick, take hold of thing `i`, let go. */
export type Cmd = { k: 'in'; x: number; y: number } | { k: 'grab'; i: number } | { k: 'drop' };

/** What a tick or a command did. */
export const DID_GRAB = 1;
export const DID_DROP = 2;
export const DID_PLACE = 4;
export const DID_BONK = 8;

export const newMouse = (x: number, y: number): Mouse => ({ x, y, ix: 0, iy: 0, hold: -1, ox: 0, oy: 0, stun: 0, kx: 0, ky: 0, safe: 0, cage: 0 });
export const newItem = (i: { kind: ItemKind; x: number; y: number }): Item => ({ kind: i.kind, x: i.x, y: i.y, vx: 0, vy: 0, slot: -1 });

/** How many mice it takes to lift something, in a crew of `crew`: never every one of a small one. */
export const needOf = (kind: ItemKind, crew: number): number => Math.max(1, Math.min(ITEMS[kind].need, crew - 1));

/** Push a round thing out of the furniture and back into the house. */
export function pushOut(house: House, p: { x: number; y: number }, r: number): void {
  for (const s of house.solids) {
    const nx = Math.max(s.x, Math.min(s.x + s.w, p.x));
    const ny = Math.max(s.y, Math.min(s.y + s.h, p.y));
    const dx = p.x - nx;
    const dy = p.y - ny;
    const d = dx * dx + dy * dy;
    if (d >= r * r) continue;
    if (d > 1e-9) {
      const k = r / Math.sqrt(d);
      p.x = nx + dx * k;
      p.y = ny + dy * k;
    } else {
      // its middle is inside: out by the nearest side
      const out = [p.x - s.x, s.x + s.w - p.x, p.y - s.y, s.y + s.h - p.y];
      const side = out.indexOf(Math.min(...out));
      if (side === 0) p.x = s.x - r;
      else if (side === 1) p.x = s.x + s.w + r;
      else if (side === 2) p.y = s.y - r;
      else p.y = s.y + s.h + r;
    }
  }
  p.x = Math.max(r, Math.min(HOUSE_W - r, p.x));
  p.y = Math.max(r, Math.min(HOUSE_H - r, p.y));
}

/** The thing nearest to hand, or -1. `reach` is from its edge. */
export function toHand(m: { x: number; y: number }, items: readonly Item[], reach: number = GRAB_REACH): number {
  let best = -1;
  let bestD = reach;
  items.forEach((it, i) => {
    if (it.slot >= 0) return;
    const d = Math.hypot(it.x - m.x, it.y - m.y) - ITEMS[it.kind].r;
    if (d < bestD) [best, bestD] = [i, d];
  });
  return best;
}

/** Do what a command says. A thing may be a little further off than `toHand` would pick: it may have been moving. */
export function applyCmd(m: Mouse, cmd: Cmd, items: readonly Item[], live: boolean): number {
  if (cmd.k === 'in') {
    const d = Math.max(1, Math.hypot(cmd.x, cmd.y));
    m.ix = cmd.x / d;
    m.iy = cmd.y / d;
    return 0;
  }
  if (cmd.k === 'drop') {
    if (m.hold < 0) return 0;
    m.hold = -1;
    return DID_DROP;
  }
  const it = items[cmd.i];
  if (!live || !it || it.slot >= 0 || m.hold >= 0 || m.stun > 0 || m.cage > 0) return 0;
  const { r } = ITEMS[it.kind];
  const dx = m.x - it.x;
  const dy = m.y - it.y;
  const d = Math.hypot(dx, dy);
  if (d - r > GRAB_REACH + GRAB_SLACK) return 0;
  m.hold = cmd.i;
  const out = r + HOLD_OUT;
  m.ox = d > 1 ? (dx / d) * out : 0;
  m.oy = d > 1 ? (dy / d) * out : out;
  m.x = it.x + m.ox;
  m.y = it.y + m.oy;
  return DID_GRAB;
}

/** One tick of a mouse holding nothing. */
export function stepMouse(m: Mouse, house: House): void {
  if (m.safe > 0) m.safe = Math.max(0, m.safe - TICK_MS);
  if (m.cage > 0) {
    m.cage = Math.max(0, m.cage - TICK_MS);
    if (m.cage === 0) m.safe = STUN_SAFE_MS;
    return;
  }
  if (m.stun > 0) {
    // thrown fast, then sliding to a stop
    const k = (2 * STUN_THROW * (m.stun / STUN_MS)) / (STUN_MS / 1000);
    m.x += m.kx * k * DT;
    m.y += m.ky * k * DT;
    m.stun = Math.max(0, m.stun - TICK_MS);
    if (m.stun === 0) m.safe = STUN_SAFE_MS;
  } else {
    m.x += m.ix * RUN * DT;
    m.y += m.iy * RUN * DT;
  }
  pushOut(house, m, MOUSE_R);
}

/** One tick of a thing with `n` mice holding it, whose sticks add up to `(sx, sy)`. */
export function stepItem(it: Item, sx: number, sy: number, n: number, need: number, house: House): void {
  const speed = n >= need ? CARRY : DRAG;
  const k = Math.min(1, CARRY_ACCEL * DT);
  it.vx += ((sx / n) * speed - it.vx) * k;
  it.vy += ((sy / n) * speed - it.vy) * k;
  it.x += it.vx * DT;
  it.y += it.vy * DT;
  pushOut(house, it, ITEMS[it.kind].r);
}

/** How many things each slot of a house has in it. */
export function counts(house: House, items: readonly Item[]): number[] {
  const n = house.slots.map(() => 0);
  for (const it of items) if (it.slot >= 0) n[it.slot]++;
  return n;
}

/** The outline a thing has been brought to, or -1. */
export function slotFor(it: Item, house: House, filled: readonly number[]): number {
  return house.slots.findIndex((s, i) => s.takes === it.kind && filled[i] < s.n && Math.hypot(s.x - it.x, s.y - it.y) <= SLOT_R);
}
export function settle(it: Item, slot: number, house: House): void {
  Object.assign(it, { slot, x: house.slots[slot].x, y: house.slots[slot].y, vx: 0, vy: 0 });
}

// ---- the vacuum

/** Where the robot vacuum is at a tick, and the way it faces. Null in a house without one. */
export function vacAt(house: House, tick: number): { x: number; y: number; a: number } | null {
  const path = house.vac;
  if (!path) return null;
  let round = 0;
  for (let i = 0; i < path.length; i++) round += side(path, i);
  let d = (tick * DT * VAC_SPEED) % round;
  for (let i = 0; ; i++) {
    const l = side(path, i % path.length);
    if (d <= l) {
      const [x0, y0] = path[i % path.length];
      const [x1, y1] = path[(i + 1) % path.length];
      return { x: x0 + ((x1 - x0) * d) / l, y: y0 + ((y1 - y0) * d) / l, a: Math.atan2(y1 - y0, x1 - x0) };
    }
    d -= l;
  }
}
const side = (p: [number, number][], i: number): number => Math.hypot(p[(i + 1) % p.length][0] - p[i][0], p[(i + 1) % p.length][1] - p[i][1]);

/** Bowl a mouse over if the vacuum has reached it. It lets go of what it held. */
export function vacuum(m: Mouse, house: House, tick: number): number {
  if (m.stun > 0 || m.safe > 0 || m.cage > 0) return 0;
  const v = vacAt(house, tick);
  if (!v) return 0;
  const dx = m.x - v.x;
  const dy = m.y - v.y;
  const d = Math.hypot(dx, dy);
  if (d > VAC_R + MOUSE_R) return 0;
  m.kx = d > 1 ? dx / d : 1;
  m.ky = d > 1 ? dy / d : 0;
  m.stun = STUN_MS;
  m.hold = -1;
  return DID_BONK;
}

// ---- the light and the clock

/** The landing light, `stir` ms after somebody stirred (-1: nobody has). */
export const lightAt = (stir: number): 'off' | 'warn' | 'on' => (stir < 0 || stir >= WARN_MS + LIGHT_MS ? 'off' : stir < WARN_MS ? 'warn' : 'on');
/** Is anybody seen moving at that moment in trouble? */
export const caughtAt = (stir: number): boolean => stir >= WARN_MS + LIGHT_GRACE_MS && stir < WARN_MS + LIGHT_MS;

/** Is the grandfather clock striking, `playMs` into the night? And how long until it next does (or how long it has left). */
export function chimeAt(house: House, playMs: number): { on: boolean; ms: number } {
  if (!house.clock) return { on: false, ms: Infinity };
  const t = playMs % CHIME_EVERY_MS;
  const from = CHIME_EVERY_MS - CHIME_MS;
  return t >= from ? { on: true, ms: CHIME_EVERY_MS - t } : { on: false, ms: from - t };
}

/** If the cat were told "now!" at this moment, would the prize land while the clock is striking? */
export function goodMoment(house: House, playMs: number): boolean {
  const at = chimeAt(house, playMs + NUDGE_MS + FALL_MS);
  return at.on ? at.ms > 500 : at.ms < SIGNAL_EARLY_MS - 400;
}
