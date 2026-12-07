/** All the art, drawn in code: the ring, the bodies and the power-ups. */
import { ARENA, FLAG_FEATHER, FLAG_GREASE, FLAG_HEAVY, FLAG_OVER, MIN_RING_R, PRINT_FADE_MS, PUFF_FADE_MS, RING_R } from '../../shared/src/constants';

export const INK = '#1f2440';
export const PAPER = '#fff6e8';
export const SUN = '#ffd23f';
export const EARTH = '#8f4a2a';
export const CLAY_HI = '#eec48d';
export const CLAY_LO = '#d3a468';
export const STRAW = '#c98b4a';
export const HOT = '#e04a2f';
export const POWER_NAMES = ['Heavy', 'Grease', 'Overcharge', 'Feather'];

/** `hex` darkened (k < 1) or lightened (k > 1). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number): number => Math.round(Math.min(255, Math.max(0, ((n >> shift) & 255) * k)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number): number => Math.round((((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** How far the ring has closed in, 0 at the start to 1 at the smallest. */
export const ringHeat = (ringR: number): number => Math.min(1, Math.max(0, (RING_R - ringR) / (RING_R - MIN_RING_R)));

/**
 * The ring this frame, as numbers: everything about it scales with `band` (a trim of fixed width
 * would swamp a ring that has closed right in), the rim glows hotter as it closes, and once it has
 * started to a dashed warning circles it. Both drawings go by these.
 */
export function arenaLook(now: number, ringR: number) {
  const heat = ringHeat(ringR);
  const band = Math.max(0.3, ringR / RING_R);
  return {
    cx: ARENA / 2,
    cy: ARENA / 2,
    band,
    shadow: { dx: 8 * band, dy: 12 * band, r: ringR + 24 * band, color: 'rgba(40,10,4,.35)' },
    rim: { r: ringR + 20 * band, color: mix(STRAW, HOT, heat), line: 5 },
    clay: { r: ringR, line: 4 },
    lines: { color: 'rgba(255,246,232,.8)', x: -55 * band, w: 110 * band, h: 7 * band, y: [-17 * band, 10 * band] },
    warn: heat > 0 ? { r: ringR + (30 + 5 * Math.sin(now / 190)) * band, w: 4, color: `rgba(224,74,47,${0.45 + 0.3 * Math.sin(now / 150)})`, dash: 16, gap: 12, offset: -now / 40 } : null,
  };
}

/** The clay of a ring of radius `r` about the origin: lighter a little above the middle. */
export function clayFill(ctx: CanvasRenderingContext2D, r: number): CanvasGradient {
  const g = ctx.createRadialGradient(0, -r * 0.25, r * 0.1, 0, 0, r);
  g.addColorStop(0, CLAY_HI);
  g.addColorStop(1, CLAY_LO);
  return g;
}

/**
 * The ground, the straw rim and the clay: everything outside the ring is packed earth, and once
 * the ring starts to close the rim glows hotter and a dashed warning circles it.
 */
