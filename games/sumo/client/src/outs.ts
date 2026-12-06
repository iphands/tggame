/**
 * The ways a body goes out of the ring, and how each one is drawn. The server picks one per fall
 * and puts it on the `ko` event, so every client draws the same fall; each runs `OUT_MS` long.
 *
 * Every sequence is drawn in a frame at the point the body went out: +x is straight out of the
 * ring (the way it was travelling), +y is along the rim, whichever of the two points down the
 * screen. Distances are in body radii; sag and gravity are +y, a hop is -y.
 */
import { OUT_MS } from '../../shared/src/constants';
import type { OutVariant } from '../../shared/src/constants';
import { drawBody, INK, PAPER, SUN, shade, type OutFace } from './art';
import { noise, tone } from './audio';

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Where t sits in [a,b], as 0..1. */
const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a), 0, 1);
const out2 = (t: number): number => 1 - (1 - t) * (1 - t);
const out3 = (t: number): number => 1 - Math.pow(1 - t, 3);
const in2 = (t: number): number => t * t;
const io = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
/** Overshoots and settles: the cartoon snap. */
const back = (t: number): number => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const bounce = (t: number): number => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};
/** A shake that dies out: full straight after the impact, nothing by the end. */
const decay = (t: number, k: number): number => (t <= 0 ? 0 : Math.exp(-t * k));
const shakeAt = (t: number, amp: number, k: number): { x: number; y: number } => {
  const d = decay(t, k) * amp;
  return { x: Math.sin(t * 61) * d, y: Math.cos(t * 47) * d * 0.7 };
};
/** The same debris every loop, so a fall can be scrubbed and still look built. */
function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

type Xy = { x: number; y: number };

/** The frame a sequence is drawn in: where it went out, which way is out, and how big a body is. */
export type OutFrame = { x: number; y: number; ex: Xy; ey: Xy; r: number; a: number };

export function outFrame(x: number, y: number, dir: Xy, r: number): OutFrame {
  const d = Math.hypot(dir.x, dir.y) || 1;
  const ex = { x: dir.x / d, y: dir.y / d };
  let ey = { x: -ex.y, y: ex.x };
  if (ey.y < 0) ey = { x: ex.y, y: -ex.x }; // along the rim, whichever way is down the screen
  return { x, y, ex, ey, r, a: Math.atan2(ex.y, ex.x) };
}

/** A point k body-radii out of the ring and s along the rim. */
const at = (f: OutFrame, k: number, s = 0): Xy => ({
  x: f.x + f.ex.x * k * f.r + f.ey.x * s * f.r,
  y: f.y + f.ex.y * k * f.r + f.ey.y * s * f.r,
});

/** Where the head lands once the body has been spun by `rot`. */
const headPos = (x: number, y: number, r: number, rot: number): Xy => {
  const hy = -r * 0.62;
  return { x: x - Math.sin(rot) * hy, y: y + Math.cos(rot) * hy };
};

// ---- the eye candy the four share

