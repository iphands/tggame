/**
 * Decoration that a game on the GPU can afford: a capped pool of little things that fly and fade
 * (dust, crumbs, sparks, snow), a camera jolt that dies out, and the one question of whether
 * decoration is wanted at all. Nothing here is a rule of any game, and nothing here is sent.
 *
 * The pool never grows and a mote let go of is used again, so a busy second makes no garbage. All
 * of it is drawn from the stage's atlas, so it costs quads and never a draw call.
 */
import { reducedMotion } from '../dom.js';
import type { Stage } from './stage.js';

/** `disc`: a flat dot. `ink`: a dot with an ink line round it. `glow`: light added to what is there. `ring`: a ring that grows. */
export type MoteKind = 'disc' | 'ink' | 'glow' | 'ring';
export type Mote = {
  kind: MoteKind;
  x: number;
  y: number;
  /** World units a second, and how much of that is gained downward each second. */
  vx: number;
  vy: number;
  fall: number;
  /** The share of its speed it keeps after a second (1: all of it). */
  keep: number;
  /** Ms lived, and ms to live. */
  t: number;
  life: number;
  /** Its radius at the start and at the end. */
  r0: number;
  r1: number;
  color: string;
  alpha: number;
};

export type MoteLook = Partial<Omit<Mote, 't' | 'x' | 'y'>>;

/** A frame longer than this moves the motes no further: they are not worth catching up. */
const LONGEST_MS = 60;

export type Motes = {
  /** The live ones are the first `n()` of these. */
  readonly all: readonly Mote[];
  n(): number;
  /** One more, if there is room for it. */
  add(x: number, y: number, look: MoteLook): void;
  /** `count` of them flung out from a point, `speed` world units a second give or take a half, between the angles `a0` and `a1`. */
  burst(x: number, y: number, count: number, speed: number, look: MoteLook, a0?: number, a1?: number): void;
  step(dtMs: number): void;
  clear(): void;
};

export function createMotes(most = 160, random: () => number = Math.random): Motes {
  const all: Mote[] = [];
  let n = 0;
  function add(x: number, y: number, look: MoteLook): void {
    if (n >= most) return;
    const m = (all[n] ??= {} as Mote);
    n += 1;
    m.kind = look.kind ?? 'disc';
    m.x = x;
    m.y = y;
    m.vx = look.vx ?? 0;
    m.vy = look.vy ?? 0;
    m.fall = look.fall ?? 0;
    m.keep = look.keep ?? 1;
    m.t = 0;
    m.life = Math.max(1, look.life ?? 400);
    m.r0 = look.r0 ?? 3;
    m.r1 = look.r1 ?? 0;
    m.color = look.color ?? '#fff';
    m.alpha = look.alpha ?? 1;
  }
  return {
    all,
    n: () => n,
    add,
    burst(x, y, count, speed, look, a0 = 0, a1 = Math.PI * 2) {
      for (let i = 0; i < count && n < most; i++) {
        const a = a0 + (a1 - a0) * random();
        const v = speed * (0.5 + random());
        add(x, y, look);
        const m = all[n - 1];
        m.vx += Math.cos(a) * v;
        m.vy += Math.sin(a) * v;
        m.life *= 0.75 + random() * 0.5;
      }
    },
    step(dtMs) {
      const ms = Math.min(LONGEST_MS, Math.max(0, dtMs));
      const s = ms / 1000;
      for (let i = n - 1; i >= 0; i--) {
        const m = all[i];
        m.t += ms;
        if (m.t >= m.life) {
          // the last live one takes its place, and it waits past the end to be used again
          n -= 1;
          all[i] = all[n];
          all[n] = m;
          continue;
        }
        const keep = m.keep === 1 ? 1 : m.keep ** s;
        m.vx *= keep;
        m.vy = m.vy * keep + m.fall * s;
        m.x += m.vx * s;
        m.y += m.vy * s;
      }
    },
    clear() {
      n = 0;
    },
  };
}

/** Where a mote's own units lie in the batch's view, for a game whose floor may lie turned: a point's x and y there, and how much bigger. */
export type Place = { x(x: number, y: number): number; y(x: number, y: number): number; k: number };