export function drawArena(ctx: CanvasRenderingContext2D, now: number, ringR: number, x0: number, y0: number, x1: number, y1: number): void {
  const a = arenaLook(now, ringR);
  const { cx, cy } = a;

  ctx.fillStyle = EARTH;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

  // a shadow under the whole ring
  ctx.beginPath();
  ctx.arc(cx + a.shadow.dx, cy + a.shadow.dy, a.shadow.r, 0, Math.PI * 2);
  ctx.fillStyle = a.shadow.color;
  ctx.fill();

  // the straw rim, glowing as the ring closes
  ctx.beginPath();
  ctx.arc(cx, cy, a.rim.r, 0, Math.PI * 2);
  ctx.fillStyle = a.rim.color;
  ctx.fill();
  ctx.lineWidth = a.rim.line;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // the clay
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.arc(0, 0, a.clay.r, 0, Math.PI * 2);
  ctx.fillStyle = clayFill(ctx, a.clay.r);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, a.clay.r, 0, Math.PI * 2);
  ctx.lineWidth = a.clay.line;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // the starting lines
  ctx.fillStyle = a.lines.color;
  for (const y of a.lines.y) ctx.fillRect(cx + a.lines.x, cy + y, a.lines.w, a.lines.h);

  // the closing warning
  if (a.warn) {
    ctx.beginPath();
    ctx.arc(cx, cy, a.warn.r, 0, Math.PI * 2);
    ctx.lineWidth = a.warn.w;
    ctx.strokeStyle = a.warn.color;
    ctx.setLineDash([a.warn.dash, a.warn.gap]);
    ctx.lineDashOffset = a.warn.offset;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** A footprint's two half-widths and colour, how strong it starts; and the same for a puff of dust, which also rises and swells as it fades. */
export const PRINT_LOOK = { rx: 13, ry: 7, color: shade(CLAY_LO, 0.72), alpha: 0.5 };
export const PUFF_LOOK = { color: PAPER, alpha: 0.55, rise: 22, swell: 1.6 };

/** One footprint pressed into the clay, and one dust puff: where, and when it was stamped. */
export type Print = { x: number; y: number; at: number };
export type Puff = { x: number; y: number; at: number; r: number };

/**
 * The clay memory: footprints fading under whoever walked, and dust puffing off a hard drive.
 * Atmosphere for every body — it marks no one and names no one.
 */
export function drawPrints(ctx: CanvasRenderingContext2D, prints: Print[], puffs: Puff[], now: number): void {
  const PI2 = Math.PI * 2;
  for (const p of prints) {
    const t = (now - p.at) / PRINT_FADE_MS;
    if (t >= 1) continue;
    ctx.save();
    ctx.globalAlpha = (1 - t) * PRINT_LOOK.alpha;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, PRINT_LOOK.rx, PRINT_LOOK.ry, 0, 0, PI2);
    ctx.fillStyle = PRINT_LOOK.color;
    ctx.fill();
    ctx.restore();
  }
  for (const p of puffs) {
    const t = (now - p.at) / PUFF_FADE_MS;
    if (t >= 1) continue;
    ctx.save();
    ctx.globalAlpha = (1 - t) * PUFF_LOOK.alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y - t * PUFF_LOOK.rise, p.r * (1 + t * PUFF_LOOK.swell), 0, PI2);
    ctx.fillStyle = PUFF_LOOK.color;
    ctx.fill();
    ctx.restore();
  }
}

/** The pear silhouette in unit terms of `r`: narrow shoulders over wide hips. */
function pearPath(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.5);
  ctx.quadraticCurveTo(-r * 0.95, -r * 0.25, -r * 0.95, r * 0.32);
  ctx.quadraticCurveTo(-r * 0.95, r * 0.87, 0, r * 0.94);
  ctx.quadraticCurveTo(r * 0.95, r * 0.87, r * 0.95, r * 0.32);
  ctx.quadraticCurveTo(r * 0.95, -r * 0.23, 0, -r * 0.5);
  ctx.closePath();
}

/** The face on the head: `calm` is the game's own, the rest are for the bit where it goes out. */
export type OutFace = 'calm' | 'stern' | 'wow' | 'shock' | 'dizzy' | 'ko' | 'bye' | 'serene';

/** What an out-of-bounds animation wants doing to the body beyond where it is and which way it looks. */
export type BodyPose = {
  rot?: number;
  sx?: number;
  sy?: number;
  face?: OutFace;
  /** a waddle cycle while it walks (0..1) */
  run?: number;
  /** limbs flailing while it tumbles (0..1) */
  flail?: number;
  alpha?: number;
  /** false when the animation draws its own ground shadow for a body in the air */
  shadow?: boolean;
};

/**
 * One body: a squat pear-shaped rikishi — wide belly, mawashi, head sunk into the shoulders,
 * stubby legs — turned a little toward where it heads. `pulse` (0..1) is a hit flash;
 * `fdx,fdy` is the direction it faces; `pose` is what an out-of-bounds animation adds.
 */
