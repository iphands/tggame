/**
 * The yard itself as one picture painted once: the mown lawn, the fence round it, and the bushes
 * and flowers over the fence. Nothing on it moves and nothing on it is a rule. A flea's camera
 * comes nearer than the picture is sharp, so what should stay crisp there (daisies, tufts, the
 * hose) is the renderer's.
 */
import { makeRng } from '@tggame/base/shared/rng';
import { YARD_H, YARD_W } from '../../shared/src/constants';
import { BEYOND, FENCE, INK, LAWN, LAWN_2, SUN } from './art';

type Ctx = CanvasRenderingContext2D;

/** How far past the lawn the picture goes: it ends in the plain colour the canvas is cleared to. */
export const YARD_PAST = 250;
const HW = YARD_W / 2;
const HH = YARD_H / 2;
/** The fence: how far out from the lawn its boards reach. */
const BOARDS = 18;

function blob(g: Ctx, x: number, y: number, r: number, rgb: string, a: number): void {
  const fade = g.createRadialGradient(x, y, 0, x, y, r);
  fade.addColorStop(0, `rgba(${rgb},${a})`);
  fade.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = fade;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A bush from above: a heap of round leaves, lit from the upper left, some with flowers. */
function bush(g: Ctx, x: number, y: number, r: number, rnd: () => number, flower: string): void {
  blob(g, x + r * 0.25, y + r * 0.4, r * 1.5, '20,48,24', 0.5);
  const lobes = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
    const d = i === 8 ? 0 : r * (0.5 + rnd() * 0.2);
    return [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.85, r * (0.42 + rnd() * 0.16)] as const;
  });
  for (const [grow, dx, color] of [[3.5, 0, INK], [0, 0, '#2f7038'], [-r * 0.12, -r * 0.05, '#418c46'], [-r * 0.28, -r * 0.12, '#59a857']] as const) {
    g.fillStyle = color;
    g.beginPath();
    for (const [lx, ly, lr] of lobes) {
      const s = Math.max(1, lr + grow);
      g.moveTo(lx + dx + s, ly + dx);
      g.arc(lx + dx, ly + dx, s, 0, Math.PI * 2);
    }
    g.fill();
  }
  if (!flower) return;
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.283;
    const d = r * 0.75 * Math.sqrt(rnd());
    const fx = x + Math.cos(a) * d;
    const fy = y + Math.sin(a) * d * 0.85;
    g.fillStyle = flower;
    for (let p = 0; p < 5; p++) {
      g.beginPath();
      g.arc(fx + Math.cos(p * 1.257) * 4.2, fy + Math.sin(p * 1.257) * 4.2, 3.4, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = SUN;
    g.beginPath();
    g.arc(fx, fy, 2.6, 0, Math.PI * 2);
    g.fill();
  }
}

