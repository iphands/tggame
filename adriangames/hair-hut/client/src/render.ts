import { fitDpr } from '@tggame/base/client/canvas';
import { clamp } from '@tggame/base/shared/num';
import { STRAND_COUNT, type Customer, type HairState, type HairStyle } from '../../shared/src/salon';

export const LOGICAL_WIDTH = 800;
export const LOGICAL_HEIGHT = 600;

export type Station = 'chair' | 'wash' | 'dry';
export type Tool = 'scissors' | 'brush';
export interface ScenePoint { x: number; y: number }

const INK = '#674b63';
const MAX_LENGTH: Record<HairStyle, number> = { long: 270, bob: 165, pixie: 90, curls: 210 };

interface Lock {
  ox: number;
  oy: number;
  cx: number;
  cy: number;
  ex: number;
  ey: number;
}

/** Geometry is shared by drawing and hit-testing, so a swipe lands on the visible lock. */
function lockAt(hair: HairState, index: number): Lock {
  const t = (index / (STRAND_COUNT - 1)) * 2 - 1;
  const ox = 400 + t * 100;
  const oy = 125 + Math.abs(t) * 35;
  const length = MAX_LENGTH[hair.style] * hair.strands[index];
  const curl = hair.style === 'curls' ? Math.sin(index * 1.7) * 22 : 0;
  return {
    ox,
    oy,
    cx: ox + t * 20 + curl,
    cy: oy + length * 0.52,
    ex: ox + t * 35 + curl,
    ey: oy + length,
  };
}

function distanceToLock(point: ScenePoint, lock: Lock): number {
  // The quadratic is approximated by its two segments for a generous, finger-friendly hit area.
  const mid = { x: (lock.ox + lock.cx) / 2, y: (lock.oy + lock.cy) / 2 };
  const endMid = { x: (lock.cx + lock.ex) / 2, y: (lock.cy + lock.ey) / 2 };
  const distance = (a: ScenePoint, b: ScenePoint): number => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 === 0 ? 0 : clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / length2, 0, 1);
    return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
  };
  return Math.min(distance({ x: lock.ox, y: lock.oy }, mid), distance(mid, endMid), distance(endMid, { x: lock.ex, y: lock.ey }));
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
  const wall = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  wall.addColorStop(0, '#fff5fa');
  wall.addColorStop(1, '#f5d7e8');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = '#efc9dc';
  ctx.fillRect(0, 505, LOGICAL_WIDTH, 95);
  ctx.fillStyle = '#fff';
  roundedRect(ctx, 48, 65, 190, 235, 24);
  ctx.fill();
  ctx.strokeStyle = '#dda0bf';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.fillStyle = '#d9f0f2';
  roundedRect(ctx, 65, 82, 156, 200, 14);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(143, 82); ctx.lineTo(143, 282);
  ctx.moveTo(65, 182); ctx.lineTo(221, 182);
  ctx.stroke();
  // A little shelf of bottles makes the room feel like a salon, not a blank page.
  ctx.fillStyle = '#d99ab9';
  roundedRect(ctx, 590, 105, 165, 15, 7); ctx.fill();
  const bottles = ['#f7a8c9', '#b7a4ed', '#a9dfd2', '#ffd58a'];
  bottles.forEach((colour, index) => {
    const x = 610 + index * 36;
    ctx.fillStyle = colour;
    roundedRect(ctx, x, 55 + (index % 2) * 12, 24, 50 - (index % 2) * 12, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 5, 48 + (index % 2) * 12, 14, 10);
  });
  // Plant in the corner.
  ctx.strokeStyle = '#7ca58e';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(710, 490); ctx.quadraticCurveTo(690, 390, 725, 340);
  ctx.moveTo(710, 450); ctx.quadraticCurveTo(760, 400, 770, 360);
  ctx.stroke();
  circle(ctx, 725, 335, 28, '#b9dfc5');
  circle(ctx, 770, 355, 25, '#c9e8cf');
  circle(ctx, 690, 395, 23, '#a9d5b8');
  ctx.fillStyle = '#d99ab9';
  roundedRect(ctx, 675, 475, 75, 65, 14); ctx.fill();
}

