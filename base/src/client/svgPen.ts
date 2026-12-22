/**
 * A canvas context that writes SVG instead of pixels, for just the calls the games' art makes. A
 * game's cover (`scripts/make-cover.ts`) is drawn with it from the very code that draws the game:
 * hand it to a painter as its 2D context, then join `out`.
 */
type M = [number, number, number, number, number, number];
const n = (v: number): string => String(Math.round(v * 10) / 10);

export class SvgPen {
  fillStyle = '#000';
  strokeStyle = '#000';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  globalAlpha = 1;
  private m: M = [1, 0, 0, 1, 0, 0];
  private clipId = '';
  private d = '';
  private open = false;
  private stack: unknown[][] = [];
  private clips = 0;
  private last = { attrs: '', at: -1 };
  readonly out: string[] = [];

  save(): void {
    this.stack.push([this.fillStyle, this.strokeStyle, this.lineWidth, this.lineCap, this.lineJoin, this.globalAlpha, [...this.m], this.clipId]);
  }
  restore(): void {
    const s = this.stack.pop();
    if (s) [this.fillStyle, this.strokeStyle, this.lineWidth, this.lineCap, this.lineJoin, this.globalAlpha, this.m, this.clipId] = s as [string, string, number, string, string, number, M, string];
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    const [A, B, C, D, E, F] = this.m;
    this.m = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
  }
  translate(x: number, y: number): void {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x: number, y: number): void {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(a: number): void {
    this.transform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0);
  }
  private p(x: number, y: number): string {
    const [a, b, c, d, e, f] = this.m;
    return `${n(a * x + c * y + e)} ${n(b * x + d * y + f)}`;
  }
  beginPath(): void {
    this.d = '';
    this.open = false;
  }
  closePath(): void {
    this.d += 'Z';
  }
  moveTo(x: number, y: number): void {
    this.d += `M${this.p(x, y)}`;
    this.open = true;
  }
  lineTo(x: number, y: number): void {
    if (!this.open) return this.moveTo(x, y);
    this.d += `L${this.p(x, y)}`;
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.d += `Q${this.p(cx, cy)} ${this.p(x, y)}`;
  }
  rect(x: number, y: number, w: number, h: number): void {
    this.d += `M${this.p(x, y)}L${this.p(x + w, y)}L${this.p(x + w, y + h)}L${this.p(x, y + h)}Z`;
    this.open = true;
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, back = false): void {
    this.ellipse(x, y, r, r, 0, a0, a1, back);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, back = false): void {
    const full = Math.PI * 2;
    let sweep = a1 - a0;
    if (Math.abs(sweep) >= full) sweep = back ? -full : full;
    else if (back && sweep > 0) sweep -= full;
    else if (!back && sweep < 0) sweep += full;
    const parts = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const step = sweep / parts;
    const k = (4 / 3) * Math.tan(step / 4);
    const [c, s] = [Math.cos(rot), Math.sin(rot)];
    const at = (u: number, v: number): [number, number] => [x + u * rx * c - v * ry * s, y + u * rx * s + v * ry * c];
    this.lineTo(...at(Math.cos(a0), Math.sin(a0)));
    for (let i = 0; i < parts; i++) {
      const [p, q] = [a0 + i * step, a0 + (i + 1) * step];
      this.d += `C${this.p(...at(Math.cos(p) - k * Math.sin(p), Math.sin(p) + k * Math.cos(p)))} ${this.p(...at(Math.cos(q) + k * Math.sin(q), Math.sin(q) - k * Math.cos(q)))} ${this.p(...at(Math.cos(q), Math.sin(q)))}`;
    }
  }
  clip(): void {
    const id = `c${++this.clips}`;
    this.out.push(`<clipPath id="${id}"${this.clipId ? ` clip-path="url(#${this.clipId})"` : ''}><path d="${this.d}"/></clipPath>`);
    this.clipId = id;
  }
  private put(attrs: string, joins: boolean): void {
    if (!this.d) return;
    if (this.clipId) attrs += ` clip-path="url(#${this.clipId})"`;
    if (this.globalAlpha < 1) attrs += ` opacity="${n(this.globalAlpha * 100)}%"`;
    // strokes in a row with one pen are one path
    if (joins && this.last.attrs === attrs && this.last.at === this.out.length - 1) {
      this.out[this.last.at] = this.out[this.last.at].replace('"/>', `${this.d}"/>`);
      return;
    }
    this.out.push(`<path ${attrs} d="${this.d}"/>`);
    this.last = { attrs, at: this.out.length - 1 };
  }
  fill(): void {
    this.put(`fill="${this.fillStyle}"`, false);
  }
  stroke(): void {
    const w = this.lineWidth * Math.sqrt(Math.abs(this.m[0] * this.m[3] - this.m[1] * this.m[2]));
    this.put(`fill="none" stroke="${this.strokeStyle}" stroke-width="${n(w)}"${this.lineCap === 'butt' ? '' : ` stroke-linecap="${this.lineCap}"`}${this.lineJoin === 'miter' ? '' : ` stroke-linejoin="${this.lineJoin}"`}`, this.globalAlpha === 1);
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    const was = this.d;
    this.d = '';
    this.rect(x, y, w, h);
    this.fill();
    this.d = was;
  }
}
