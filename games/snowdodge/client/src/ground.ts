/**
 * What the court lies on, as one picture painted once a round: packed snow with its scuffs and
 * drifts, the snow round it by night, and the pines looking on. Only what never moves is here;
 * the lines, the jails and the fence move with the squeeze or stand over it, and are the
 * renderer's. It is painted as it lies on the screen (`rot`), so that a pine is never on its side
 * and every light comes from the upper left.
 */
import { makeRng } from '@tggame/base/shared/rng';
import { COURT_W, HALF_L, JAIL_D } from '../../shared/src/constants';
import { COURT_LOOK, INK, NIGHT, SNOW, SNOW_SHADE } from './art';
import { turn, type Rot } from './scene';

type Ctx = CanvasRenderingContext2D;

/** How far past the court the picture goes, in world units: it ends in plain night. */
export const GROUND_PAST = 330;

/** Half the picture's sides, in view units, for a court turned `rot`. */
export function groundHalf(rot: Rot): { x: number; y: number } {
  const l = HALF_L + JAIL_D + GROUND_PAST;
  const w = COURT_W / 2 + GROUND_PAST;
  return rot % 2 ? { x: w, y: l } : { x: l, y: w };
}

function oval(g: Ctx, x: number, y: number, rx: number, ry: number, color: string, alpha = 1): void {
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
}

/** A pine with snow on its boughs, its foot at (x, y), `s` tall. */
function pine(g: Ctx, x: number, y: number, s: number): void {
  oval(g, x + s * 0.12, y + s * 0.02, s * 0.36, s * 0.1, '#0e2344', 0.45);
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2, s * 0.035);
  g.strokeStyle = INK;
  g.fillStyle = '#5b3d2a';
  g.beginPath();
  g.rect(x - s * 0.05, y - s * 0.12, s * 0.1, s * 0.13);
  g.fill();
  g.stroke();
  for (let i = 0; i < 3; i++) {
    const w = s * (0.34 - i * 0.075);
    const y0 = y - s * (0.1 + i * 0.25);
    const top = y0 - s * 0.38;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x + w, y0);
    g.quadraticCurveTo(x, y0 + s * 0.07, x - w, y0);
    g.closePath();
    g.fillStyle = ['#1f5a53', '#27695e', '#2f7a6a'][i];
    g.fill();
    g.stroke();
    // the snow lies on the side the light is
    g.beginPath();
    g.moveTo(x, top + s * 0.02);
    g.lineTo(x + w * 0.42, top + (y0 - top) * 0.44);
    g.quadraticCurveTo(x + w * 0.1, top + (y0 - top) * 0.36, x - w * 0.12, top + (y0 - top) * 0.56);
    g.quadraticCurveTo(x - w * 0.4, top + (y0 - top) * 0.52, x - w * 0.62, top + (y0 - top) * 0.68);
    g.closePath();
    g.fillStyle = '#eef6ff';
    g.fill();
  }
}

