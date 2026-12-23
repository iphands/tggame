/**
 * What a frame of the table is, as plain facts, and what draws one. `scene()` in `screens/play.ts`
 * does everything that changes with a frame (food easing to where the server has it, a pulse
 * fading, a spark that has had its time forgotten); the `Renderer` (`gl/renderer.ts`, on
 * the GPU) only draws what it is handed. The numbers and small sums of the drawing live here and
 * in `art.ts`, never a shape, a colour or a motion in the renderer alone.
 */
import type { Drawing } from '@tggame/base/client/gl/guard';
import { lerp } from '@tggame/base/client/interp';
import type { Motes } from '@tggame/base/client/gl/motes';
import type { Hand } from '@tggame/base/client/label';
import type { SteerView } from '@tggame/base/client/steer';
import { GRAVITY_REACH, PRIZE, PULL_REACH, SWALLOW_MS, TIERS } from '../../shared/src/constants';
import { canEat } from '../../shared/src/sim';
import { INK_COLOR } from './art';
import type { FoodView } from './live';

export type SceneHole = { id: string; x: number; y: number; r: number; flags: number; color: string; name: string; /** 0 to 1: just bitten. */ pulse: number; self: boolean };
export type Spark = { x: number; y: number; vx: number; vy: number; at: number; color: string };
export type Float = { x: number; y: number; at: number; text: string };

export type Scene = {
  now: number;
  /** The camera: where it looks, CSS pixels to the world unit, and the screen's size in CSS pixels. */
  view: SteerView;
  /** Canvas pixels to the CSS pixel. */
  dpr: number;
  /** The table's size (0 until a course has arrived: there is only grass). */
  w: number;
  h: number;
  /** What of the world is on the screen. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  holes: SceneHole[];
  /** The food on the screen, small under big: a list for each tier, then the prize boxes and the rotten fish. */
  byTier: FoodView[][];
  /** Our own hole, if we have one. */
  me: { x: number; y: number; r: number } | null;
  sparks: Spark[];
  floats: Float[];
  /** Crumbs, and the glitter of a prize. */
  motes: Motes;
  /** Decoration is wanted here: hot food steams, a big piece glints. */
  lively: boolean;
};

export interface Renderer extends Drawing<Scene> {
  /** A word about itself for the heartbeat. */
  info(): string;
  /** A font arrived late: whatever was baked without it is baked again. */
  stale(): void;
}

export const INK = INK_COLOR;
/** How long a piece takes to settle when laid, to tumble off the blanket, and how long a spark and a floating word last. */
export const LAID_MS = 260;
export const SPILL_MS = 420;
export const SPARK_MS = 380;
export const FLOAT_MS = 1100;

/** How one piece of food is drawn this frame: where, how big beside its own size, how far turned, how faded, and whether it wears the ring that says "too big for you". */
export type FoodPose = { x: number; y: number; size: number; turn: number; alpha: number; /** How far it has tipped over the edge of a hole: 0 lying flat, 1 on its way down. */ tip: number; warn: boolean };

/** Food drawn from the side (strawberry, sandwich, burger, lasagna): on its head it would look wrong. */
const UPRIGHT = new Set([0, 2, 3, 5]);

export function foodPose(f: FoodView, now: number, holes: readonly SceneHole[], me: Scene['me'], out: FoodPose): FoodPose {
  // every piece lies at its own angle; round food at any angle, the rest only a little askew
  const lie = UPRIGHT.has(f.tier) || f.tier >= TIERS.length ? (((f.id * 53) % 100) / 100 - 0.5) * 0.9 : (f.id * 2.399) % 6.283;
  const turn = lie + Math.sin(now / 70 + f.id) * 0.16 * f.nudge;
  out.x = f.x;
  out.y = f.y;
  out.alpha = 1;
  out.tip = 0;
  out.warn = false;
  if (f.state === 'on') {
    const age = (now - f.at) / LAID_MS;
    if (age < 1) {
      // dropped back onto the blanket
      out.alpha = age;
      out.size = 1.7 - 0.7 * age;
    } else out.size = f.tier === PRIZE ? 1 + 0.12 * Math.sin(now / 180 + f.id) : 1;
    out.turn = turn;
    out.warn = !!me && !canEat(me.r, f.r) && Math.hypot(f.x - me.x, f.y - me.y) < me.r + f.r + 22;
  } else if (f.state === 'eaten') {
    const t = (now - f.at) / SWALLOW_MS;
    const to = holes.find((o) => o.id === f.by);
    const k = t * t;
    if (to) {
      out.x = lerp(f.x, to.x, k);
      out.y = lerp(f.y, to.y, k);
    }
    out.size = 1 - 0.85 * t * t;
    out.tip = t;
    out.turn = turn + t * 2;
  } else {
    const t = (now - f.at) / SPILL_MS;
    out.alpha = 1 - t;
    out.size = 1 - 0.7 * t;
    out.turn = turn + t * 3;
  }
  return out;
}

