/**
 * The transform a 2D canvas keeps, for a drawing that has no canvas to keep it: `translate`,
 * `scale` and `rotate` mean what they mean on a `CanvasRenderingContext2D`, in the same order, so
 * drawing code moved from one to the other keeps its shape.
 */
export class Mat2d {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;

  identity(): this {
    this.a = this.d = 1;
    this.b = this.c = this.e = this.f = 0;
    return this;
  }

  copy(m: Mat2d): this {
    this.a = m.a;
    this.b = m.b;
    this.c = m.c;
    this.d = m.d;
    this.e = m.e;
    this.f = m.f;
    return this;
  }

  translate(x: number, y: number): this {
    this.e += this.a * x + this.c * y;
    this.f += this.b * x + this.d * y;
    return this;
  }

  scale(x: number, y: number): this {
    this.a *= x;
    this.b *= x;
    this.c *= y;
    this.d *= y;
    return this;
  }

  rotate(r: number): this {
    const cos = Math.cos(r);
    const sin = Math.sin(r);
    const { a, b, c, d } = this;
    this.a = a * cos + c * sin;
    this.b = b * cos + d * sin;
    this.c = c * cos - a * sin;
    this.d = d * cos - b * sin;
    return this;
  }

  /** Where the point `(x, y)` lands. */
  x(x: number, y: number): number {
    return this.a * x + this.c * y + this.e;
  }

  y(x: number, y: number): number {
    return this.b * x + this.d * y + this.f;
  }

  /** How much bigger things come out, for a width or a radius: exact when the two axes are scaled alike. */
  size(): number {
    return Math.sqrt(Math.abs(this.a * this.d - this.b * this.c));
  }
}
