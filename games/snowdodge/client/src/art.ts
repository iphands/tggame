/**
 * How Snow Dodge looks: its colours, the court's numbers, and the kids, drawn in code. A kid is
 * parts (coat, head, hat, mittens, the snowball in hand), each baked once by the renderer and put
 * where `kidLayout` says for the way it faces and what it is doing. `drawKid` lays the same parts
 * with 2D, for the join page.
 */
import { BODY_R } from '../../shared/src/constants';

export const INK = '#1b2440';
export const SNOW = '#f7fbff';
export const SNOW_SHADE = '#dce9f8';
export const NIGHT = '#20406f';
export const SUN = '#ffd23f';
export const PAPER = '#fff6e8';
export const SKIN = '#ffd9b8';
export const FENCE = '#9a6337';

/** A colour made darker (k < 1) or lighter (k > 1). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(k > 1 ? v + (255 - v) * (k - 1) : v * k)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

// ---- the court

export const COURT_LOOK = {
  /** The ink line round each half and the jails, in world units. */
  edge: 5,
  /** The fence down the middle: its rail, and a post every so often. */
  fence: { w: 9, post: 9, every: 95, color: FENCE },
  /** A back line, dashed in its team's colour. */
  back: { w: 7, dash: 26, gap: 16 },
  /** A jail strip: its team's pale colour, with bars across it. */
  jailBars: { every: 34, w: 4, alpha: 0.35 },
  /** How strongly that colour lies over the snow. */
  jailTint: 0.82,
  /** Ground the squeeze has taken: deep snow, greyed. */
  lost: { color: '#b9c9dd', alpha: 1 },
};

// ---- a snowball

/** A snowball's radius in world units, and how much bigger it looks at the top of a high lob. */
export const BALL_R = 11;
export const BALL_GROW = 0.0022;

/** The landing marker: a dashed ring the thrower's colour, firming up as the ball comes down. */
export function markLook(k: number): { r: number; w: number; alpha: number; dash: number; gap: number } {
  return { r: 34 + (1 - k) * 18, w: 4, alpha: 0.35 + 0.6 * k, dash: 12, gap: 9 };
}

/** A splash, `t` (0 to 1) through it: chunks flung out from where it came down. */
export const SPLAT_MS = 520;
export function splatLook(t: number): { r: number; fly: number; alpha: number } {
  return { r: 9 * (1 - t) + 3, fly: 14 + 46 * Math.sqrt(t), alpha: 1 - t * t };
}

export function snowball(g: CanvasRenderingContext2D, r: number): void {
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  const grad = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, SNOW_SHADE);
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
}

// ---- a kid

/** What a kid is doing, for where its mittens go. */
export type Pose = 'run' | 'hold' | 'wind' | 'catch' | 'dive';

export const PART_BOX = {
  coat: { x0: -1.15, y0: -1.15, x1: 1.15, y1: 1.15 },
  head: { x0: -0.7, y0: -0.7, x1: 0.7, y1: 0.7 },
  hat: { x0: -0.62, y0: -0.62, x1: 0.62, y1: 0.62 },
  mitt: { x0: -0.4, y0: -0.4, x1: 0.4, y1: 0.4 },
};

/**
 * Where a kid's parts go, about its middle, for the way it faces (`fx`, `fy`, on the screen) and
 * its pose. `charge` (0 to 1) is how far a throw is wound up. Positions are in world units.
 */
export function kidLayout(r: number, fx: number, fy: number, pose: Pose, charge: number) {
  const d = Math.hypot(fx, fy) || 1;
  const ux = fx / d;
  const uy = fy / d;
  // the right hand side, as it faces
  const px = -uy;
  const py = ux;
  const head = { x: ux * r * 0.22, y: uy * r * 0.22 - r * 0.08 };
  let left = { x: ux * r * 0.25 - px * r * 0.95, y: uy * r * 0.25 - py * r * 0.95 };
  let right = { x: ux * r * 0.25 + px * r * 0.95, y: uy * r * 0.25 + py * r * 0.95 };
  if (pose === 'catch') {
    left = { x: ux * r * 1.05 - px * r * 0.42, y: uy * r * 1.05 - py * r * 0.42 };
    right = { x: ux * r * 1.05 + px * r * 0.42, y: uy * r * 1.05 + py * r * 0.42 };
  } else if (pose === 'wind') {
    // the throwing arm pulled back, further the more it is wound
    const back = 0.3 + 0.6 * charge;
    right = { x: -ux * r * back + px * r * 0.9, y: -uy * r * back + py * r * 0.9 };
  } else if (pose === 'dive') {
    left = { x: ux * r * 1.1 - px * r * 0.5, y: uy * r * 1.1 - py * r * 0.5 };
    right = { x: ux * r * 1.1 + px * r * 0.5, y: uy * r * 1.1 + py * r * 0.5 };
  }
  const ball = pose === 'hold' || pose === 'wind' ? { x: right.x + px * r * 0.18, y: right.y + py * r * 0.18 } : null;
  return { head, left, right, ball };
}