/** The ring round food too big for our hole: dashes that creep round. */
export const WARN = { w: 3, color: '#ff5d73', dash: 9, gap: 7, out: 5 };
export const warnOffset = (now: number): number => -now / 40;

/** Super Gravity: rings of dashes from as far as the pull reaches, closing in and growing stronger. */
export const GRAVITY = { w: 4, color: 'rgba(142,68,217,.55)', dash: 14, gap: 12, rings: 3 };
/** How far in ring `i` has come (0 at the reach, 1 at the hole), which is also how strongly it is drawn. */
export const gravityIn = (now: number, i: number): number => (((now / 900 + i / GRAVITY.rings) % 1) + 1) % 1;
export const gravityR = (r: number, k: number): number => r + (r * (1 + PULL_REACH * GRAVITY_REACH) - r) * (1 - k);
export const gravityOffset = (now: number): number => now / 30;

/** Turbo: one ring of dashes racing round the rim. */
export const TURBO = { w: 5, color: '#ffb000', dash: 10, gap: 9, out: 7 };
export const turboOffset = (now: number): number => -now / 12;

/** Slowed: a queasy wobbling line round the hole. `SLOW.step` is the angle between its points. */
export const SLOW = { w: 6, color: 'rgba(122,154,58,.9)', step: Math.PI / 16 };
export const slowR = (r: number, a: number, now: number): number => r + 6 + Math.sin(a * 6 + now / 220) * 3;

/** A spark `t` (0 to 1) through its time: how big, and how far it has flown. */
export const sparkR = (t: number): number => 3.2 * (1 - t) + 1;
export const sparkFly = (t: number): number => t * 0.38;

/** A name over a hole (in CSS pixels, whatever the camera): how it is written, and how far over the rim. */
export const NAME: Hand = { font: "16px 'Patrick Hand', cursive", size: 16, color: INK, ink: 'rgba(255,250,240,.9)', inkWidth: 4 };
export const NAME_UP = 9;
/** The words that rise from the table. */
export const FLOAT: Hand = { font: "26px 'Chewy', cursive", size: 26, color: '#ff5d73', ink: INK, inkWidth: 5 };
/** Where on the screen a floating word is `t` through its time, kept clear of the edges, and how much of it is there. */
export const floatX = (sx: number, cw: number): number => Math.min(cw - 30, Math.max(30, sx));
export const floatY = (sy: number, ch: number, t: number): number => Math.min(ch - 30, Math.max(60, sy)) - t * 40;
export const floatAlpha = (t: number): number => 1 - t * t;

/** The pointer to a teammate off the screen: its three corners (pointing right), its ink, and how far in from the edge it sits. */
export const ARROW = [11, 0, -8, -9, -8, 9];
export const ARROW_INK = 2.5;
export const ARROW_IN = 18;

/** How wide the little map of the whole table is drawn, in CSS pixels; and whether there is one (not when the whole table is on the screen). */
export const mapWidth = (cw: number): number => Math.min(140, cw * 0.28);
export const mapWanted = (sc: Scene): boolean => sc.w > 0 && !(sc.x0 <= 0 && sc.y0 <= 0 && sc.x1 >= sc.w && sc.y1 >= sc.h);

/** Steam over hot food: how far puff `i` of a piece has risen (0 to 1), a little different for each piece. */
export const steamAt = (now: number, id: number, i: number): number => (now / 2600 + id * 0.37 + i * 0.5) % 1;
/** A glint crossing a big piece now and then: 0 mostly, up to 1 for a moment. */
export const glintAt = (now: number, id: number): number => Math.max(0, 1 - Math.abs(((now + id * 1373) % 5200) - 260) / 260);
/** How a prize box glows. */
export const prizeGlow = (now: number, id: number): number => 0.34 + 0.14 * Math.sin(now / 240 + id);