/**
 * Draw the live ones, in the batch's current view (or where `place` puts them in it). `ink` is the
 * colour of the line round the inked ones, `line` how wide it is.
 */
export function drawMotes(st: Stage, motes: Motes, ink = '#1f2440', line = 1.2, place?: Place): void {
  const n = motes.n();
  for (let i = 0; i < n; i++) {
    const m = motes.all[i];
    const k = m.t / m.life;
    const big = place ? place.k : 1;
    const x = place ? place.x(m.x, m.y) : m.x;
    const y = place ? place.y(m.x, m.y) : m.y;
    const r = (m.r0 + (m.r1 - m.r0) * k) * big;
    const alpha = m.alpha * (1 - k * k);
    if (r <= 0 || alpha <= 0) continue;
    if (m.kind === 'glow') st.glow(x, y, r, m.color, alpha);
    else if (m.kind === 'ring') st.ring(x, y, r, Math.max(1, m.r0 * big * 0.35 * (1 - k)), m.color, alpha);
    else {
      if (m.kind === 'ink') st.disc(x, y, r + line, ink, alpha);
      st.disc(x, y, r, m.color, alpha);
    }
  }
}

/**
 * Is decoration wanted? Not by those who asked for less motion, and not on a screen that has had
 * to step its picture down (`slow` is `createDynRes().slow()`): there the game comes first.
 */
export const decorated = (slow: boolean): boolean => !slow && !reducedMotion();

export type Jolt = {
  /** Something landed: `by` CSS pixels, dying out over `ms`. A smaller one never cuts a bigger one short. */
  hit(now: number, by: number, ms?: number): void;
  /** How far off the camera is now. The same object every time: read it, do not keep it. */
  at(now: number): { x: number; y: number };
};

/** A camera's jolt: a smooth wobble that dies out, and none at all for those who asked for less motion. */
export function createJolt(still: () => boolean = reducedMotion): Jolt {
  const out = { x: 0, y: 0 };
  let from = -1e9;
  let size = 0;
  let long = 1;
  const left = (now: number): number => (now < from || now >= from + long ? 0 : size * (1 - (now - from) / long) ** 2);
  return {
    hit(now, by, ms = 260) {
      if (by < left(now)) return;
      from = now;
      size = by;
      long = ms;
    },
    at(now) {
      const k = left(now);
      out.x = out.y = 0;
      if (k > 0.05 && !still()) {
        out.x = Math.sin((now - from) / 17) * k;
        out.y = Math.sin((now - from) / 13 + 1) * k;
      }
      return out;
    },
  };
}

export type Steps = {
  /**
   * Note where `id` is. Gives how far it went since this last gave anything, each time that comes
   * to `every`, else 0. A move of more than `jump` in a frame was not walked, and counts for nothing.
   */
  went(id: string | number, x: number, y: number, every: number, jump?: number): number;
  /** How far `id` has walked in all: what a stride is drawn from. */
  walked(id: string | number): number;
  /** Let go of everybody (a new round, or somewhere else to stand). */
  clear(): void;
};

/** Who has walked how far: for dust at the heels, a trail behind a ball, a swinging arm. */
export function createSteps(): Steps {
  const known = new Map<string | number, { x: number; y: number; since: number; all: number }>();
  return {
    went(id, x, y, every, jump = 120) {
      const o = known.get(id);
      if (!o) {
        // (balls come and go by the hundred: those long gone are let go of all at once)
        if (known.size > 200) known.clear();
        known.set(id, { x, y, since: 0, all: 0 });
        return 0;
      }
      const d = Math.hypot(x - o.x, y - o.y);
      o.x = x;
      o.y = y;
      if (d > jump) {
        o.since = 0;
        return 0;
      }
      o.all += d;
      o.since += d;
      if (o.since < every) return 0;
      const since = o.since;
      o.since = 0;
      return since;
    },
    walked: (id) => known.get(id)?.all ?? 0,
    clear: () => known.clear(),
  };
}
