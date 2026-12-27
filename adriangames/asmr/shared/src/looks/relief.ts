/**
 * A field of heights a finger presses into: dents in slime, furrows in sand, creases in foil, a
 * wiped patch in fog. It remembers, and slowly forgets. Pure numbers: Macro lights it.
 */
export class Relief {
  readonly data: Float32Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Float32Array(w * h);
  }

  clear(): void {
    this.data.fill(0);
  }

  at(x: number, y: number): number {
    const xi = Math.min(this.w - 1, Math.max(0, Math.round(x)));
    const yi = Math.min(this.h - 1, Math.max(0, Math.round(y)));
    return this.data[yi * this.w + xi];
  }

  /**
   * Press a round fingertip in at (x, y), in cells. The middle is moved toward `depth`; a `ridge`
   * above 0 piles what was pushed aside up around the rim. Never goes past -1..1.
   */
  press(x: number, y: number, r: number, depth: number, ridge = 0): void {
    const reach = r * (ridge ? 1.7 : 1);
    const x0 = Math.max(0, Math.floor(x - reach));
    const x1 = Math.min(this.w - 1, Math.ceil(x + reach));
    const y0 = Math.max(0, Math.floor(y - reach));
    const y1 = Math.min(this.h - 1, Math.ceil(y + reach));
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const d = Math.hypot(i - x, j - y) / r;
        const k = j * this.w + i;
        if (d < 1) {
          const fall = (1 - d * d) ** 2;
          const next = this.data[k] + (depth - this.data[k]) * fall;
          this.data[k] = Math.max(-1, Math.min(1, next));
        } else if (ridge && d < 1.7) {
          const bump = Math.sin(((d - 1) / 0.7) * Math.PI) * ridge;
          if (this.data[k] < bump) this.data[k] += (bump - this.data[k]) * 0.35;
        }
      }
    }
  }

  /** A stroke: presses close enough together that a fast finger leaves a line, not a row of dots. */
  stroke(x0: number, y0: number, x1: number, y1: number, r: number, depth: number, ridge = 0): void {
    const n = Math.min(80, Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(0.5, r * 0.45))));
    for (let i = 1; i <= n; i++) this.press(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r, depth, ridge);
  }

  /** Forget a little: everything goes back toward flat, half of it gone in `halfLife` seconds. */
  relax(dt: number, halfLife: number): void {
    const keep = Math.pow(0.5, Math.max(0, dt) / halfLife);
    const d = this.data;
    for (let i = 0; i < d.length; i++) d[i] = Math.abs(d[i]) < 0.002 ? 0 : d[i] * keep;
  }

  /** Let steep places slump into their neighbours, `amount` 0..1: goo flows, sand holds. */
  slump(amount: number): void {
    const { w, h, data: d } = this;
    const k = amount * 0.25;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        d[i] += (d[i - 1] + d[i + 1] + d[i - w] + d[i + w] - 4 * d[i]) * k;
      }
    }
  }
}
