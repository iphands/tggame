/**
 * The little things that move: dust at the heels, drops of goo, sparks, rings. And for each body,
 * how far it has walked and where it was a moment ago, which is what its hop and the after-images
 * of a boost are drawn from. All of it is worked out from what is already on the screen: nothing
 * here is sent, and nothing here is a rule.
 */
import { F_BEAST, F_BOOST, F_DASH } from '../../shared/src/constants';

type Ctx = CanvasRenderingContext2D;
/** One of the little things: what it is, where, how fast, how far through its `life` (seconds), how big, what colour (none for dust). */
export type Part = { kind: 'dust' | 'goo' | 'spark' | 'ring'; x: number; y: number; vx: number; vy: number; t: number; life: number; size: number; color: string };
export type Was = { x: number; y: number; facing: number; flags: number };
export type Trail = {
  x: number;
  y: number;
  /** World units walked so far, and since the last puff of dust. */
  walk: number;
  step: number;
  movedAt: number;
  /** Where it was lately, oldest first, one every `WAS_EVERY_MS`. */
  was: Was[];
  wasAt: number;
  seenAt: number;
};

/** A body that moves further than this in a frame did not walk there (a Beast door, a new round). */
const JUMP = 120;
const WAS_EVERY_MS = 40;
const WAS_KEPT = 12;
const MOST = 400;

export function createJuice() {
  const parts: Part[] = [];
  const trails = new Map<string, Trail>();

  function puff(kind: Part['kind'], x: number, y: number, vx: number, vy: number, life: number, size: number, color: string): void {
    if (parts.length < MOST) parts.push({ kind, x, y, vx, vy, t: 0, life, size, color });
  }

  return {
    /** Every one of them, for whoever draws them. */
    parts: parts as readonly Part[],

    /**
     * Note where a body is this frame. Kicks up dust behind it as it goes (drops of goo, in goo),
     * more of it at a boost or a dash. `dusty` is false for those who asked for less motion.
     */
    follow(id: string, x: number, y: number, facing: number, flags: number, now: number, inGoo: boolean, dusty: boolean): Trail {
      let tr = trails.get(id);
      if (!tr || Math.hypot(x - tr.x, y - tr.y) > JUMP) {
        tr = { x, y, walk: tr?.walk ?? 0, step: 0, movedAt: 0, was: [], wasAt: 0, seenAt: now };
        trails.set(id, tr);
      }
      const moved = Math.hypot(x - tr.x, y - tr.y);
      tr.x = x;
      tr.y = y;
      tr.seenAt = now;
      if (moved > 0.15) {
        tr.movedAt = now;
        tr.walk += moved;
        tr.step += moved;
      }
      const fast = (flags & (F_BOOST | F_DASH)) !== 0;
      if (dusty && tr.step > (fast ? 14 : 30)) {
        tr.step = 0;
        const bx = x - Math.cos(facing) * 9;
        const by = y + 11 - Math.sin(facing) * 6;
        if (inGoo) puff('goo', bx, by, (Math.random() - 0.5) * 30, -20 - Math.random() * 20, 0.5, 2.5, '#8fd94a');
        else puff('dust', bx, by, -Math.cos(facing) * 14 + (Math.random() - 0.5) * 16, -6 - Math.random() * 8, 0.5, flags & F_BEAST ? 5 : 3.5, '');
      }
      if (now - tr.wasAt >= WAS_EVERY_MS) {
        tr.wasAt = now;
        tr.was.push({ x, y, facing, flags });
        if (tr.was.length > WAS_KEPT) tr.was.shift();
      }
      return tr;
    },

    /** Is this body on the move? (It was a moment ago: steps come a frame at a time.) */
    moving: (tr: Trail, now: number): boolean => now - tr.movedAt < 120,

    /** A pill was taken here. */
    burst(x: number, y: number): void {
      puff('ring', x, y, 0, 0, 0.45, 10, '#ffd23f');
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        puff('spark', x, y, Math.cos(a) * 90, Math.sin(a) * 90, 0.4, 2, '#ffe680');
      }
    },

    /** Spikes came up through the floor here. */
    sparks(x: number, y: number): void {
      for (let k = 0; k < 5; k++) puff('spark', x + (Math.random() - 0.5) * 24, y, (Math.random() - 0.5) * 60, -70 - Math.random() * 50, 0.3, 1.6, '#ffffff');
    },

    /** A bubble in the goo. */
    bubble(x: number, y: number): void {
      puff('ring', x, y, 0, 0, 0.35, 3, '#b8f27a');
    },

    step(dt: number, now: number): void {
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.t += dt;
        if (p.t >= p.life) {
          parts.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'goo') p.vy += 160 * dt;
      }
      // a body not seen for a while is forgotten, so it does not hop out of the dark with an old trail
      for (const [id, tr] of trails) if (now - tr.seenAt > 500) trails.delete(id);
    },
  };
}

/** Draw the little things, in world units. The caller clips to what is in sight first. */
export function paintParts(c: Ctx, parts: readonly Part[]): void {
  for (const p of parts) {
    const t = p.t / p.life;
    c.globalAlpha = 1 - t;
    if (p.kind === 'dust') {
      c.globalAlpha = 0.4 * (1 - t);
      c.fillStyle = '#e8dcc8';
      c.beginPath();
      c.arc(p.x, p.y, p.size * (0.7 + t * 1.3), 0, Math.PI * 2);
      c.fill();
    } else if (p.kind === 'goo') {
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c.fill();
    } else if (p.kind === 'spark') {
      c.strokeStyle = p.color;
      c.lineWidth = p.size;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06);
      c.stroke();
    } else {
      c.strokeStyle = p.color;
      c.lineWidth = 2.5 * (1 - t) + 0.5;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (0.4 + t * 2.2), 0, Math.PI * 2);
      c.stroke();
    }
  }
  c.globalAlpha = 1;
}
