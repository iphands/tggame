/** The small things in the air: bubbles, drops, sparkles, warm puffs and the odd heart. */

export const MAX_BITS = 260;
/** Floats each one takes in the GPU's buffer. */
export const FLOATS = 10;

export const BUBBLE = 0, DROP = 1, SPARKLE = 2, PUFF = 3, HEART = 4;

interface Bit {
  kind: number;
  x: number; y: number;
  vx: number; vy: number;
  size: number;
  turn: number;
  age: number;
  life: number;
  rgb: readonly [number, number, number];
}

const COLOURS: readonly (readonly [number, number, number])[] = [
  [0.86, 0.93, 1], [0.62, 0.85, 0.98], [1, 0.95, 0.72], [1, 0.95, 0.9], [0.96, 0.45, 0.6],
];

export class Bits {
  readonly data = new Float32Array(MAX_BITS * FLOATS);
  private list: Bit[] = [];
  count = 0;

  add(kind: number, x: number, y: number, spread: number, vx = 0, vy = 0): void {
    if (this.list.length >= MAX_BITS) return;
    const r = Math.random;
    const life = [1.6, 0.8, 0.7, 0.6, 1.5][kind];
    this.list.push({
      kind,
      x: x + (r() - 0.5) * spread, y: y + (r() - 0.5) * spread,
      vx: vx + (r() - 0.5) * 1.4, vy: vy + (r() - 0.5) * 1.4,
      size: [7 + r() * 15, 6 + r() * 6, 12 + r() * 20, 26 + r() * 30, 14 + r() * 12][kind],
      turn: kind === HEART ? (r() - 0.5) * 0.5 : 0,
      age: 0,
      life: life * (0.7 + r() * 0.6),
      rgb: COLOURS[kind],
    });
  }

  /** One sixtieth of a second; false when the air is clear. */
  step(): boolean {
    this.list = this.list.filter((b) => (b.age += 1 / 60) < b.life);
    this.count = this.list.length;
    this.list.forEach((b, i) => {
      if (b.kind === DROP) b.vy += 0.35;
      else if (b.kind === BUBBLE) { b.vy -= 0.02; b.vx += Math.sin(b.age * 6 + b.size) * 0.05; }
      else if (b.kind === HEART) b.vy = Math.max(-1.6, b.vy - 0.05);
      b.x += b.vx; b.y += b.vy;
      const t = b.age / b.life;
      const fade = b.kind === SPARKLE ? Math.sin(t * Math.PI) : Math.min(1, (1 - t) * 3, t * 12);
      const grow = b.kind === SPARKLE ? 0.4 + 0.6 * fade : b.kind === PUFF ? 0.6 + t : Math.min(1, t * 6 + 0.3);
      this.data.set([b.x, b.y, b.size * grow, b.kind, ...b.rgb, fade, b.turn, 0], i * FLOATS);
    });
    return this.count > 0;
  }
}