/** The whole of it, `k` pixels to the unit, its middle the court's. */
export function groundPicture(rot: Rot, k: number): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  const half = groundHalf(rot);
  pic.width = Math.ceil(half.x * 2 * k);
  pic.height = Math.ceil(half.y * 2 * k);
  const g = pic.getContext('2d')!;
  g.fillStyle = NIGHT;
  g.fillRect(0, 0, pic.width, pic.height);
  g.setTransform(k, 0, 0, k, half.x * k, half.y * k);
  const rnd = makeRng(11);
  const cx = rot % 2 ? COURT_W / 2 : HALF_L + JAIL_D;
  const cy = rot % 2 ? HALF_L + JAIL_D : COURT_W / 2;

  // the snow round the court, lit from it and lost in the night
  g.save();
  g.scale(half.x, half.y);
  const lit = g.createRadialGradient(0, 0, 0.45, 0, 0, 1);
  lit.addColorStop(0, 'rgba(120,164,222,0.62)');
  lit.addColorStop(0.55, 'rgba(78,122,186,0.36)');
  lit.addColorStop(1, 'rgba(32,64,111,0)');
  g.fillStyle = lit;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
  for (let i = 0; i < 70; i++) {
    const x = (rnd() * 2 - 1) * (half.x - 60);
    const y = (rnd() * 2 - 1) * (half.y - 30);
    const s = 26 + rnd() * 60;
    oval(g, x, y + 5, s, s * 0.26, '#17335e', 0.22);
    oval(g, x, y, s, s * 0.24, '#8fb4e2', 0.16);
  }

  // a bank of shovelled snow all round the court, and its shadow
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(12,26,54,.45)';
  g.lineWidth = 30;
  g.strokeRect(-cx + 3, -cy + 8, cx * 2, cy * 2);
  const bank: [number, number][] = [];
  for (let x = -cx; x <= cx; x += 34) bank.push([x, -cy], [x, cy]);
  for (let y = -cy; y <= cy; y += 34) bank.push([-cx, y], [cx, y]);
  for (const [layer, grow, up] of [[INK, 3.5, 0], ['#bcd3ee', 0, 0], ['#eaf3fd', -5, -4]] as const) {
    const lump = makeRng(5);
    g.fillStyle = layer;
    g.beginPath();
    for (const [x, y] of bank) {
      const r = 15 + lump() * 9 + grow;
      const dx = (lump() - 0.5) * 8;
      const dy = (lump() - 0.5) * 8 + up;
      g.moveTo(x + dx + r, y + dy);
      g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
    }
    g.fill();
  }

  // the court itself: packed snow
  g.save();
  g.beginPath();
  g.rect(-cx - COURT_LOOK.edge, -cy - COURT_LOOK.edge, (cx + COURT_LOOK.edge) * 2, (cy + COURT_LOOK.edge) * 2);
  g.fillStyle = INK;
  g.fill();
  g.beginPath();
  g.rect(-cx, -cy, cx * 2, cy * 2);
  g.clip();
  g.fillStyle = SNOW;
  g.fillRect(-cx, -cy, cx * 2, cy * 2);
  // broad soft swells
  for (let i = 0; i < 26; i++) {
    const x = (rnd() * 2 - 1) * cx;
    const y = (rnd() * 2 - 1) * cy;
    const r = 90 + rnd() * 130;
    const swell = g.createRadialGradient(x, y, 0, x, y, r);
    swell.addColorStop(0, i % 3 ? 'rgba(196,217,242,.34)' : 'rgba(255,255,255,.9)');
    swell.addColorStop(1, i % 3 ? 'rgba(196,217,242,0)' : 'rgba(255,255,255,0)');
    g.fillStyle = swell;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // little drifts, each with a lit lip
  for (let i = 0; i < 46; i++) {
    const x = (rnd() * 2 - 1) * cx;
    const y = (rnd() * 2 - 1) * cy;
    const s = 10 + rnd() * 24;
    oval(g, x, y, s * 1.6, s * 0.62, SNOW_SHADE, 0.95);
    oval(g, x - s * 0.18, y - s * 0.14, s * 1.36, s * 0.46, '#fff', 0.9);
  }
  // where boots have scuffed it, in pairs
  for (let i = 0; i < 46; i++) {
    let x = (rnd() * 2 - 1) * cx;
    let y = (rnd() * 2 - 1) * cy;
    let a = rnd() * 6.28;
    const n = 3 + Math.floor(rnd() * 6);
    for (let j = 0; j < n; j++) {
      a += (rnd() - 0.5) * 0.5;
      x += Math.cos(a) * 15;
      y += Math.sin(a) * 15;
      const side = j % 2 ? 5.5 : -5.5;
      g.save();
      g.translate(x - Math.sin(a) * side, y + Math.cos(a) * side);
      g.rotate(a);
      oval(g, 0, 0, 6, 3.4, '#b9cfe9', 0.5);
      oval(g, 0.8, 1, 5, 2.4, '#fff', 0.55);
      g.restore();
    }
  }
  // it glitters
  for (let i = 0; i < 420; i++) oval(g, (rnd() * 2 - 1) * cx, (rnd() * 2 - 1) * cy, 1.3, 1.3, i % 2 ? '#a9c6ea' : '#ffffff', 0.8);
  // darker along the bank's foot
  g.strokeStyle = 'rgba(96,132,180,.22)';
  g.lineWidth = 26;
  g.strokeRect(-cx, -cy, cx * 2, cy * 2);
  g.restore();

  // the pines, far ones first
  const trees: [number, number, number][] = [];
  for (let i = 0; i < 130; i++) {
    const x = (rnd() * 2 - 1) * (half.x - 40);
    const y = (rnd() * 2 - 1) * (half.y - 20) + 40;
    const s = 74 + rnd() * 62;
    // none over the court, nor in front of it
    if (Math.abs(x) < cx + 46 + s * 0.34 && y > -cy - 40 && y - s < cy + 34) continue;
    if (trees.some((t) => Math.hypot(t[0] - x, (t[1] - y) * 1.4) < 58)) continue;
    trees.push([x, y, s]);
  }
  trees.sort((a, b) => a[1] - b[1]);
  for (const [x, y, s] of trees) pine(g, x, y, s);

  // and all of it runs out into the plain night the canvas is cleared to
  const out = 150;
  for (const [x0, y0, x1, y1] of [[-half.x, 0, -half.x + out, 0], [half.x, 0, half.x - out, 0], [0, -half.y, 0, -half.y + out], [0, half.y, 0, half.y - out]]) {
    const fade = g.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, NIGHT);
    fade.addColorStop(1, 'rgba(32,64,111,0)');
    g.fillStyle = fade;
    g.fillRect(x0 === x1 ? -half.x : Math.min(x0, x1), y0 === y1 ? -half.y : Math.min(y0, y1), x0 === x1 ? half.x * 2 : out, y0 === y1 ? half.y * 2 : out);
  }
  return pic;
}

/** Where the posts of the fence stand, from its middle along it, and which way "along" is on the screen. */
export function fencePosts(rot: Rot): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = -COURT_W / 2; y <= COURT_W / 2 + 1; y += COURT_LOOK.fence.every) out.push(turn(0, y, rot));
  return out.sort((a, b) => a.y - b.y);
}
