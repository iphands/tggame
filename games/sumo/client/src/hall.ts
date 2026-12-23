/**
 * The hall round the ring, as one picture painted once: swept earth, the cushions, the crowd in
 * the half dark and the paper lanterns over it. Nothing in it moves and nothing in it is a rule.
 * It is kept dim and close to one colour, so that no head in the crowd is ever taken for a body.
 */
import { makeRng } from '@tggame/base/shared/rng';
import { ARENA, RING_R } from '../../shared/src/constants';
import { EARTH, INK } from './art';

type Ctx = CanvasRenderingContext2D;

/** Half the picture's sides, in world units, on a wide screen; a tall one has them the other way about. Past it is plain earth. */
const LONG = 1300;
const SHORT = 760;
export const hallHalf = (tall: boolean): { x: number; y: number } => (tall ? { x: SHORT, y: LONG } : { x: LONG, y: SHORT });

/** Where the front row sits, from the middle of the ring, and how far back each row is from the last. */
const FRONT = RING_R + 175;
const ROW = 74;

/** Everybody watching: where, and how big they look, the back rows first. The same crowd on every screen. */
export function crowd(tall: boolean): { x: number; y: number; s: number; row: number }[] {
  const half = hallHalf(tall);
  const rnd = makeRng(21);
  const out: { x: number; y: number; s: number; row: number }[] = [];
  for (let row = 11; row >= 0; row--) {
    const r = FRONT + row * ROW;
    const n = Math.floor((Math.PI * 2 * r) / 66);
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) / 2 + (rnd() - 0.5) * 0.3) / n) * Math.PI * 2;
      const gap = rnd();
      const x = ARENA / 2 + Math.cos(a) * r;
      const y = ARENA / 2 + Math.sin(a) * r;
      if (gap < 0.1 || Math.abs(x - ARENA / 2) > half.x - 30 || Math.abs(y - ARENA / 2) > half.y - 30) continue;
      out.push({ x, y, s: 21 + rnd() * 5, row });
    }
  }
  return out.sort((a, b) => a.y - b.y);
}

/** The lanterns' middles. */
export const lanterns = (tall: boolean): { x: number; y: number }[] => {
  const [dx, dy] = tall ? [430, 740] : [760, 430];
  const c = ARENA / 2;
  return [{ x: c - dx, y: c - dy }, { x: c + dx, y: c - dy }, { x: c - dx, y: c + dy }, { x: c + dx, y: c + dy }];
};

function lantern(g: Ctx, x: number, y: number): void {
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.beginPath();
  g.moveTo(x, y - 74);
  g.lineTo(x, y - 40);
  g.stroke();
  const paper = g.createRadialGradient(x - 6, y - 4, 4, x, y, 46);
  paper.addColorStop(0, '#fff0b8');
  paper.addColorStop(0.45, '#ffb14e');
  paper.addColorStop(1, '#d9502c');
  g.beginPath();
  g.ellipse(x, y, 32, 37, 0, 0, Math.PI * 2);
  g.fillStyle = paper;
  g.fill();
  g.stroke();
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(90,24,12,.45)';
  for (const k of [-0.62, -0.32, 0, 0.32, 0.62]) {
    const w = 32 * Math.sqrt(1 - k * k);
    g.beginPath();
    g.moveTo(x - w, y + k * 37);
    g.quadraticCurveTo(x, y + k * 37 + 5, x + w, y + k * 37);
    g.stroke();
  }
  g.fillStyle = INK;
  for (const dy of [-41, 33]) {
    g.beginPath();
    g.roundRect(x - 14, y + dy, 28, 8, 3);
    g.fill();
  }
}

