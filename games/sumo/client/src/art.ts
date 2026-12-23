import { makeRng } from '@tggame/base/shared/rng';
/** All the art, drawn in code: the ring, the bodies and the power-ups. */
import { ARENA, FLAG_FEATHER, FLAG_GREASE, FLAG_HEAVY, FLAG_OVER, MIN_RING_R, RING_R } from '../../shared/src/constants';

export const INK = '#1f2440';
export const PAPER = '#fff6e8';
export const SUN = '#ffd23f';
export const EARTH = '#8f4a2a';
const CLAY_HI = '#eec48d';
const CLAY_LO = '#d3a468';
const STRAW = '#c98b4a';
const HOT = '#e04a2f';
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
const ringHeat = (ringR: number): number => Math.min(1, Math.max(0, (RING_R - ringR) / (RING_R - MIN_RING_R)));

/**
 * The ring this frame, as numbers: everything about it scales with `band` (a trim of fixed width
 * would swamp a ring that has closed right in), the rim glows hotter as it closes, and once it has
 * started to a dashed warning circles it.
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

/** The clay of a whole ring, `r` its radius: that light, the sweep of the broom, and grit. A ring that has closed in is cut from the middle of it. */
export function clayPicture(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.fillStyle = clayFill(ctx, r);
  ctx.fillRect(-r - 1, -r - 1, r * 2 + 2, r * 2 + 2);
  const rnd = makeRng(8);
  ctx.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const d = r * (0.06 + 0.94 * Math.sqrt(rnd()));
    const a = rnd() * 6.283;
    ctx.beginPath();
    ctx.arc(0, 0, d, a, a + 0.1 + rnd() * 0.45);
    ctx.lineWidth = r * (0.002 + rnd() * 0.004);
    ctx.strokeStyle = rnd() < 0.5 ? 'rgba(120,72,34,.2)' : 'rgba(255,240,206,.26)';
    ctx.stroke();
  }
  for (let i = 0; i < 700; i++) {
    const d = r * Math.sqrt(rnd());
    const a = rnd() * 6.283;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.0015 + rnd() * 0.003), 0, 6.283);
    ctx.fillStyle = rnd() < 0.55 ? 'rgba(110,62,30,.35)' : 'rgba(255,246,222,.5)';
    ctx.fill();
  }
}

/** A footprint's two half-widths and colour, how strong it starts; and the same for a puff of dust, which also rises and swells as it fades. */
export const PRINT_LOOK = { rx: 13, ry: 7, color: shade(CLAY_LO, 0.72), alpha: 0.5 };
export const PUFF_LOOK = { color: PAPER, alpha: 0.55, rise: 22, swell: 1.6 };

/** One footprint pressed into the clay, and one dust puff: where, and when it was stamped. */
export type Print = { x: number; y: number; at: number };
export type Puff = { x: number; y: number; at: number; r: number };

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
type BodyPose = {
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

/*
 * A body is a few parts, each drawn about its own origin, and a layout that says where each goes
 * for the way it faces. In play every part stands still and only moves, so the GPU bakes each
 * once (`gl/renderer.ts`) and puts it where `bodyLayout` says. `drawBody` lays the same parts
 * with 2D, for the falls and the join page.
 */

/** The boxes the parts are drawn in, in units of the body's radius: what a baked part needs room for. */
export const PART_BOX = {
  torso: { x0: -1.1, y0: -0.7, x1: 1.1, y1: 1.3 },
  knot: { x0: -0.17, y0: 0.06, x1: 0.17, y1: 0.76 },
  head: { x0: -0.46, y0: -0.68, x1: 0.46, y1: 0.46 },
  eye: { x0: -0.2, y0: -0.25, x1: 0.2, y1: 0.1 },
  mouth: { x0: -0.1, y0: -0.07, x1: 0.1, y1: 0.07 },
};

/** Where the parts of a body go, from its middle, for the way it faces (`fdx,fdy`). Translations only. */
export function bodyLayout(r: number, fdx: number, fdy: number) {
  const d = Math.hypot(fdx, fdy);
  const ux = d > 0.01 ? fdx / d : 0;
  const uy = d > 0.01 ? fdy / d : -1;
  // perpendicular to the heading, for laying the face across it
  const px = -uy;
  const py = ux;
  const hx = ux * r * 0.1;
  const hy = -r * 0.62 + uy * r * 0.1;
  const fx = hx + ux * r * 0.08;
  const fy = hy + uy * r * 0.08;
  const ex = r * 0.16;
  return {
    ux,
    uy,
    px,
    py,
    /** the mawashi's knot hangs toward where it heads */
    knotX: ux * r * 0.08,
    /** the head, sunk into the shoulders and turned a little toward where it heads */
    hx,
    hy,
    /** the middle of the face, and the two eyes across it */
    fx,
    fy,
    ex,
    eyes: [fx - px * ex, fy - py * ex, fx + px * ex, fy + py * ex] as const,
    mouthX: fx,
    mouthY: hy + r * 0.2,
  };
}

/** The light on something round, brightest at (x, y) and in shade `reach` from there: over whatever is clipped to. */
function roundLight(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, reach);
  g.addColorStop(0, 'rgba(255,255,255,.42)');
  g.addColorStop(0.42, 'rgba(255,255,255,0)');
  g.addColorStop(0.62, 'rgba(31,20,56,0)');
  g.addColorStop(1, 'rgba(31,20,56,.34)');
  ctx.fillStyle = g;
  ctx.fillRect(x - reach * 2, y - reach * 2, reach * 4, reach * 4);
}