function drawChair(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#c98eae';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  roundedRect(ctx, 275, 285, 250, 275, 45); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f4b6ce';
  roundedRect(ctx, 295, 305, 210, 220, 35); ctx.fill();
  ctx.fillStyle = '#a96f91';
  roundedRect(ctx, 260, 515, 280, 35, 16); ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(300, 548); ctx.lineTo(280, 590);
  ctx.moveTo(500, 548); ctx.lineTo(520, 590);
  ctx.stroke();
}

function drawBody(ctx: CanvasRenderingContext2D, customer: Customer): void {
  ctx.fillStyle = customer.shirt;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(315, 365);
  ctx.quadraticCurveTo(400, 325, 485, 365);
  ctx.lineTo(535, 555);
  ctx.quadraticCurveTo(400, 590, 265, 555);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(335, 390); ctx.quadraticCurveTo(400, 365, 465, 390);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawFace(ctx: CanvasRenderingContext2D, customer: Customer): void {
  // Neck and ears sit over the back hair, leaving the long locks visible at the sides.
  ctx.fillStyle = customer.skin;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  roundedRect(ctx, 365, 320, 70, 75, 25); ctx.fill(); ctx.stroke();
  circle(ctx, 302, 225, 24, customer.skin);
  circle(ctx, 498, 225, 24, customer.skin);
  ctx.beginPath();
  ctx.ellipse(400, 225, 96, 120, 0, 0, Math.PI * 2);
  ctx.fillStyle = customer.skin;
  ctx.fill(); ctx.stroke();
  // Eyes, brows, nose and a small smile.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(350, 205); ctx.quadraticCurveTo(365, 195, 380, 205);
  ctx.moveTo(420, 205); ctx.quadraticCurveTo(435, 195, 450, 205);
  ctx.stroke();
  circle(ctx, 365, 230, 7, INK);
  circle(ctx, 435, 230, 7, INK);
  ctx.strokeStyle = '#c98591';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(400, 235); ctx.quadraticCurveTo(390, 260, 405, 263);
  ctx.moveTo(370, 290); ctx.quadraticCurveTo(400, 315, 430, 290);
  ctx.stroke();
  ctx.globalAlpha = 0.35;
  circle(ctx, 340, 270, 15, '#f49ac1');
  circle(ctx, 460, 270, 15, '#f49ac1');
  ctx.globalAlpha = 1;
}

function drawHairBack(ctx: CanvasRenderingContext2D, hair: HairState): void {
  ctx.lineCap = 'round';
  for (let index = 0; index < STRAND_COUNT; index++) {
    const lock = lockAt(hair, index);
    ctx.strokeStyle = hair.colour;
    ctx.globalAlpha = index % 2 === 0 ? 0.96 : 0.82;
    ctx.lineWidth = hair.style === 'curls' ? 25 : 19;
    ctx.beginPath();
    ctx.moveTo(lock.ox, lock.oy);
    ctx.quadraticCurveTo(lock.cx, lock.cy, lock.ex, lock.ey);
    ctx.stroke();
    if (hair.style === 'curls') {
      circle(ctx, lock.ex, lock.ey, 15, hair.colour);
      circle(ctx, lock.cx, lock.cy, 12, hair.colour);
    }
  }
  ctx.globalAlpha = 1;
}

function drawHairCap(ctx: CanvasRenderingContext2D, hair: HairState): void {
  ctx.fillStyle = hair.colour;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(292, 215);
  ctx.bezierCurveTo(275, 85, 525, 85, 508, 215);
  ctx.bezierCurveTo(475, 165, 325, 165, 292, 215);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // A soft shine makes brushing visible without adding an animation.
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = hair.brushed || hair.wet ? 0.55 : 0.25;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(335, 145); ctx.quadraticCurveTo(400, 105, 465, 145);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (hair.wet) {
    ctx.fillStyle = '#b9e4f2';
    for (const [x, y] of [[315, 260], [485, 285], [340, 335]]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 10); ctx.quadraticCurveTo(x - 9, y + 5, x, y + 12);
      ctx.quadraticCurveTo(x + 9, y + 5, x, y - 10);
      ctx.fill();
    }
  }
}