export function kidCoat(g: CanvasRenderingContext2D, r: number, color: string, dark: string): void {
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  // a darker lower half, and a scarf across the shoulders
  g.save();
  g.clip();
  g.fillStyle = dark;
  g.globalAlpha = 0.35;
  g.fillRect(-r, r * 0.25, 2 * r, r);
  g.globalAlpha = 1;
  g.fillStyle = shade(color, 1.45);
  g.fillRect(-r, -r * 0.2, 2 * r, r * 0.28);
  // quilted: two seams, and the light on one shoulder
  g.strokeStyle = dark;
  g.globalAlpha = 0.5;
  g.lineWidth = 1.6;
  for (const y of [0.36, 0.66]) {
    g.beginPath();
    g.moveTo(-r, y * r);
    g.quadraticCurveTo(0, (y + 0.16) * r, r, y * r);
    g.stroke();
  }
  g.globalAlpha = 1;
  const lit = g.createRadialGradient(-r * 0.45, -r * 0.5, 0, -r * 0.45, -r * 0.5, r * 1.1);
  lit.addColorStop(0, 'rgba(255,255,255,.42)');
  lit.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lit;
  g.fillRect(-r, -r, 2 * r, 2 * r);
  g.restore();
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.lineWidth = 3;
  g.strokeStyle = INK;
  g.stroke();
}

export function kidHead(g: CanvasRenderingContext2D, r: number): void {
  g.beginPath();
  g.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  g.fillStyle = SKIN;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
}

/** A woolly hat seen from above, with its pom-pom. */
export function kidHat(g: CanvasRenderingContext2D, r: number, color: string): void {
  g.beginPath();
  g.arc(0, 0, r * 0.47, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  // the light on it, then the ribs
  g.save();
  g.clip();
  const shine = g.createRadialGradient(-r * 0.18, -r * 0.2, 0, 0, 0, r * 0.5);
  shine.addColorStop(0, 'rgba(255,255,255,.5)');
  shine.addColorStop(0.6, 'rgba(255,255,255,0)');
  shine.addColorStop(1, 'rgba(27,36,64,.25)');
  g.fillStyle = shine;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
  g.strokeStyle = shade(color, 0.75);
  g.lineWidth = 1.5;
  for (const a of [-0.5, 0, 0.5]) {
    g.beginPath();
    g.moveTo(Math.sin(a) * r * 0.4, -Math.cos(a) * r * 0.36);
    g.lineTo(Math.sin(a) * r * 0.4, Math.cos(a) * r * 0.36);
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, r * 0.17, 0, Math.PI * 2);
  g.fillStyle = PAPER;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.stroke();
}

export function kidMitt(g: CanvasRenderingContext2D, r: number, color: string): void {
  g.beginPath();
  g.arc(0, 0, r * 0.26, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.stroke();
}

/** The toe of a boot, showing past the coat as it walks. */
export function kidBoot(g: CanvasRenderingContext2D, r: number): void {
  g.beginPath();
  g.arc(0, 0, r * 0.27, 0, Math.PI * 2);
  g.fillStyle = '#4a3b52';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.stroke();
}

/** A kid with 2D, from the same parts (the join page). */
export function drawKid(g: CanvasRenderingContext2D, x: number, y: number, team: { color: string; dark: string }, hat: string, fx: number, fy: number, pose: Pose, charge = 0, r = BODY_R): void {
  const at = kidLayout(r, fx, fy, pose, charge);
  const part = (dx: number, dy: number, paint: () => void): void => {
    g.save();
    g.translate(x + dx, y + dy);
    paint();
    g.restore();
  };
  part(at.left.x, at.left.y, () => kidMitt(g, r, team.dark));
  part(at.right.x, at.right.y, () => kidMitt(g, r, team.dark));
  part(0, 0, () => kidCoat(g, r, team.color, team.dark));
  part(at.head.x, at.head.y, () => kidHead(g, r));
  part(at.head.x, at.head.y - r * 0.08, () => kidHat(g, r, hat));
  if (at.ball) part(at.ball.x, at.ball.y, () => snowball(g, BALL_R));
}

/** The ring under your own kid, so you find yourself at once. */
export function selfRing(r: number, now: number): { r: number; w: number; color: string; alpha: number; dash: number; gap: number; offset: number } {
  return { r: r + 9, w: 4, color: SUN, alpha: 0.95, dash: 14, gap: 9, offset: (now / 40) % 23 };
}