/**
 * Everything of a body below the head that does not move with the way it faces: its shadow on
 * the clay, the stubby legs (turned by `legL`, `legR`), the arm nubs (raised by `lift`), the belly
 * and the mawashi's band.
 */
export function bodyTorso(ctx: CanvasRenderingContext2D, r: number, color: string, legL: number, legR: number, lift: number, shadow: boolean): void {
  const PI2 = Math.PI * 2;
  const main = r * 0.17;
  const fine = r * 0.13;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // ground shadow under the stubby feet
  if (shadow) {
    ctx.beginPath();
    ctx.ellipse(0, r * 1.02, r * 0.8, r * 0.16, 0, 0, PI2);
    ctx.fillStyle = 'rgba(31,36,64,.22)';
    ctx.fill();
  }
  // stubby legs
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * r * 0.35, r * 0.74);
    ctx.rotate(s < 0 ? legL : legR);
    ctx.beginPath();
    ctx.roundRect(-r * 0.18, 0, r * 0.36, r * 0.3, r * 0.12);
    ctx.fillStyle = shade(color, 0.85);
    ctx.fill();
    ctx.lineWidth = fine;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }
  // arm nubs at the sides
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
  // the mawashi's band across the hips
  ctx.save();
  pearPath(ctx, r);
  ctx.clip();
  ctx.fillStyle = shade(color, 0.7);
  ctx.fillRect(-r * 1.2, r * 0.16, r * 2.4, r * 0.28);
  // folds in the band, then light on the belly and shade under it
  ctx.strokeStyle = shade(color, 0.55);
  ctx.lineWidth = r * 0.025;
  for (const y of [0.25, 0.35]) {
    ctx.beginPath();
    ctx.moveTo(-r, r * y);
    ctx.quadraticCurveTo(0, r * (y + 0.05), r, r * y);
    ctx.stroke();
  }
  roundLight(ctx, -r * 0.34, -r * 0.12, r * 1.15);
  ctx.restore();
}