/** A puff of dust: `age` 0..1, `n` puffs, all from a seeded scatter so it is the same every time. */
function dust(ctx: CanvasRenderingContext2D, x: number, y: number, age: number, n: number, seed: number, scale: number, color = '#e7cfa8'): void {
  if (age <= 0 || age >= 1) return;
  const rnd = seeded(seed);
  ctx.save();
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const sp = (0.5 + rnd() * 1.2) * scale;
    const s = (0.45 + rnd() * 0.8) * scale;
    ctx.globalAlpha = (1 - age) * 0.8;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * sp * age * 46, y + Math.sin(a) * sp * age * 20 - age * 16 * scale, s * (0.5 + age * 1.7), 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

/** Bits of the body flying: gravity does the rest, and the dirt stops them. */
function flyBits(ctx: CanvasRenderingContext2D, bits: { x: number; y: number; vx: number; vy: number; rot: number; spin: number; size: number; color: string; floor: number }[], t: number, gravity: number): void {
  for (const b of bits) {
    const raw = b.y + b.vy * t + 0.5 * gravity * t * t;
    const down = raw > b.floor;
    const x = b.x + b.vx * t * (down ? 1.3 : 1);
    const y = down ? b.floor : raw;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(b.rot + b.spin * t);
    ctx.globalAlpha = clamp(1.4 - t / 900, 0, 1);
    ctx.beginPath();
    ctx.moveTo(-b.size, -b.size * 0.6);
    ctx.lineTo(b.size, -b.size * 0.2);
    ctx.lineTo(b.size * 0.3, b.size);
    ctx.closePath();
    ctx.fillStyle = b.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }
}

/** A comic word in a starburst: pops in, holds, fades. `t` 0..1. */
function word(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, text: string, size: number): void {
  if (t <= 0 || t >= 1) return;
  const k = t < 0.18 ? back(t / 0.18) : 1;
  ctx.save();
  ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
  ctx.translate(x, y);
  ctx.rotate(-0.1);
  ctx.scale(k, k);
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const rr = (i % 2 ? size * 0.85 : size * 1.5) * (1 + 0.06 * Math.sin(i * 3));
    const xx = Math.cos(a) * rr * 1.5;
    const yy = Math.sin(a) * rr * 0.8;
    if (i === 0) ctx.moveTo(xx, yy);
    else ctx.lineTo(xx, yy);
  }
  ctx.closePath();
  ctx.fillStyle = SUN;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.font = `${size * 1.1}px Chewy, 'Patrick Hand', cursive`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.22;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Little stars circling a head: the universal "that went somewhat badly". */
function stars(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, n: number, rr: number, size: number): void {
  ctx.save();
  for (let i = 0; i < n; i++) {
    const a = t / 590 + (i / n) * TAU;
    const sx = x + Math.cos(a) * rr;
    const sy = y + Math.sin(a) * rr * 0.36 - rr * 0.1;
    const s = size * (0.8 + 0.25 * Math.sin(a));
    ctx.beginPath();
    for (let j = 0; j < 10; j++) {
      const aa = (j / 10) * TAU - Math.PI / 2;
      const rad = j % 2 ? s * 0.45 : s;
      const xx = sx + Math.cos(aa) * rad;
      const yy = sy + Math.sin(aa) * rad;
      if (j === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.closePath();
    ctx.fillStyle = SUN;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/** Lines radiating from a point, for an impact. */
function lines(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, n: number, rr: number): void {
  if (t <= 0 || t >= 1) return;
  ctx.save();
  ctx.globalAlpha = 1 - t;
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 4 * (1 - t) + 1;
  ctx.lineCap = 'round';
  const rnd = seeded(5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd() * 0.4;
    const r0 = rr * (0.5 + t * 1.5);
    const r1 = r0 + rr * (0.4 + rnd() * 0.5) * (1 - t * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0 * 0.7);
    ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1 * 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

/** A ring expanding and fading: a shockwave, or a hole where something used to be. */
function ringFx(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, rr: number, color: string, lw: number): void {
  if (t <= 0 || t >= 1) return;
  ctx.save();
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  ctx.ellipse(x, y, rr * (0.3 + t * 1.5), rr * (0.3 + t * 1.5) * 0.42, 0, 0, TAU);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw * (1 - t) + 1;
  ctx.stroke();
  ctx.restore();
}

/** A shadow on the dirt under a body that is in the air above it. */
function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, k: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.82 * k, r * 0.17 * k, 0, 0, TAU);
  ctx.fillStyle = `rgba(31,36,64,${0.24 * clamp(k, 0, 1)})`;
  ctx.fill();
}

/** A band that tapers along a line of points, each with its own half-width: the noodle. */
function taper(ctx: CanvasRenderingContext2D, ps: { x: number; y: number; w: number }[], color: string): void {
  if (ps.length < 2) return;
  const side = (i: number, s: number): Xy => {
    const a = ps[Math.max(0, i - 1)];
    const b = ps[Math.min(ps.length - 1, i + 1)];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const d = Math.hypot(tx, ty) || 1;
    return { x: ps[i].x + (s * -ty / d) * ps[i].w, y: ps[i].y + (s * tx / d) * ps[i].w };
  };
  ctx.beginPath();
  for (let i = 0; i < ps.length; i++) {
    const p = side(i, 1);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = side(i, -1);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Points along a quadratic curve, each with its own half-width. */
function quadPts(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n: number, w0: number, w1: number): { x: number; y: number; w: number }[] {
  const ps: { x: number; y: number; w: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const v = 1 - u;
    ps.push({ x: v * v * x0 + 2 * v * u * cx + u * u * x1, y: v * v * y0 + 2 * v * u * cy + u * u * y1, w: lerp(w0, w1, u) });
  }
  return ps;
}

// ---- the four

export type OutInstance = {
  /** How long it runs, in ms. */
  dur: number;
  draw(ctx: CanvasRenderingContext2D, f: OutFrame, t: number, color: string): void;
  /** Its noise, fired once per beat as t passes it. */
  sound(t: number, mine: boolean): void;
  /** The camera jolt after an impact, if it has one. */
  shake(t: number): { x: number; y: number } | null;
};

type Cue = { at: number; fn: (mine: boolean) => void };

/** Fires each cue once, in order, as `t` passes its beat. */
function makeCues(cues: Cue[]): (t: number, mine: boolean) => void {
  let cued = -1;
  return (t, mine) => {
    for (let i = 0; i < cues.length; i++) {
      if (cued < i && t >= cues[i].at) {
        cued = i;
        cues[i].fn(mine);
      }
    }
  };
}

const vol = (mine: boolean, near: number, far: number): number => (mine ? near : far);

function cartwheel(): OutInstance {
  const sound = makeCues([
    { at: 150, fn: (m) => noise(0.1, vol(m, 0.14, 0.1), 400, 1600) },
    { at: 800, fn: (m) => { tone('sine', 160, 48, 0.22, vol(m, 0.42, 0.26)); noise(0.18, vol(m, 0.3, 0.18), 800, 110); } },
    { at: 1250, fn: () => tone('sine', 320, 110, 0.3, 0.14) },
    { at: 1600, fn: () => { tone('sine', 660, 660, 0.07, 0.1); tone('sine', 830, 830, 0.07, 0.09, 0.1); } },
  ]);
  return {
    dur: OUT_MS,
    sound,
    shake(t) {
      return t >= 800 && t < 1100 ? shakeAt(t - 800, 8, 9) : null;
    },
    draw(ctx, f, t, color) {
      const r = f.r;
      const lie = f.a + Math.PI / 2; // lying on its back, head pointing out of the ring
      let k = 3.4;
      let rot = lie;
      let sx = 1;
      let sy = 1;
      let face: OutFace = 'dizzy';
      let flail = 0.22;
      let hop = 0;
      if (t < 150) {
        // plants at the rim
        const q = out2(seg(t, 0, 150));
        k = 0;
        sx = lerp(1, 1.3, q);
        sy = lerp(1, 0.68, q);
        face = 'stern';
        const p = at(f, 0);
        dust(ctx, p.x, p.y + r, seg(t, 0, 150), 6, 3, r / 40);
      } else if (t < 800) {
        // the cartwheel off it
        const q = seg(t, 150, 800);
        k = lerp(0, 3.0, out2(q));
        hop = Math.sin(Math.PI * q) * r * 2.2;
        rot = q * 2 * TAU;
        const st = Math.sin(Math.PI * q);
        sx = lerp(1.15, 0.88, st);
        sy = lerp(0.8, 1.2, st);
        face = 'wow';
        flail = 1;
      } else if (t < 950) {
        // and the bounce on the dirt
        const q = seg(t, 800, 950);
        k = lerp(3.0, 3.4, out3(q));
        sx = lerp(1.5, 1, out2(q));
        sy = lerp(0.55, 1, out2(q));
        face = 'wow';
        flail = 0.6 * (1 - q);
        const p = at(f, k);
        dust(ctx, p.x, p.y + r * 0.8, q, 10, 7, r / 34);
        ringFx(ctx, p.x, p.y + r * 0.7, q, r * 1.7, PAPER, 6);
        lines(ctx, p.x, p.y, q, 10, r * 1.6);
      } else if (t < 1250) {
        // it wobbles, then goes over
        const q = seg(t, 950, 1250);
        rot = lie * io(q) + Math.sin(t / 60) * 0.14 * (1 - q);
        sy = 1 + Math.sin(t / 66) * 0.06 * (1 - q);
        face = 'dizzy';
        flail = 0.5 * (1 - q);
      } else {
        rot = lie + Math.sin(t / 220) * 0.035;
        sy = 1 + Math.sin(t / 160) * 0.02;
        face = t > 1600 ? 'bye' : 'dizzy';
      }
      const p = at(f, k);
      const y = p.y - hop;
      shadow(ctx, p.x, p.y + r * 0.95, r, clamp(1 - hop / (r * 5), 0.35, 1));
      drawBody(ctx, p.x, y, r, color, 0, f.ex.x, f.ex.y, t, 0, { rot, sx, sy, face, flail, shadow: false });
      if (t > 1250) {
        const h = headPos(p.x, y, r, rot);
        stars(ctx, h.x, h.y - r * 0.2, t - 1250, 3, r * 1.15, r * 0.2);
      }
    },
  };
}

function pop(): OutInstance {
  const at0 = { x: 0, y: 0 };
  const sound = makeCues([
    { at: 60, fn: (m) => tone('sine', 300, 420, 0.1, vol(m, 0.1, 0.07)) },
    { at: 180, fn: (m) => tone('sine', 380, 560, 0.1, vol(m, 0.11, 0.08)) },
    { at: 280, fn: (m) => tone('sine', 470, 760, 0.1, vol(m, 0.12, 0.09)) },
    { at: 350, fn: (m) => { noise(0.22, vol(m, 0.42, 0.24), 1400, 200); tone('square', 220, 40, 0.2, vol(m, 0.3, 0.18)); } },
    { at: 1500, fn: (m) => noise(0.3, vol(m, 0.1, 0.06), 900, 200) },
  ]);
  return {
    dur: OUT_MS,
    sound,
    shake(t) {
      return t >= 350 && t < 650 ? shakeAt(t - 350, 11, 8) : null;
    },
    draw(ctx, f, t, color) {
      const r = f.r;
      const p0 = at(f, 0);
      at0.x = p0.x;
      at0.y = p0.y;
      if (t < 350) {
        // it puffs up until it cannot
        const g = seg(t, 0, 350);
        const inflate = t < 260 ? back(seg(t, 0, 260)) : 1;
        const s = 1 + 0.55 * inflate;
        let x = p0.x;
        let y = p0.y;
        if (g > 0.82) {
          x += Math.sin(t / 11) * 2.4;
          y += Math.cos(t / 13) * 2.4;
        }
        shadow(ctx, x, y + r * 0.95, r, 1);
        drawBody(ctx, x, y, r, color, 0, f.ex.x, f.ex.y, t, 0, {
          rot: Math.sin(t / 37) * 0.06 * g,
          sx: s * (1 + 0.05 * Math.sin(t / 30)),
          sy: s * (1 - 0.05 * Math.sin(t / 30)),
          face: g > 0.25 ? 'wow' : 'calm',
          shadow: false,
        });
        if (t > 260) {
          // the air it is taking in
          ctx.save();
          ctx.strokeStyle = 'rgba(255,246,232,.75)';
          ctx.lineWidth = 3;
          for (let i = 0; i < 3; i++) {
            const a = t / 110 + i * 2.1;
            const rr = r * s * (1.5 + 0.5 * Math.sin(a));
            ctx.beginPath();
            ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7, r * 0.16, 0, TAU);
            ctx.stroke();
          }
          ctx.restore();
        }
        return;
      }
      // bang
      const q = t - 350;
      const rnd = seeded(21);
      const bits = Array.from({ length: 20 }, () => {
        const a = rnd() * TAU;
        const v = 120 + rnd() * 320;
        return {
          x: p0.x, y: p0.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 130,
          rot: rnd() * TAU, spin: (rnd() - 0.5) * 14, size: r * (0.1 + rnd() * 0.16),
          color: rnd() < 0.5 ? color : shade(color, 0.7), floor: p0.y + r * (0.8 + rnd() * 1.4),
        };
      });
      flyBits(ctx, bits, q, 900);
      ringFx(ctx, p0.x, p0.y, seg(t, 350, 1000), r * 2.4, PAPER, 9);
      ringFx(ctx, p0.x, p0.y, seg(t, 410, 1050), r * 1.6, SUN, 6);
      dust(ctx, p0.x, p0.y, seg(t, 350, 850), 12, 13, r / 26);
      word(ctx, p0.x, p0.y - r * 1.5, seg(t, 350, 950), 'POP!', r * 0.9);
      // what is left: the mawashi flutters down, and the topknot plops
      if (t > 650) {
        const fk = seg(t, 650, 1400);
        const mx = p0.x + Math.sin(fk * 7) * r * 0.9 * (1 - fk);
        const my = lerp(p0.y - r * 2.2, p0.y + r * 0.9, bounce(fk));
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.sin(fk * 9) * 0.7 * (1 - fk) + 0.2);
        ctx.beginPath();
        ctx.roundRect(-r * 0.5, -r * 0.16, r, r * 0.32, r * 0.14);
        ctx.fillStyle = shade(color, 0.7);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, r * 0.1, r * 0.13, 0, TAU);
        ctx.fillStyle = shade(color, 0.55);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      if (t > 550) {
        const tk = seg(t, 550, 1300);
        const tx = lerp(p0.x - r * 0.6, p0.x - r * 1.9, tk);
        const ty = lerp(p0.y - r * 2.4, p0.y + r * 1.0, bounce(tk));
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(tk * 3);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.2, r * 0.12, 0, 0, TAU);
        ctx.fill();
        ctx.fillRect(-r * 0.05, -r * 0.2, r * 0.1, r * 0.22);
        ctx.restore();
        if (tk >= 1) {
          ctx.save();
          ctx.globalAlpha = clamp(1 - (t - 1300) / 400, 0, 1);
          ctx.font = `${r * 0.7}px Chewy, cursive`;
          ctx.fillStyle = PAPER;
          ctx.textAlign = 'center';
          ctx.fillText('…', p0.x + r * 1.6, p0.y - r * 0.4);
          ctx.restore();
        }
      }
    },
  };
}

function noodle(): OutInstance {
  const sound = makeCues([
    { at: 40, fn: (m) => tone('sine', 500, 900, 0.14, vol(m, 0.14, 0.1)) },
    { at: 700, fn: (m) => tone('sawtooth', 180, 620, 0.5, vol(m, 0.07, 0.05)) },
    { at: 1000, fn: (m) => { noise(0.12, vol(m, 0.34, 0.2), 2200, 400); tone('square', 900, 180, 0.16, vol(m, 0.2, 0.12)); } },
    { at: 1250, fn: (m) => { tone('sine', 220, 90, 0.16, vol(m, 0.3, 0.18)); noise(0.12, vol(m, 0.16, 0.1), 500, 150); } },
    { at: 1700, fn: (m) => tone('sine', 300, 520, 0.14, vol(m, 0.12, 0.08)) },
  ]);
  return {
    dur: OUT_MS,
    sound,
    shake(t) {
      return t >= 1000 && t < 1180 ? shakeAt(t - 1000, 5, 12) : null;
    },
    draw(ctx, f, t, color) {
      const r = f.r;
      const anchor = at(f, 0.15);
      if (t < 100) {
        // the toe catches on the straw
        const p = at(f, 0);
        shadow(ctx, p.x, p.y + r * 0.95, r, 1);
        drawBody(ctx, p.x, p.y, r, color, 0, f.ex.x, f.ex.y, t, 0, { rot: 0.2 * seg(t, 0, 100), face: 'shock', shadow: false });
        return;
      }
      if (t < 1000) {
        // and then it keeps going: a long, thin, regretful noodle, held at its longest
        const k = seg(t, 100, 800);
        const len = lerp(r * 0.9, r * 3.6, out2(k));
        const b = { x: anchor.x + f.ex.x * len, y: anchor.y + f.ex.y * len + r * 0.5 };
        const c = { x: (anchor.x + b.x) / 2, y: (anchor.y + b.y) / 2 + r * 0.8 };
        const a = Math.atan2(b.y - c.y, b.x - c.x);
        const thin = lerp(1, 0.45, k);
        taper(ctx, quadPts(anchor.x, anchor.y, c.x, c.y, b.x, b.y, 18, r * 0.34 * thin, r * 0.2 * thin), shade(color, 0.8));
        const tremble = k > 0.85 ? Math.sin(t / 14) * 2.5 * ((k - 0.85) / 0.15) : 0;
        shadow(ctx, b.x, b.y + r * 0.9, r, 0.7);
        drawBody(ctx, b.x + tremble, b.y, r * lerp(1, 0.86, k), color, 0, f.ex.x, f.ex.y, t, 0, {
          rot: a + Math.PI / 2, sx: lerp(1, 0.72, k), sy: lerp(1, 1.55, k), face: k > 0.3 ? 'wow' : 'shock', flail: 0.6, shadow: false,
        });
        if (k > 0.85) {
          ctx.save();
          ctx.globalAlpha = (k - 0.85) / 0.15;
          ctx.font = `${r * 0.62}px Chewy, cursive`;
          ctx.fillStyle = PAPER;
          ctx.textAlign = 'center';
          ctx.fillText('eeeeee', b.x + r * 0.3, b.y - r * 1.5);
          ctx.restore();
        }
        return;
      }
      // it let go
      const g = seg(t, 1000, 1250);
      const from = { x: anchor.x + f.ex.x * r * 3.6, y: anchor.y + f.ex.y * r * 3.6 + r * 0.5 };
      const to = at(f, 3.3, 0.3);
      let x = lerp(from.x, to.x, out2(g));
      let y = lerp(from.y, to.y + r * 0.6, in2(g) * 0.5 + g * 0.5);
      let rot = lerp(0, 2.4, g);
      let sx = 1;
      let sy = 1;
      let face: OutFace = 'shock';
      let flail = 1;
      let hop = -Math.sin(Math.PI * g) * r * 0.8;
      if (t >= 1250) {
        // and lands as something you could bounce
        const j = t - 1250;
        const wig = Math.cos(j / 48) * Math.exp(-j / 290);
        x = to.x;
        y = to.y;
        hop = 0;
        rot = 0.12 * wig;
        sx = 1 + 0.5 * wig;
        sy = 1 - 0.42 * wig;
        face = 'dizzy';
        flail = clamp(1 - j / 500, 0, 1);
        if (j < 300) {
          dust(ctx, to.x, to.y + r * 0.8, j / 300, 9, 29, r / 36);
          ringFx(ctx, to.x, to.y + r * 0.7, j / 300, r * 1.6, PAPER, 6);
        }
        if (j > 450) {
          // the mawashi, given up, lying beside it like a dropped ribbon
          ctx.save();
          ctx.translate(to.x - r * 1.5, to.y + r * 0.9);
          ctx.rotate(0.2 + Math.sin(j / 500) * 0.05);
          ctx.beginPath();
          ctx.roundRect(-r * 0.6, -r * 0.13, r * 1.2, r * 0.26, r * 0.12);
          ctx.fillStyle = shade(color, 0.7);
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = INK;
          ctx.stroke();
          ctx.restore();
        }
      } else if (t < 1180) {
        // the tail whipping back after the snap
        const w = seg(t, 1000, 1180);
        taper(
          ctx,
          quadPts(anchor.x, anchor.y, anchor.x + f.ex.x * r * (1 - w) * 1.6, anchor.y - r * (1 - w), anchor.x - f.ex.x * r * 1.4 * w, anchor.y + r * 0.6 * w, 12, r * 0.26 * (1 - w), r * 0.05),
          shade(color, 0.8),
        );
      }
      shadow(ctx, x, y + r * 0.95, r, clamp(1 - Math.abs(hop) / (r * 3), 0.4, 1));
      drawBody(ctx, x, y + hop, r, color, 0, f.ex.x, f.ex.y, t, 0, { rot, sx, sy, face, flail, shadow: false });
      if (t > 1750) {
        const h = headPos(x, y, r, rot);
        ctx.save();
        ctx.globalAlpha = clamp((t - 1750) / 250, 0, 1);
        ctx.font = `${r * 0.6}px Chewy, cursive`;
        ctx.fillStyle = PAPER;
        ctx.textAlign = 'center';
        ctx.fillText('boing?', h.x, h.y - r * 0.9);
        ctx.restore();
      }
    },
  };
}

function flop(): OutInstance {
  const sound = makeCues([
    { at: 0, fn: (m) => noise(0.5, vol(m, 0.14, 0.08), 2400, 700) },
    { at: 600, fn: (m) => tone('sawtooth', 700, 220, 0.5, vol(m, 0.06, 0.04)) },
    { at: 850, fn: (m) => { tone('sine', 200, 60, 0.2, vol(m, 0.36, 0.22)); noise(0.16, vol(m, 0.24, 0.14), 600, 120); } },
    { at: 1300, fn: (m) => noise(0.3, vol(m, 0.08, 0.05), 1800, 500) },
    { at: 1700, fn: (m) => { tone('sine', 900, 1400, 0.06, vol(m, 0.12, 0.08)); noise(0.06, 0.12, 2000, 800); } },
  ]);
  return {
    dur: OUT_MS,
    sound,
    shake(t) {
      return t >= 850 && t < 1100 ? shakeAt(t - 850, 8, 9) : null;
    },
    draw(ctx, f, t, color) {
      const r = f.r;
      if (t < 250) {
        // out of air, starting at the rim
        const p = at(f, lerp(0, 0.2, io(seg(t, 0, 250))));
        shadow(ctx, p.x, p.y + r * 0.95, r, 1);
        drawBody(ctx, p.x, p.y, r, color, 0, f.ex.x, f.ex.y, t, 0, { face: t < 120 ? 'calm' : 'wow', shadow: false });
        return;
      }
      if (t < 850) {
        // the air goes: it shrinks, spins faster, and drifts down and out
        const k = seg(t, 250, 850);
        const drift = at(f, lerp(0.2, 3.0, out2(k)));
        const x = drift.x + Math.sin(k * 11) * r * 0.5 * (1 - k);
        const y = drift.y + Math.sin(k * 7) * r * 0.3 * (1 - k) - Math.sin(Math.PI * k) * r * 0.6;
        const s = lerp(1, 0.62, out2(k));
        const rot = k * k * 16;
        // the jets of air it is losing
        ctx.save();
        for (let i = 0; i < 5; i++) {
          const a = ((t - 250) / 125 + i * 0.2) % 1;
          const ja = rot * 0.4 + i * 1.7;
          ctx.globalAlpha = (1 - a) * 0.7;
          ctx.beginPath();
          ctx.arc(x + Math.cos(ja) * r * s * (1 + a * 2.2), y + Math.sin(ja) * r * s * (1 + a * 2.2) * 0.7, r * 0.13 * (1 - a * 0.4), 0, TAU);
          ctx.fillStyle = PAPER;
          ctx.fill();
        }
        ctx.restore();
        shadow(ctx, x, y + r * 1.6, r, clamp(1 - (850 - t) / 600, 0.3, 1));
        drawBody(ctx, x, y, r * s, color, 0, f.ex.x, f.ex.y, t, 0, {
          rot, sx: 1 + 0.12 * Math.sin(t / 33), sy: 1 - 0.12 * Math.sin(t / 33), face: 'shock', flail: 1, shadow: false,
        });
        return;
      }
      // flat
      const j = t - 850;
      const wig = Math.cos(j / 53) * Math.exp(-j / 250);
      const p = at(f, 3.0);
      const sx = 1 + 0.85 * Math.max(0, wig) + 0.1;
      const sy = 1 - 0.6 * Math.max(0, wig) * 0.5 + 0.02;
      if (j < 300) {
        dust(ctx, p.x, p.y + r * 0.6, j / 300, 10, 61, r / 34);
        ringFx(ctx, p.x, p.y + r * 0.5, j / 300, r * 1.8, PAPER, 6);
      }
      shadow(ctx, p.x, p.y + r * 0.75, r, 1.3);
      drawBody(ctx, p.x, p.y + r * 0.28, r, color, 0, f.ex.x, f.ex.y, t, 0, { rot: 0.06 * wig, sx, sy, face: 'ko', shadow: false });
      // the last of the air, going out in a curl
      if (j > 200 && j < 750) {
        const k = (j - 200) / 550;
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let a = 0; a < TAU * 1.6; a += 0.2) {
          const rr = r * (0.2 + a * 0.12) * (0.5 + k);
          const xx = p.x + r * 1.1 + Math.cos(a + k * 4) * rr;
          const yy = p.y - r * 0.2 - k * r * 0.8 + Math.sin(a + k * 4) * rr * 0.6;
          if (a === 0) ctx.moveTo(xx, yy);
          else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
        ctx.restore();
      }
      // a bubble, and then it goes
      if (j > 700) {
        const k = seg(t, 1550, 1900);
        if (k < 1) {
          ctx.save();
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(p.x + r * 0.8 + k * r * 0.4, p.y - r * 0.4 - k * r * 1.6, r * 0.16 * (0.6 + k * 0.6), 0, TAU);
          ctx.strokeStyle = PAPER;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        } else {
          ringFx(ctx, p.x + r * 1.2, p.y - r * 2.0, seg(t, 1900, 2000), r * 0.5, PAPER, 3);
        }
      }
    },
  };
}

/** The sequence for one variant. A fall gets its own, so its beats and its debris are its own. */
export function makeOut(variant: OutVariant): OutInstance {
  if (variant === 'cartwheel') return cartwheel();
  if (variant === 'pop') return pop();
  if (variant === 'noodle') return noodle();
  return flop();
}