export function drawBody(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, flags: number, fdx: number, fdy: number, now: number, pulse: number, pose?: BodyPose): void {
  const d = Math.hypot(fdx, fdy);
  const ux = d > 0.01 ? fdx / d : 0;
  const uy = d > 0.01 ? fdy / d : -1;
  const px = -uy; // perpendicular to the heading, for laying the face across it
  const py = ux;
  const PI2 = Math.PI * 2;
  const run = pose?.run ?? 0;
  const flail = pose?.flail ?? 0;
  ctx.save();
  if (pose?.alpha !== undefined) ctx.globalAlpha *= pose.alpha;
  ctx.translate(x, y);
  if (pose?.rot) ctx.rotate(pose.rot);
  ctx.scale(pose?.sx ?? 1, pose?.sy ?? 1);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const main = r * 0.17;
  const fine = r * 0.13;

  // ground shadow under the stubby feet
  if (pose?.shadow !== false) {
    ctx.beginPath();
    ctx.ellipse(0, r * 1.02, r * 0.8, r * 0.16, 0, 0, PI2);
    ctx.fillStyle = 'rgba(31,36,64,.22)';
    ctx.fill();
  }

  // stubby legs: a waddle while it walks, a flail while it tumbles
  const swing = run * 0.5 * Math.sin(now / 50) + flail * 0.9 * Math.sin(now / 38);
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * r * 0.35, r * 0.74);
    ctx.rotate(swing * s + flail * 0.5 * Math.sin(now / 45 + s));
    ctx.beginPath();
    ctx.roundRect(-r * 0.18, 0, r * 0.36, r * 0.3, r * 0.12);
    ctx.fillStyle = shade(color, 0.85);
    ctx.fill();
    ctx.lineWidth = fine;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }

  // arm nubs at the sides, up in the air when it is falling
  const lift = flail * r * 0.5 * Math.sin(now / 40);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * r * 0.72, -r * 0.08 - lift * s, r * 0.18, 0, PI2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = fine;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // the belly
  pearPath(ctx, r);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = main;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // mawashi: a band across the hips with a front knot, hanging toward where it heads
  ctx.save();
  pearPath(ctx, r);
  ctx.clip();
  ctx.fillStyle = shade(color, 0.7);
  ctx.fillRect(-r * 1.2, r * 0.16, r * 2.4, r * 0.28);
  ctx.fillRect(ux * r * 0.08 - r * 0.13, r * 0.16, r * 0.26, r * 0.56);
  ctx.fillStyle = shade(color, 0.58);
  ctx.beginPath();
  ctx.arc(ux * r * 0.08, r * 0.2, r * 0.1, 0, PI2);
  ctx.fill();
  ctx.restore();

  // topknot, then the head sunk into the shoulders
  const hx = ux * r * 0.1;
  const hy = -r * 0.62 + uy * r * 0.1;
  const headTop = hy - r * 0.34;
  ctx.fillStyle = INK;
  ctx.fillRect(hx - r * 0.05, headTop - r * 0.18, r * 0.1, r * 0.23);
  ctx.beginPath();
  ctx.ellipse(hx, headTop - r * 0.2, r * 0.16, r * 0.1, 0, 0, PI2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hx, hy, r * 0.34, 0, PI2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = main;
  ctx.strokeStyle = INK;
  ctx.stroke();

  drawFace(ctx, r, hx, hy, ux, uy, px, py, pose?.face ?? 'calm', now);

  drawFlags(ctx, r, flags, now);

  // a hit flash, ringed outside the silhouette
  if (pulse > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 6 + pulse * 6, 0, PI2);
    ctx.lineWidth = 3 + pulse * 3;
    ctx.strokeStyle = `rgba(255,255,255,${pulse * 0.9})`;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The face on the head, laid across the heading. `calm` is the game's own; the rest belong to the
 * out-of-bounds animations, which need a body that can be shocked, dizzy or long gone.
 */
function drawFace(ctx: CanvasRenderingContext2D, r: number, hx: number, hy: number, ux: number, uy: number, px: number, py: number, kind: OutFace, now: number): void {
  const fx = hx + ux * r * 0.08;
  const fy = hy + uy * r * 0.08;
  const ex = r * 0.16;
  const ey = r * 0.07;
  const PI2 = Math.PI * 2;
  ctx.lineCap = 'round';
  const dot = (x: number, y: number, rr: number): void => {
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, PI2);
    ctx.fillStyle = INK;
    ctx.fill();
  };
  const brow = (x: number, y: number, tilt: number): void => {
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.1;
    ctx.moveTo(x - r * 0.12, y - tilt);
    ctx.lineTo(x + r * 0.12, y + tilt);
    ctx.stroke();
  };
  const spiral = (x: number, y: number, rr: number): void => {
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.07;
    for (let a = 0; a < PI2 * 2.1; a += 0.25) {
      const q = (a / (PI2 * 2.1)) * rr;
      const xx = x + Math.cos(a + now / 200) * q;
      const yy = y + Math.sin(a + now / 200) * q;
      if (a === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
  };
  const shut = (x: number, y: number): void => {
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.09;
    ctx.arc(x, y + r * 0.05, r * 0.13, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  };

  if (kind === 'wow' || kind === 'shock') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(fx + px * s * ex, fy + py * s * ex, ey * 1.5, 0, PI2);
      ctx.fillStyle = '#fff6e8';
      ctx.fill();
      ctx.lineWidth = r * 0.06;
      ctx.strokeStyle = INK;
      ctx.stroke();
      dot(fx + px * s * ex + ux * ey * 0.4, fy + py * s * ex + uy * ey * 0.4, ey * 0.62);
    }
    ctx.beginPath();
    ctx.ellipse(fx + ux * r * 0.16, hy + r * 0.2, r * 0.11, r * 0.14, 0, 0, PI2);
    ctx.fillStyle = INK;
    ctx.fill();
    return;
  }
  if (kind === 'dizzy' || kind === 'ko') {
    for (const s of [-1, 1]) spiral(fx + px * s * ex, fy + py * s * ex, r * 0.13);
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.08;
    ctx.moveTo(fx - r * 0.12, hy + r * 0.2);
    ctx.quadraticCurveTo(fx - r * 0.04, hy + r * 0.14, fx, hy + r * 0.2);
    ctx.quadraticCurveTo(fx + r * 0.06, hy + r * 0.26, fx + r * 0.14, hy + r * 0.2);
    ctx.stroke();
    if (kind === 'ko') {
      ctx.beginPath();
      ctx.ellipse(fx + r * 0.02, hy + r * 0.3, r * 0.09, r * 0.13, 0.2, 0, PI2);
      ctx.fillStyle = '#ff5d73';
      ctx.fill();
      ctx.lineWidth = r * 0.05;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    return;
  }
  if (kind === 'bye') {
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.09;
    ctx.arc(fx + px * ex, fy + py * ex + r * 0.05, r * 0.13, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    shut(fx - px * ex, fy - py * ex);
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.09;
    ctx.arc(fx + ux * r * 0.06, hy + r * 0.14, r * 0.14, 0.25, Math.PI - 0.25);
    ctx.stroke();
    return;
  }
  if (kind === 'serene') {
    for (const s of [-1, 1]) shut(fx + px * s * ex, fy + py * s * ex);
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.08;
    ctx.moveTo(fx - r * 0.09, hy + r * 0.22);
    ctx.lineTo(fx + r * 0.09, hy + r * 0.22);
    ctx.stroke();
    return;
  }
  if (kind === 'stern') {
    for (const s of [-1, 1]) dot(fx + px * s * ex, fy + py * s * ex, ey);
    brow(fx + px * ex + ux * r * 0.02, fy + py * ex - r * 0.16, -r * 0.07);
    brow(fx - px * ex - ux * r * 0.02, fy - py * ex - r * 0.16, r * 0.07);
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.09;
    ctx.moveTo(fx - r * 0.1, hy + r * 0.22);
    ctx.lineTo(fx + r * 0.1, hy + r * 0.18);
    ctx.stroke();
    return;
  }
  // calm: the game's own face
  for (const s of [-1, 1]) {
    dot(fx + px * s * ex, fy + py * s * ex, ey);
    const bx = fx + px * s * ex;
    const by = fy + py * s * ex;
    ctx.beginPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.1;
    ctx.moveTo(bx - r * 0.12, by - r * 0.12);
    ctx.quadraticCurveTo(bx, by - r * 0.2, bx + r * 0.12, by - r * 0.12);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(fx, hy + r * 0.2, r * 0.08, r * 0.05, 0, 0, PI2);
  ctx.fillStyle = INK;
  ctx.fill();
}

/**
 * The thin bright rim on the one body that is always drawn on top — the one you are. So a pile-up
 * at the closing rim never buries you: you are the last body drawn, and this says which one that is.
 */
export function drawSelfRim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, now: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r + 4, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = `rgba(255,246,232,${0.55 + 0.25 * Math.sin(now / 350)})`;
  ctx.stroke();
}

/** Rings round a body for whatever it is carrying. */
function drawFlags(ctx: CanvasRenderingContext2D, r: number, flags: number, now: number): void {
  ctx.lineCap = 'round';
  if (flags & FLAG_HEAVY) {
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(31,36,64,.7)';
    ctx.beginPath();
    ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (flags & FLAG_GREASE) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,210,63,.9)';
    ctx.setLineDash([9, 11]);
    ctx.lineDashOffset = -now / 14;
    ctx.beginPath();
    ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (flags & FLAG_OVER) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffd23f';
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = -now / 7;
    ctx.beginPath();
    ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (flags & FLAG_FEATHER) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.setLineDash([4, 10]);
    ctx.lineDashOffset = now / 20;
    ctx.beginPath();
    ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * A pinball bumper standing on the clay: a dark base ring, a domed top and a bright cap.
 * `age` is how long it has stood (it pops into being); `hitAge` is how long since it last fired
 * (-1 for never): the dome flashes and a bright ring races outward from it.
 */
export function drawBumper(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, now: number, age: number, hitAge: number): void {
  const PI2 = Math.PI * 2;
  const grow = age < 220 ? 0.4 + 0.6 * (age / 220) : 1 + 0.02 * Math.sin(now / 320 + x * 0.03);
  const flash = hitAge >= 0 && hitAge < 320 ? 1 - hitAge / 320 : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(grow, grow);
  // its shadow on the clay
  ctx.beginPath();
  ctx.ellipse(4, r * 0.32, r * 0.96, r * 0.32, 0, 0, PI2);
  ctx.fillStyle = 'rgba(31,36,64,.25)';
  ctx.fill();
  // the base ring
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, PI2);
  ctx.fillStyle = shade(HOT, 0.62);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // the dome
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.12, 0, 0, r * 0.8);
  g.addColorStop(0, shade(HOT, 1.45));
  g.addColorStop(1, HOT);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, PI2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // the cap
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, PI2);
  ctx.fillStyle = SUN;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // the pop: the dome flashes, and a bright ring races outward from it
  if (flash > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, PI2);
    ctx.fillStyle = `rgba(255,246,232,${flash * 0.5})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r + 5 + (1 - flash) * 30, 0, PI2);
    ctx.lineWidth = 7 * flash + 1;
    ctx.strokeStyle = `rgba(255,246,232,${0.95 * flash})`;
    ctx.stroke();
  }
  ctx.restore();
}

/** A power-up lying on the clay: a badge with its mark, bobbing gently. */
export function drawPower(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, now: number, age: number): void {
  const bob = Math.sin(now / 300 + x * 0.05) * 3;
  const grow = age < 220 ? 0.4 + 0.6 * (age / 220) : 1 + 0.05 * Math.sin(now / 240 + x * 0.1);
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(grow, grow);
  // shadow
  ctx.beginPath();
  ctx.ellipse(2, 16 - bob, 14, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(31,36,64,.22)';
  ctx.fill();
  // badge
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6e8';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineJoin = 'round';
  switch (kind) {
    case 0: // heavy: a dumbbell
      ctx.fillStyle = '#3a3f66';
      ctx.fillRect(-9, -2.5, 18, 5);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(s * 9, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 1: // grease: a drop
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.quadraticCurveTo(8, 0, 6, 5);
      ctx.arc(0, 4, 6.2, -0.4, Math.PI + 0.4);
      ctx.quadraticCurveTo(-8, 0, 0, -10);
      ctx.fillStyle = '#ffb26b';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      break;
    case 2: // overcharge: a bolt
      ctx.beginPath();
      ctx.moveTo(3, -10);
      ctx.lineTo(-6, 2);
      ctx.lineTo(-1, 2);
      ctx.lineTo(-3, 10);
      ctx.lineTo(6, -2);
      ctx.lineTo(1, -2);
      ctx.closePath();
      ctx.fillStyle = '#ffd23f';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      break;
    default: // feather
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.quadraticCurveTo(8, -2, 0, 10);
      ctx.quadraticCurveTo(-8, -2, 0, -10);
      ctx.fillStyle = '#b8f2a6';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 8);
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
  }
  ctx.restore();
}