/** The mawashi's front knot and the strip hanging from it, about the middle of the band (its whole length stays inside the belly). */
export function bodyKnot(ctx: CanvasRenderingContext2D, r: number, color: string): void {
  ctx.fillStyle = shade(color, 0.7);
  ctx.fillRect(-r * 0.13, r * 0.16, r * 0.26, r * 0.56);
  ctx.fillStyle = shade(color, 0.58);
  ctx.beginPath();
  ctx.arc(0, r * 0.2, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

/** The head about its middle, with the topknot on it. */
export function bodyHead(ctx: CanvasRenderingContext2D, r: number, color: string): void {
  const top = -r * 0.34;
  ctx.fillStyle = INK;
  ctx.fillRect(-r * 0.05, top - r * 0.18, r * 0.1, r * 0.23);
  ctx.beginPath();
  ctx.ellipse(0, top - r * 0.2, r * 0.16, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.clip();
  roundLight(ctx, -r * 0.12, -r * 0.14, r * 0.5);
  ctx.restore();
  ctx.lineWidth = r * 0.17;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // a gleam on the topknot
  ctx.beginPath();
  ctx.ellipse(-r * 0.05, top - r * 0.23, r * 0.05, r * 0.025, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.fill();
}

/** A calm eye about its middle, with its brow over it. */
export function bodyEye(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.07, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.1;
  ctx.moveTo(-r * 0.12, -r * 0.12);
  ctx.quadraticCurveTo(0, -r * 0.2, r * 0.12, -r * 0.12);
  ctx.stroke();
}

/** A calm mouth about its middle. */
export function bodyMouth(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.08, r * 0.05, 0, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
}

/** A ring round a body: `dash` 0 is a whole one. Colours are `#rrggbb`, and `alpha` is apart from them. */
export type BodyRing = { r: number; w: number; color: string; alpha: number; dash: number; gap: number; offset: number };

/** The rings round a body for whatever it is carrying, then its hit flash (`pulse` 0..1), innermost first as they are drawn. */
export function bodyRings(r: number, flags: number, now: number, pulse: number): BodyRing[] {
  const out: BodyRing[] = [];
  if (flags & FLAG_HEAVY) out.push({ r: r + 6, w: 6, color: INK, alpha: 0.7, dash: 0, gap: 0, offset: 0 });
  if (flags & FLAG_GREASE) out.push({ r: r + 7, w: 4, color: SUN, alpha: 0.9, dash: 9, gap: 11, offset: -now / 14 });
  if (flags & FLAG_OVER) out.push({ r: r + 9, w: 4, color: SUN, alpha: 1, dash: 6, gap: 8, offset: -now / 7 });
  if (flags & FLAG_FEATHER) out.push({ r: r + 7, w: 4, color: '#ffffff', alpha: 0.85, dash: 4, gap: 10, offset: now / 20 });
  if (pulse > 0) out.push({ r: r + 6 + pulse * 6, w: 3 + pulse * 3, color: '#ffffff', alpha: pulse * 0.9, dash: 0, gap: 0, offset: 0 });
  return out;
}

/**
 * The thin bright rim on the one body that is always drawn on top — the one you are. So a pile-up
 * at the closing rim never buries you: you are the last body drawn, and this says which one that is.
 */
export function selfRing(r: number, now: number): BodyRing {
  return { r: r + 4, w: 3, color: PAPER, alpha: 0.55 + 0.25 * Math.sin(now / 350), dash: 0, gap: 0, offset: 0 };
}

/** Stroke one ring with 2D, round-capped as a canvas does it. */
function strokeRing(ctx: CanvasRenderingContext2D, x: number, y: number, g: BodyRing): void {
  ctx.save();
  ctx.globalAlpha *= g.alpha;
  ctx.lineCap = 'round';
  ctx.lineWidth = g.w;
  ctx.strokeStyle = g.color;
  ctx.setLineDash(g.dash ? [g.dash, g.gap] : []);
  ctx.lineDashOffset = g.offset;
  ctx.beginPath();
  ctx.arc(x, y, g.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * One body: a squat pear-shaped rikishi — wide belly, mawashi, head sunk into the shoulders,
 * stubby legs — turned a little toward where it heads. `pulse` (0..1) is a hit flash;
 * `fdx,fdy` is the direction it faces; `pose` is what an out-of-bounds animation adds.
 */
export function drawBody(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, flags: number, fdx: number, fdy: number, now: number, pulse: number, pose?: BodyPose): void {
  const at = bodyLayout(r, fdx, fdy);
  const run = pose?.run ?? 0;
  const flail = pose?.flail ?? 0;
  ctx.save();
  if (pose?.alpha !== undefined) ctx.globalAlpha *= pose.alpha;
  ctx.translate(x, y);
  if (pose?.rot) ctx.rotate(pose.rot);
  ctx.scale(pose?.sx ?? 1, pose?.sy ?? 1);

  // a waddle while it walks, a flail while it tumbles, arms up in the air when it is falling
  const swing = run * 0.5 * Math.sin(now / 50) + flail * 0.9 * Math.sin(now / 38);
  const legL = -swing + flail * 0.5 * Math.sin(now / 45 - 1);
  const legR = swing + flail * 0.5 * Math.sin(now / 45 + 1);
  bodyTorso(ctx, r, color, legL, legR, flail * r * 0.5 * Math.sin(now / 40), pose?.shadow !== false);

  ctx.save();
  ctx.translate(at.knotX, 0);
  bodyKnot(ctx, r, color);
  ctx.restore();

  ctx.save();
  ctx.translate(at.hx, at.hy);
  bodyHead(ctx, r, color);
  ctx.restore();

  drawFace(ctx, r, at, pose?.face ?? 'calm', now);

  for (const g of bodyRings(r, flags, now, pulse)) strokeRing(ctx, 0, 0, g);
  ctx.restore();
}

/**
 * The face on the head, laid across the heading. `calm` is the game's own; the rest belong to the
 * out-of-bounds animations, which need a body that can be shocked, dizzy or long gone.
 */
function drawFace(ctx: CanvasRenderingContext2D, r: number, at: ReturnType<typeof bodyLayout>, kind: OutFace, now: number): void {
  const { hy, ux, uy, px, py, fx, fy, ex } = at;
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
  const e = at.eyes;
  for (let i = 0; i < 4; i += 2) {
    ctx.save();
    ctx.translate(e[i], e[i + 1]);
    bodyEye(ctx, r);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(at.mouthX, at.mouthY);
  bodyMouth(ctx, r);
  ctx.restore();
}

/** The thin bright rim on the body you are (`selfRing`), with 2D. */
export function drawSelfRim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, now: number): void {
  strokeRing(ctx, x, y, selfRing(r, now));
}

/**
 * A bumper this frame, as numbers, about its middle: how big it has grown (it pops into being
 * over `age`, then breathes), its shadow on the clay, and when it has just fired (`hitAge`, -1
 * for never) the dome's flash and a bright ring racing outward. All of it already grown.
 */
export function bumperLook(x: number, r: number, now: number, age: number, hitAge: number) {
  const grow = age < 220 ? 0.4 + 0.6 * (age / 220) : 1 + 0.02 * Math.sin(now / 320 + x * 0.03);
  const flash = hitAge >= 0 && hitAge < 320 ? 1 - hitAge / 320 : 0;
  return {
    grow,
    shadow: { dx: 4 * grow, dy: r * 0.32 * grow, rx: r * 0.96 * grow, ry: r * 0.32 * grow, color: INK, alpha: 0.25 },
    flash: flash > 0 ? { r: r * grow, color: PAPER, alpha: flash * 0.5, ring: { r: (r + 5 + (1 - flash) * 30) * grow, w: (7 * flash + 1) * grow, alpha: 0.95 * flash } } : null,
  };
}

/** A bumper at its full size, about its middle, without its shadow or its flash: a dark base ring, a domed top and a bright cap. */
export function bumperBody(ctx: CanvasRenderingContext2D, r: number): void {
  const PI2 = Math.PI * 2;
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
}

/**
 * A pinball bumper standing on the clay (`bumperLook`, `bumperBody`), with 2D. `age` is how long it
 * has stood; `hitAge` how long since it last fired (-1 for never).
 */
export function drawBumper(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, now: number, age: number, hitAge: number): void {
  const PI2 = Math.PI * 2;
  const look = bumperLook(x, r, now, age, hitAge);
  const s = look.shadow;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + s.dx, y + s.dy, s.rx, s.ry, 0, 0, PI2);
  ctx.globalAlpha *= s.alpha;
  ctx.fillStyle = s.color;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(look.grow, look.grow);
  bumperBody(ctx, r);
  ctx.restore();
  // the pop: the dome flashes, and a bright ring races outward from it
  const f = look.flash;
  if (f) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, f.r, 0, PI2);
    ctx.globalAlpha *= f.alpha;
    ctx.fillStyle = f.color;
    ctx.fill();
    ctx.restore();
    strokeRing(ctx, x, y, { r: f.ring.r, w: f.ring.w, color: f.color, alpha: f.ring.alpha, dash: 0, gap: 0, offset: 0 });
  }
}

/** The half-size of the box a power-up's badge is drawn in. */
export const BADGE_HALF = 20;

/**
 * A power-up this frame, as numbers: it bobs gently and pops into being over `age`; its
 * shadow stays on the clay. The badge's middle is `(x, y + bob)`, `grow` times its size.
 */
export function powerLook(x: number, now: number, age: number) {
  const bob = Math.sin(now / 300 + x * 0.05) * 3;
  const grow = age < 220 ? 0.4 + 0.6 * (age / 220) : 1 + 0.05 * Math.sin(now / 240 + x * 0.1);
  return { bob, grow, shadow: { dx: 2 * grow, dy: bob + (16 - bob) * grow, rx: 14 * grow, ry: 5 * grow, color: INK, alpha: 0.22 } };
}

/** A power-up lying on the clay (`powerLook`, `powerBadge`), with 2D. */
export function drawPower(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, now: number, age: number): void {
  const look = powerLook(x, now, age);
  const s = look.shadow;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + s.dx, y + s.dy, s.rx, s.ry, 0, 0, Math.PI * 2);
  ctx.globalAlpha *= s.alpha;
  ctx.fillStyle = s.color;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(x, y + look.bob);
  ctx.scale(look.grow, look.grow);
  powerBadge(ctx, kind);
  ctx.restore();
}

/** A power-up's badge with its mark, about its middle, at its full size. */
export function powerBadge(ctx: CanvasRenderingContext2D, kind: number): void {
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
}