function drawWashStation(ctx: CanvasRenderingContext2D): void {
  // Faucet and basin are a separate station, with no automatic washing timer.
  ctx.strokeStyle = '#8c9fb5';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(610, 330); ctx.lineTo(610, 260); ctx.quadraticCurveTo(610, 225, 565, 225); ctx.lineTo(535, 225);
  ctx.stroke();
  ctx.strokeStyle = '#b9e4f2';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(535, 235); ctx.quadraticCurveTo(510, 300, 530, 365);
  ctx.stroke();
  ctx.fillStyle = '#d9f0f2';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(400, 535, 245, 60, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#b9e4f2';
  ctx.beginPath();
  ctx.ellipse(400, 525, 205, 38, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [x, y, r] of [[300, 450, 13], [500, 420, 10], [550, 480, 15], [260, 500, 9]] as const) {
    circle(ctx, x, y, r, '#ffffff');
    ctx.strokeStyle = '#b9e4f2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawDryStation(ctx: CanvasRenderingContext2D): void {
  // A towel and a dryer make the second station visibly different.
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(285, 390); ctx.quadraticCurveTo(400, 350, 515, 390);
  ctx.lineTo(550, 535); ctx.quadraticCurveTo(400, 575, 250, 535); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#b7a4ed';
  roundedRect(ctx, 625, 300, 105, 145, 35); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f4b6ce';
  roundedRect(ctx, 590, 330, 55, 65, 18); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#b9e4f2';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let index = 0; index < 3; index++) {
    ctx.beginPath();
    ctx.moveTo(580 - index * 8, 345 + index * 22);
    ctx.quadraticCurveTo(530 - index * 12, 330 + index * 25, 500 - index * 8, 350 + index * 25);
    ctx.stroke();
  }
}

/** Draw on demand: there is no animation loop while the salon is still. */
export class SalonRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly observer: ResizeObserver | null = null;
  private customer: Customer | null = null;
  private hair: HairState | null = null;
  private station: Station = 'chair';

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Hair Hut needs a 2D canvas');
    this.ctx = context;
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
    }
  }

  destroy(): void {
    this.observer?.disconnect();
  }

  render(customer: Customer, hair: HairState, station: Station): void {
    this.customer = customer;
    this.hair = hair;
    this.station = station;
    this.resize();
  }

  toScene(event: PointerEvent): ScenePoint {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * LOGICAL_WIDTH,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * LOGICAL_HEIGHT,
    };
  }

  hairIndexAt(point: ScenePoint): number {
    const t = clamp((point.x - 400) / 190, -1, 1);
    return Math.round(((t + 1) / 2) * (STRAND_COUNT - 1));
  }

  isHairPoint(point: ScenePoint): boolean {
    const hair = this.hair;
    if (!hair || point.x < 250 || point.x > 550 || point.y < 80 || point.y > 540) return false;
    const cap = ((point.x - 400) / 125) ** 2 + ((point.y - 165) / 105) ** 2 <= 1;
    if (cap) return true;
    // Do not let a swipe across the middle of the face trim hidden hair.
    if (point.y > 245 && point.y < 350 && Math.abs(point.x - 400) < 80) return false;
    for (let index = 0; index < STRAND_COUNT; index++) {
      if (distanceToLock(point, lockAt(hair, index)) < 34) return true;
    }
    return false;
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = fitDpr(width, height);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    this.paint();
  }

  private paint(): void {
    if (!this.customer || !this.hair) return;
    const ctx = this.ctx;
    ctx.setTransform(this.canvas.width / LOGICAL_WIDTH, 0, 0, this.canvas.height / LOGICAL_HEIGHT, 0, 0);
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawBackground(ctx);
    drawChair(ctx);
    drawBody(ctx, this.customer);
    drawHairBack(ctx, this.hair);
    drawFace(ctx, this.customer);
    drawHairCap(ctx, this.hair);
    if (this.station === 'wash') drawWashStation(ctx);
    if (this.station === 'dry') drawDryStation(ctx);
  }
}
