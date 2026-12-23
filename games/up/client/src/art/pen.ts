/**
 * The pen everything is drawn with: outlines (lists of points), filled like a sticker, with a lit
 * side, a shaded one and an ink edge. Whole sprites get a white rim and a soft shadow (`sticker`).
 */
export type Ctx = CanvasRenderingContext2D;
export type P = [number, number];
export type Box = { x0: number; y0: number; x1: number; y1: number };

export const TAU = Math.PI * 2;
export const INK = '#2a2036';
export const PAPER = '#fff6e8';
export const SUN = '#ffd23f';

const rgb = (c: string): number[] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hex = (a: number[]): string => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, t: number): string => {
  const q = rgb(b);
  return hex(rgb(a).map((v, i) => v + (q[i] - v) * t));
};
export const dark = (c: string, t = 0.25): string => mix(c, '#1d1040', t);
export const pale = (c: string, t = 0.3): string => mix(c, '#fffdf2', t);

// ---- outlines

export function ell(x: number, y: number, rx: number, ry = rx, rot = 0): P[] {
  const n = Math.max(14, Math.min(48, Math.round((rx + ry) * 0.9)));
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return Array.from({ length: n }, (_, i): P => {
    const a = (i / n) * TAU;
    const u = Math.cos(a) * rx;
    const v = Math.sin(a) * ry;
    return [x + u * c - v * s, y + u * s + v * c];
  });
}
export function rr(x: number, y: number, w: number, h: number, r = 6): P[] {
  const q = Math.min(r, w / 2, h / 2);
  const out: P[] = [];
  for (const [cx, cy, a0] of [[x + w - q, y + q, -Math.PI / 2], [x + w - q, y + h - q, 0], [x + q, y + h - q, Math.PI / 2], [x + q, y + q, Math.PI]])
    for (let i = 0; i <= 5; i++) {
      const a = a0 + ((i / 5) * Math.PI) / 2;
      out.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]);
    }
  return out;
}
export const poly = (...pts: P[]): P[] => pts;
/** A smooth line through points (open), or round them (closed). */
export function curve(pts: P[], closed = false, step = 7): P[] {
  const n = pts.length;
  const at = (i: number): P => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const out: P[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < step; j++) {
      const t = j / step;
      const f = (k: 0 | 1): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
export const blob = (...pts: P[]): P[] => curve(pts, true);
/** A limb or a tail: a line with a width that changes along it, and round ends. */
export function tube(ctrl: P[], w0: number, w1 = w0): P[] {
  const l = ctrl.length > 2 ? curve(ctrl) : ctrl;
  const L: P[] = [];
  const R: P[] = [];
  const n = l.length - 1;
  let first = 0;
  let last = 0;
  l.forEach((p, i) => {
    const a = l[Math.max(0, i - 1)];
    const b = l[Math.min(n, i + 1)];
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (!i) first = t;
    last = t;
    const w = (w0 + (w1 - w0) * (i / n)) / 2;
    L.push([p[0] + Math.sin(t) * w, p[1] - Math.cos(t) * w]);
    R.unshift([p[0] - Math.sin(t) * w, p[1] + Math.cos(t) * w]);
  });
  const cap = (p: P, a0: number, w: number): P[] => [1, 2, 3, 4].map((i): P => {
    const a = a0 + (i / 5) * Math.PI;
    return [p[0] + (Math.cos(a) * w) / 2, p[1] + (Math.sin(a) * w) / 2];
  });
  return [...L, ...cap(l[n], last - Math.PI / 2, w1), ...R, ...cap(l[0], first + Math.PI / 2, w0)];
}
export const place = (pts: P[], x: number, y: number, a = 0): P[] => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([u, v]): P => [x + u * c - v * s, y + u * s + v * c]);
};
export const at = (x: number, y: number, a: number, u: number, v: number): P => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];

export type Fill = { /** A marking on something: no edge. */ flat?: boolean; /** Part of the scenery: a quieter edge. */ big?: boolean; w?: number };

export class Pen {
  constructor(readonly g: Ctx) {}
  private trace(pts: P[], open = false): void {
    const { g } = this;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    if (!open) g.closePath();
  }
  /** Whatever `fn` draws, kept inside an outline. */
  inside(pts: P[], fn: () => void): void {
    const { g } = this;
    g.save();
    this.trace(pts);
    g.clip();
    fn();
    g.restore();
  }
  shape(pts: P[], color: string, o: Fill = {}): void {
    const { g } = this;
    g.lineJoin = 'round';
    if (o.flat) {
      this.trace(pts);
      g.fillStyle = color;
      g.fill();
      return;
    }
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const d = Math.min(14, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.13);
    this.inside(pts, () => {
      this.trace(pts);
      g.fillStyle = dark(color, 0.2);
      g.fill();
      g.translate(-d * 0.7, -d);
      this.trace(pts);
      g.fillStyle = color;
      g.fill();
    });
    this.trace(pts);
    g.lineWidth = o.w ?? (o.big ? 2.5 : 3.4);
    g.strokeStyle = o.big ? dark(color, 0.45) : INK;
    g.stroke();
  }
  line(pts: P[], color = INK, w = 2.4): void {
    const { g } = this;
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = color;
    g.lineWidth = w;
    this.trace(pts, true);
    g.stroke();
  }
  dot(x: number, y: number, rx: number, ry = rx, color = INK): void {
    const { g } = this;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fillStyle = color;
    g.fill();
  }
  text(str: string, x: number, y: number, size: number, color = INK, rot = 0): void {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.font = `${size}px Chewy, "Comic Sans MS", cursive`;
    g.fillText(str, 0, 0);
    g.restore();
  }
}

/** How far the white rim and its shadow stand out from a sprite, in the units it is drawn in. */
export const RIM = 4;
/**
 * Draw a sprite the way a sticker looks: `fn`'s picture with a white rim and a soft shadow round
 * it. `g` is set to `k` pixels to the unit with its origin where the sprite's is.
 */
export function sticker(g: Ctx, fn: (p: Pen) => void): void {
  const { width, height } = g.canvas;
  const m = g.getTransform();
  const r = Math.max(1, RIM * m.a);
  const page = (): [HTMLCanvasElement, Ctx] => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return [c, c.getContext('2d')!];
  };
  const [src, a] = page();
  a.setTransform(m);
  fn(new Pen(a));
  const [sil, b] = page();
  b.drawImage(src, 0, 0);
  b.globalCompositeOperation = 'source-in';
  b.fillStyle = '#ffffff';
  b.fillRect(0, 0, width, height);
  const [ring, c] = page();
  for (let i = 0; i < 16; i++) c.drawImage(sil, Math.cos((i / 16) * TAU) * r, Math.sin((i / 16) * TAU) * r);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.shadowColor = 'rgba(42,20,60,.35)';
  g.shadowOffsetY = r * 0.8;
  g.shadowBlur = r * 0.4;
  g.drawImage(ring, 0, 0);
  g.shadowColor = 'transparent';
  g.drawImage(src, 0, 0);
  g.restore();
}
