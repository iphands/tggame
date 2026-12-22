// Draws cover.svg, the card on the Game Night shelf, with the game's own Jean Ralphio, Obie and
// fleas: a canvas context that writes SVG instead of pixels, for just the calls art.ts makes.
// Run it again when they change: npx tsx scripts/make-cover.ts
import { writeFileSync } from 'node:fs';
import { CAT, DOG } from '../shared/src/constants';
import { INK, face, flea } from '../client/src/art';

const W = 800;
const H = 500;
type M = [number, number, number, number, number, number];
const n = (v: number): string => String(Math.round(v * 10) / 10);

class SvgPen {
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

const pen = new SvgPen();
const g = pen as unknown as CanvasRenderingContext2D;
const at = (x: number, y: number, size: number, a: number, draw: () => void): void => {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(size, size);
  draw();
  g.restore();
};
at(268, 296, 2.05, -0.07, () => face(g, CAT, 'calm'));
at(566, 318, 1.85, 0.08, () => face(g, DOG, 'itchy'));
for (const [x, y, r, color, a, sip] of [[196, 116, 19, '#ffd23f', -0.3, false], [412, 88, 24, '#ff9bd2', 0.2, false], [560, 128, 19, '#7bdff2', 0.1, true], [704, 118, 21, '#ffb26b', 0.4, false], [84, 214, 17, '#b8f2a5', -0.4, false]] as const) at(x, y, 1, a, () => flea(g, r, color, sip));

const daisy = (x: number, y: number, s: number): string => `<use href="#daisy" transform="translate(${x} ${y}) scale(${s})"/>`;
const hop = (d: string): string => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 14"/>`;
writeFileSync(
  new URL('../cover.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<!-- drawn by scripts/make-cover.ts: change it there -->
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ec8ff"/><stop offset="1" stop-color="#d9f4ff"/></linearGradient>
<g id="daisy"><g fill="#fff" stroke="${INK}" stroke-width="2"><circle cx="-7" r="6"/><circle cx="7" r="6"/><circle cy="-7" r="6"/><circle cy="7" r="6"/></g><circle r="5" fill="#ffd23f"/></g>
<path id="plank" d="M4 260V136L34 108L64 136V260z" fill="#c98d55" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/></defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${Array.from({ length: 12 }, (_, i) => `<use href="#plank" x="${i * 68 - 8}"/>`).join('')}
<path d="M-10 262Q200 226 400 246T810 240V510H-10z" fill="#7cc46a" stroke="${INK}" stroke-width="6"/>
<path d="M-10 400Q200 372 400 388T810 380V510H-10z" fill="#66b155"/>
${daisy(60, 330, 1)}${daisy(742, 300, 0.9)}${daisy(116, 452, 1.3)}${daisy(420, 464, 1.2)}${daisy(724, 440, 1.3)}
${hop('M220 108Q300 20 384 74')}${hop('M442 76Q510 30 552 98')}
${pen.out.join('\n')}
</svg>
`,
);
console.log('cover.svg written');