export function yardPicture(k: number): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  const X = HW + YARD_PAST;
  const Y = HH + YARD_PAST;
  pic.width = Math.ceil(X * 2 * k);
  pic.height = Math.ceil(Y * 2 * k);
  const g = pic.getContext('2d')!;
  g.fillStyle = BEYOND;
  g.fillRect(0, 0, pic.width, pic.height);
  g.setTransform(k, 0, 0, k, X * k, Y * k);
  const rnd = makeRng(31);
  const over = (pad: number): [number, number] => {
    for (;;) {
      const x = (rnd() * 2 - 1) * (X - 60);
      const y = (rnd() * 2 - 1) * (Y - 60);
      if (Math.abs(x) > HW + pad || Math.abs(y) > HH + pad) return [x, y];
    }
  };
  // rough grass over the fence
  for (let i = 0; i < 90; i++) {
    const [x, y] = over(20);
    blob(g, x, y, 50 + rnd() * 70, i % 2 ? '96,160,84' : '34,84,42', 0.28);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const [x, y] = over(24);
    const s = 7 + rnd() * 9;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x, y - s * 0.6, x + (rnd() - 0.5) * s, y - s);
    g.lineWidth = 2;
    g.strokeStyle = i % 2 ? 'rgba(108,172,88,.5)' : 'rgba(36,88,42,.5)';
    g.stroke();
  }

  // the lawn, mown in stripes: the mower lays the grass over one way and then the other
  g.save();
  g.beginPath();
  g.rect(-HW, -HH, HW * 2, HH * 2);
  g.clip();
  g.fillStyle = LAWN;
  g.fillRect(-HW, -HH, HW * 2, HH * 2);
  for (let x = -HW, i = 0; x < HW; x += 100, i++) {
    if (i % 2) {
      g.fillStyle = LAWN_2;
      g.fillRect(x, -HH, 100, HH * 2);
    }
    const lay = g.createLinearGradient(x, 0, x + 100, 0);
    lay.addColorStop(0, i % 2 ? 'rgba(30,90,40,.13)' : 'rgba(220,255,190,.13)');
    lay.addColorStop(1, 'rgba(120,190,100,0)');
    g.fillStyle = lay;
    g.fillRect(x, -HH, 100, HH * 2);
  }
  for (let i = 0; i < 46; i++) blob(g, (rnd() * 2 - 1) * HW, (rnd() * 2 - 1) * HH, 80 + rnd() * 130, i % 2 ? '214,244,150' : '44,120,58', 0.13);
  for (let i = 0; i < 9000; i++) {
    const x = (rnd() * 2 - 1) * HW;
    const y = (rnd() * 2 - 1) * HH;
    const up = Math.floor((x + HW) / 100) % 2 ? 1 : -1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 3, y + up * (4 + rnd() * 5));
    g.lineWidth = 1.3;
    g.strokeStyle = i % 3 ? 'rgba(52,128,58,.26)' : 'rgba(226,255,190,.32)';
    g.stroke();
  }
  // clover in drifts
  for (let i = 0; i < 15; i++) {
    const cx = (rnd() * 2 - 1) * (HW - 80);
    const cy = (rnd() * 2 - 1) * (HH - 80);
    for (let j = 0; j < 26; j++) {
      const a = rnd() * 6.283;
      const d = 62 * Math.sqrt(rnd());
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d * 0.7;
      g.fillStyle = j % 3 ? 'rgba(70,146,72,.75)' : 'rgba(96,172,88,.8)';
      for (let p = 0; p < 3; p++) {
        g.beginPath();
        g.arc(x + Math.cos(p * 2.09 + a) * 2.7, y + Math.sin(p * 2.09 + a) * 2.7, 2.7, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // the fence's shade falls in from the top and the left
  for (const [x0, y0, x1, y1, w, h] of [[0, -HH, 0, -HH + 44, HW * 2, 44], [-HW, 0, -HW + 34, 0, 34, HH * 2]]) {
    const shade = g.createLinearGradient(x0, y0, x1, y1);
    shade.addColorStop(0, 'rgba(22,56,34,.42)');
    shade.addColorStop(1, 'rgba(22,56,34,0)');
    g.fillStyle = shade;
    g.fillRect(-HW, -HH, w, h);
  }
  g.restore();

  // the fence: boards side by side, each its own bit of wood
  g.fillStyle = 'rgba(16,40,22,.4)';
  g.beginPath();
  g.rect(-HW - BOARDS + 7, -HH - BOARDS + 11, (HW + BOARDS) * 2, (HH + BOARDS) * 2);
  g.rect(-HW, -HH, HW * 2, HH * 2);
  g.fill('evenodd');
  const board = (x: number, y: number, w: number, h: number, upright: boolean): void => {
    g.fillStyle = [FENCE, '#d39a62', '#bd8049', '#c48851'][Math.floor(rnd() * 4)];
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,236,200,.4)';
    if (upright) g.fillRect(x, y, 3, h);
    else g.fillRect(x, y, w, 3);
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(96,56,28,.4)';
    g.beginPath();
    for (const t of [0.4, 0.68]) {
      if (upright) {
        g.moveTo(x + w * t, y + 3);
        g.lineTo(x + w * t + 1, y + h - 3);
      } else {
        g.moveTo(x + 3, y + h * t);
        g.lineTo(x + w - 3, y + h * t + 1);
      }
    }
    g.stroke();
    g.lineWidth = 2.2;
    g.strokeStyle = INK;
    g.strokeRect(x, y, w, h);
  };
  for (let x = -HW - BOARDS; x < HW + BOARDS - 1; x += 24) {
    const w = Math.min(24, HW + BOARDS - x);
    board(x, -HH - BOARDS, w, BOARDS, true);
    board(x, HH, w, BOARDS, true);
  }
  for (let y = -HH; y < HH - 1; y += 24) {
    const h = Math.min(24, HH - y);
    board(-HW - BOARDS, y, BOARDS, h, false);
    board(HW, y, BOARDS, h, false);
  }
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.strokeRect(-HW - BOARDS, -HH - BOARDS, (HW + BOARDS) * 2, (HH + BOARDS) * 2);
  g.strokeRect(-HW, -HH, HW * 2, HH * 2);

  // the neighbours' bushes, looking over it
  const bushes: [number, number, number][] = [];
  for (let i = 0; i < 160; i++) {
    const [x, y] = over(BOARDS + 54);
    const r = 32 + rnd() * 26;
    if (Math.abs(x) > X - 95 || Math.abs(y) > Y - 95 || bushes.some((b) => Math.hypot(b[0] - x, b[1] - y) < (b[2] + r) * 0.9)) continue;
    bushes.push([x, y, r]);
  }
  bushes.sort((a, b) => a[1] - b[1]);
  bushes.forEach(([x, y, r], i) => bush(g, x, y, r, rnd, ['', '#ff9ec4', '', '#fff6e8', '#c9b1ff'][i % 5]));

  // out to the plain green
  const out = 110;
  const none = 'rgba(63,125,58,0)';
  for (const [x0, y0, x1, y1] of [[-X, 0, -X + out, 0], [X, 0, X - out, 0], [0, -Y, 0, -Y + out], [0, Y, 0, Y - out]]) {
    const fade = g.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, BEYOND);
    fade.addColorStop(1, none);
    g.fillStyle = fade;
    if (y0 === y1) g.fillRect(Math.min(x0, x1), -Y, out, Y * 2);
    else g.fillRect(-X, Math.min(y0, y1), X * 2, out);
  }
  return pic;
}