export function hallPicture(tall: boolean, k: number): HTMLCanvasElement {
  const half = hallHalf(tall);
  const pic = document.createElement('canvas');
  pic.width = Math.ceil(half.x * 2 * k);
  pic.height = Math.ceil(half.y * 2 * k);
  const g = pic.getContext('2d')!;
  g.fillStyle = EARTH;
  g.fillRect(0, 0, pic.width, pic.height);
  const c = ARENA / 2;
  // (in world units from here on)
  g.setTransform(k, 0, 0, k, (half.x - c) * k, (half.y - c) * k);
  const x0 = c - half.x;
  const y0 = c - half.y;
  const rnd = makeRng(4);

  // swept earth: the broom went round the ring
  g.lineCap = 'round';
  for (let r = RING_R + 30; r < FRONT - 26; r += 9) {
    for (let a = rnd(); a < 6.283; a += 0.25 + rnd() * 0.5) {
      g.beginPath();
      g.arc(c, c, r + (rnd() - 0.5) * 3, a, a + 0.12 + rnd() * 0.42);
      g.lineWidth = 1.5 + rnd() * 1.5;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(60,24,12,.2)' : 'rgba(224,150,98,.17)';
      g.stroke();
    }
  }
  // light from over the ring, dark at the back of the hall
  const lit = g.createRadialGradient(c, c, RING_R * 0.8, c, c, half.x > half.y ? half.x : half.y);
  lit.addColorStop(0, 'rgba(255,196,132,.3)');
  lit.addColorStop(0.18, 'rgba(255,170,100,.08)');
  lit.addColorStop(0.3, 'rgba(50,16,10,.16)');
  lit.addColorStop(1, 'rgba(38,12,10,.6)');
  g.fillStyle = lit;
  g.fillRect(x0, y0, half.x * 2, half.y * 2);

  // the crowd, each on a cushion, dimmer the further back
  const robes = ['#6e3a2c', '#5d3340', '#4c3a4a', '#7a4a2c', '#56412f', '#6b2f2a'];
  for (const o of crowd(tall)) {
    const dim = Math.min(0.78, 0.3 + o.row * 0.075);
    const s = o.s;
    g.fillStyle = 'rgba(30,10,8,.4)';
    g.beginPath();
    g.ellipse(o.x, o.y + s * 0.95, s * 1.25, s * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = robes[Math.floor(rnd() * robes.length)];
    g.strokeStyle = 'rgba(28,12,18,.75)';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(o.x, o.y + s * 0.5, s * 0.98, s * 0.62, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#a8714e';
    g.beginPath();
    g.arc(o.x, o.y - s * 0.28, s * 0.52, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // hair on the far side of the head from the ring, so they are all looking in
    const a = Math.atan2(c - o.y, c - o.x);
    g.fillStyle = '#2b1a22';
    g.beginPath();
    g.arc(o.x, o.y - s * 0.28, s * 0.5, a + 0.95, a - 0.95);
    g.fill();
    g.fillStyle = `rgba(52,18,14,${dim})`;
    g.beginPath();
    g.ellipse(o.x, o.y + s * 0.16, s * 1.1, s * 1.08, 0, 0, Math.PI * 2);
    g.fill();
  }

  for (const o of lanterns(tall)) {
    const glow = g.createRadialGradient(o.x, o.y, 10, o.x, o.y, 230);
    glow.addColorStop(0, 'rgba(255,176,84,.5)');
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = glow;
    g.fillRect(o.x - 230, o.y - 230, 460, 460);
    lantern(g, o.x, o.y);
  }

  // out to the plain earth the canvas is cleared to
  const out = 130;
  const none = 'rgba(143,74,42,0)';
  for (const [ax, ay, bx, by] of [[x0, 0, x0 + out, 0], [x0 + half.x * 2, 0, x0 + half.x * 2 - out, 0], [0, y0, 0, y0 + out], [0, y0 + half.y * 2, 0, y0 + half.y * 2 - out]]) {
    const fade = g.createLinearGradient(ax, ay, bx, by);
    fade.addColorStop(0, EARTH);
    fade.addColorStop(1, none);
    g.fillStyle = fade;
    if (ay === by) g.fillRect(Math.min(ax, bx), y0, out, half.y * 2);
    else g.fillRect(x0, Math.min(ay, by), half.x * 2, out);
  }
  return pic;
}
