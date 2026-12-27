/**
 * A small tank of water: Jos Stam's "stable fluids" on a coarse grid, with three colours of dye.
 * Coarse is enough, since the picture is a glow and is drawn blurred. Pure numbers: Deep lights it.
 */
export class Flow {
  readonly u: Float32Array;
  readonly v: Float32Array;
  readonly dye: [Float32Array, Float32Array, Float32Array];
  private readonly tmp: Float32Array;
  private readonly p: Float32Array;
  private readonly div: Float32Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    const n = w * h;
    const field = (): Float32Array => new Float32Array(n);
    this.u = field();
    this.v = field();
    this.dye = [field(), field(), field()];
    this.tmp = field();
    this.p = field();
    this.div = field();
  }

  /** Push the water at (x, y), in cells, with speed (du, dv) in cells a second. */
  push(x: number, y: number, r: number, du: number, dv: number): void {
    this.around(x, y, r, (i, f) => {
      this.u[i] += du * f;
      this.v[i] += dv * f;
    });
  }

  /** Push the water outward from a point: a pop. */
  burst(x: number, y: number, r: number, speed: number): void {
    this.around(x, y, r, (i, f, dx, dy) => {
      const d = Math.hypot(dx, dy) || 1;
      this.u[i] += (dx / d) * speed * f;
      this.v[i] += (dy / d) * speed * f;
    });
  }

  /** Let light into the water. Each colour is held under a ceiling, so a held finger never whites out. */
  ink(x: number, y: number, r: number, red: number, green: number, blue: number): void {
    const add = [red, green, blue];
    this.around(x, y, r, (i, f) => {
      for (let c = 0; c < 3; c++) this.dye[c][i] = Math.min(1.4, this.dye[c][i] + add[c] * f);
    });
  }

  /** The water's speed at a point, blended between cells. */
  speed(x: number, y: number): { u: number; v: number } {
    return { u: this.sample(this.u, x, y), v: this.sample(this.v, x, y) };
  }

  /** Move on by `dt` seconds. `fade` is how many seconds a glow takes to halve. */
  step(dt: number, fade: number): void {
    if (dt <= 0) return;
    const drag = Math.pow(0.5, dt / 1.6);
    for (let i = 0; i < this.u.length; i++) {
      this.u[i] *= drag;
      this.v[i] *= drag;
    }
    this.project();
    const u0 = this.u.slice();
    const v0 = this.v.slice();
    this.advect(this.u, u0, u0, v0, dt, 1);
    this.advect(this.v, v0, u0, v0, dt, 1);
    this.walls();
    const keep = Math.pow(0.5, dt / fade);
    for (const d of this.dye) {
      this.tmp.set(d);
      this.advect(d, this.tmp, this.u, this.v, dt, keep);
    }
  }

  private around(x: number, y: number, r: number, each: (i: number, f: number, dx: number, dy: number) => void): void {
    const reach = r * 2;
    for (let j = Math.max(1, Math.floor(y - reach)); j <= Math.min(this.h - 2, Math.ceil(y + reach)); j++) {
      for (let i = Math.max(1, Math.floor(x - reach)); i <= Math.min(this.w - 2, Math.ceil(x + reach)); i++) {
        const dx = i - x;
        const dy = j - y;
        each(j * this.w + i, Math.exp(-(dx * dx + dy * dy) / (r * r)), dx, dy);
      }
    }
  }

  private sample(f: Float32Array, x: number, y: number): number {
    const { w, h } = this;
    const cx = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x;
    const cy = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
    const xi = cx | 0;
    const yi = cy | 0;
    const fx = cx - xi;
    const fy = cy - yi;
    const i = yi * w + xi;
    return (f[i] * (1 - fx) + f[i + 1] * fx) * (1 - fy) + (f[i + w] * (1 - fx) + f[i + w + 1] * fx) * fy;
  }

  private advect(out: Float32Array, from: Float32Array, u: Float32Array, v: Float32Array, dt: number, keep: number): void {
    const { w, h } = this;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        out[i] = this.sample(from, x - u[i] * dt, y - v[i] * dt) * keep;
      }
    }
  }

  /** Take out whatever would squash the water: what is left swirls. */
  private project(): void {
    const { w, h, u, v, p, div } = this;
    p.fill(0);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        div[i] = -0.5 * (u[i + 1] - u[i - 1] + v[i + w] - v[i - w]);
      }
    }
    for (let k = 0; k < 14; k++) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          p[i] = (div[i] + p[i - 1] + p[i + 1] + p[i - w] + p[i + w]) * 0.25;
        }
      }
    }
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        u[i] -= 0.5 * (p[i + 1] - p[i - 1]);
        v[i] -= 0.5 * (p[i + w] - p[i - w]);
      }
    }
  }

  private walls(): void {
    const { w, h, u, v } = this;
    for (let x = 0; x < w; x++) v[x] = v[(h - 1) * w + x] = 0;
    for (let y = 0; y < h; y++) u[y * w] = u[y * w + w - 1] = 0;
  }
}
