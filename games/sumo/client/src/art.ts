/** All the art, drawn in code: the ring, the bodies and the power-ups. */
import { ARENA, FLAG_FEATHER, FLAG_GREASE, FLAG_HEAVY, FLAG_OVER, MIN_RING_R, RING_R } from '../../shared/src/constants';

export const INK = '#1f2440';
export const EARTH = '#8f4a2a';
export const CLAY_HI = '#eec48d';
export const CLAY_LO = '#d3a468';
export const STRAW = '#c98b4a';
export const HOT = '#e04a2f';
export const POWER_NAMES = ['Heavy', 'Grease', 'Overcharge', 'Feather'];

/** `hex` darkened (k < 1) or lightened (k > 1). */
function shade(hex: string, k: number): string {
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
 * The ground, the straw rim and the clay: everything outside the ring is packed earth, and once
 * the ring starts to close the rim glows hotter and a dashed warning circles it.
 */
export function drawArena(ctx: CanvasRenderingContext2D, now: number, ringR: number, x0: number, y0: number, x1: number, y1: number): void {
  const cx = ARENA / 2;
  const cy = ARENA / 2;
  const heat = ringHeat(ringR);

  ctx.fillStyle = EARTH;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

  // a shadow under the whole ring
  ctx.beginPath();
  ctx.arc(cx + 8, cy + 12, ringR + 24, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,10,4,.35)';
  ctx.fill();

  // the straw rim, glowing as the ring closes
  ctx.beginPath();
  ctx.arc(cx, cy, ringR + 20, 0, Math.PI * 2);
  ctx.fillStyle = mix(STRAW, HOT, heat);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // the clay
  const g = ctx.createRadialGradient(cx, cy - ringR * 0.25, ringR * 0.1, cx, cy, ringR);
  g.addColorStop(0, CLAY_HI);
  g.addColorStop(1, CLAY_LO);
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // the starting lines
  ctx.fillStyle = 'rgba(255,246,232,.8)';
  ctx.fillRect(cx - 55, cy - 17, 110, 7);
  ctx.fillRect(cx - 55, cy + 10, 110, 7);

  // the closing warning
  if (heat > 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, ringR + 30 + 5 * Math.sin(now / 190), 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = `rgba(224,74,47,${0.45 + 0.3 * Math.sin(now / 150)})`;
    ctx.setLineDash([16, 12]);
    ctx.lineDashOffset = -now / 40;
    ctx.stroke();
    ctx.setLineDash([]);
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

/**
 * One body: a squat pear-shaped rikishi — wide belly, mawashi, head sunk into the shoulders,
 * stubby legs — turned a little toward where it heads. `pulse` (0..1) is a hit flash;
 * `fdx,fdy` is the direction it faces.
 */
export function drawBody(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, flags: number, fdx: number, fdy: number, now: number, pulse: number): void {
  const d = Math.hypot(fdx, fdy);
  const ux = d > 0.01 ? fdx / d : 0;
  const uy = d > 0.01 ? fdy / d : -1;
  const px = -uy; // perpendicular to the heading, for laying the face across it
  const py = ux;
  const PI2 = Math.PI * 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const main = r * 0.17;
  const fine = r * 0.13;

  // ground shadow under the stubby feet
  ctx.beginPath();
  ctx.ellipse(0, r * 1.02, r * 0.8, r * 0.16, 0, 0, PI2);
  ctx.fillStyle = 'rgba(31,36,64,.22)';
  ctx.fill();

  // stubby legs
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(s * r * 0.35 - r * 0.18, r * 0.74, r * 0.36, r * 0.3, r * 0.12);
    ctx.fillStyle = shade(color, 0.85);
    ctx.fill();
    ctx.lineWidth = fine;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // arm nubs at the sides
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * r * 0.72, -r * 0.08, r * 0.18, 0, PI2);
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

  // face, looking where it heads
  const fx = hx + ux * r * 0.08;
  const fy = hy + uy * r * 0.08;
  ctx.fillStyle = INK;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(fx + px * s * r * 0.16, fy + py * s * r * 0.16, r * 0.07, 0, PI2);
    ctx.fill();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.1;
  for (const s of [-1, 1]) {
    const ex = fx + px * s * r * 0.16;
    const ey = fy + py * s * r * 0.16;
    ctx.beginPath();
    ctx.moveTo(ex - r * 0.12, ey - r * 0.12);
    ctx.quadraticCurveTo(ex, ey - r * 0.2, ex + r * 0.12, ey - r * 0.12);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(fx, hy + r * 0.2, r * 0.08, r * 0.05, 0, 0, PI2);
  ctx.fillStyle = INK;
  ctx.fill();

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
