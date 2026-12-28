import { fitDpr } from '@tggame/base/client/canvas';
import { h } from '@tggame/base/client/dom';
import { clamp } from '@tggame/base/shared/num';
import { STRAND_COUNT, type Customer, type HairState, type HairStyle } from '../../shared/src/salon';

export const LOGICAL_WIDTH = 800;
export const LOGICAL_HEIGHT = 600;

export type Station = 'chair' | 'wash' | 'dry';
export type Tool = 'scissors' | 'brush' | 'dye';
export interface ScenePoint { x: number; y: number }
export interface HairPart { index: number; cap: boolean }

const INK = '#674b63';
const SOFT_INK = '#96677f';
const MAX_LENGTH: Record<HairStyle, number> = { long: 290, bob: 170, pixie: 85, curls: 220 };

interface Lock {
  ox: number;
  oy: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  ex: number;
  ey: number;
  width: number;
}

/** The centre line is shared by the painted ribbon and the finger hit area. */
function lockAt(hair: HairState, index: number): Lock {
  const t = (index / (STRAND_COUNT - 1)) * 2 - 1;
  const side = Math.abs(t);
  const length = MAX_LENGTH[hair.style] * (hair.strands[index] ?? 1);
  const wave = hair.style === 'curls' ? Math.sin(index * 1.37) * 18 : Math.sin(index * 1.1) * 3;
  const ox = 400 + t * (hair.style === 'pixie' ? 68 : 78);
  const oy = 128 + side * 24;
  const ex = 400 + t * (hair.style === 'pixie' ? 105 : 145) + wave;
  const ey = oy + length;
  return {
    ox,
    oy,
    c1x: 400 + t * (hair.style === 'pixie' ? 95 : 115) + wave * 0.3,
    c1y: oy + length * 0.25,
    c2x: 400 + t * (hair.style === 'pixie' ? 120 : 170) - wave * 0.45,
    c2y: oy + length * 0.72,
    ex,
    ey,
    width: hair.style === 'curls' ? 23 : hair.style === 'pixie' ? 19 : 25 + (index % 3) * 2,
  };
}

let cachedStyle: HairStyle | null = null;
let cachedStrands: readonly number[] | null = null;
let cachedLocks: Lock[] = [];

/** Dye changes colours, not lengths, so the same geometry can be reused while dragging. */
function locksFor(hair: HairState): readonly Lock[] {
  if (cachedStyle !== hair.style || cachedStrands !== hair.strands) {
    cachedLocks = Array.from({ length: STRAND_COUNT }, (_, index) => lockAt(hair, index));
    cachedStyle = hair.style;
    cachedStrands = hair.strands;
  }
  return cachedLocks;
}

function lockPoint(lock: Lock, t: number): ScenePoint {
  const u = 1 - t;
  return {
    x: u * u * u * lock.ox + 3 * u * u * t * lock.c1x + 3 * u * t * t * lock.c2x + t * t * t * lock.ex,
    y: u * u * u * lock.oy + 3 * u * u * t * lock.c1y + 3 * u * t * t * lock.c2y + t * t * t * lock.ey,
  };
}

function distanceToSegment(point: ScenePoint, a: ScenePoint, b: ScenePoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / length2, 0, 1);
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

const lockSampleCache = new WeakMap<Lock, readonly ScenePoint[]>();

function samplesFor(lock: Lock): readonly ScenePoint[] {
  let samples = lockSampleCache.get(lock);
  if (!samples) {
    samples = Array.from({ length: 19 }, (_, step) => lockPoint(lock, step / 18));
    lockSampleCache.set(lock, samples);
  }
  return samples;
}

function distanceToLock(point: ScenePoint, lock: Lock): number {
  const samples = samplesFor(lock);
  let best = Infinity;
  for (let step = 1; step < samples.length; step++) {
    best = Math.min(best, distanceToSegment(point, samples[step - 1], samples[step]));
  }
  return best;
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

function colourValue(colour: string): number {
  const raw = colour.replace('#', '');
  const hex = raw.length === 3 ? raw.split('').map((part) => part + part).join('') : raw;
  return /^[0-9a-fA-F]{6}$/.test(hex) ? Number.parseInt(hex, 16) : 0x5d3b32;
}

function shade(colour: string, amount: number): string {
  const value = colourValue(colour);
  const target = amount < 0 ? 0 : 255;
  const strength = Math.abs(amount);
  const channel = (shift: number): number => {
    const current = (value >> shift) & 255;
    return Math.round(current + (target - current) * strength);
  };
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

function skinGradient(ctx: CanvasRenderingContext2D, customer: Customer): CanvasGradient {
  const gradient = ctx.createRadialGradient(355, 155, 12, 400, 235, 160);
  gradient.addColorStop(0, shade(customer.skin, 0.22));
  gradient.addColorStop(0.58, customer.skin);
  gradient.addColorStop(1, shade(customer.skin, -0.13));
  return gradient;
}

function drawBottle(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, colour: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(103,75,99,.12)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#fffaf6';
  roundedRect(ctx, -10, -48, 20, 12, 4);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const body = ctx.createLinearGradient(-18, -35, 18, 30);
  body.addColorStop(0, shade(colour, 0.35));
  body.addColorStop(0.5, colour);
  body.addColorStop(1, shade(colour, -0.16));
  ctx.fillStyle = body;
  roundedRect(ctx, -18, -36, 36, 66, 10);
  ctx.fill();
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.72)';
  roundedRect(ctx, -12, -12, 24, 24, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.65)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-10, -28);
  ctx.lineTo(-10, 12);
  ctx.stroke();
  ctx.restore();
}

function drawPlant(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(103,75,99,.14)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 6;
  const pot = ctx.createLinearGradient(-30, 35, 30, 88);
  pot.addColorStop(0, '#f7b6ce');
  pot.addColorStop(1, '#d98fb3');
  ctx.fillStyle = pot;
  roundedRect(ctx, -30, 38, 60, 52, 12);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#b77f9c';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff0f5';
  roundedRect(ctx, -33, 34, 66, 12, 6);
  ctx.fill();
  ctx.strokeStyle = '#6f9e83';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 40);
  ctx.quadraticCurveTo(-8, 0, 4, -48);
  ctx.moveTo(0, 25);
  ctx.quadraticCurveTo(28, -5, 34, -35);
  ctx.moveTo(-2, 18);
  ctx.quadraticCurveTo(-30, -5, -35, -28);
  ctx.stroke();
  const leaves: readonly [number, number, number, number, number, string][] = [
    [4, -48, 18, 30, -0.2, '#b9dfc5'],
    [34, -35, 17, 28, 0.45, '#c9e8cf'],
    [-35, -28, 16, 27, -0.45, '#a9d5b8'],
    [12, -15, 16, 25, 0.25, '#d2edd5'],
    [-20, 2, 15, 24, -0.3, '#b9dfc5'],
  ];
  for (const [lx, ly, rx, ry, rotation, colour] of leaves) {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rotation);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawWindow(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.shadowColor = 'rgba(103,75,99,.12)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#fffaf4';
  roundedRect(ctx, 585, 48, 180, 260, 20);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#d79ab8';
  ctx.lineWidth = 5;
  ctx.stroke();
  const outside = ctx.createLinearGradient(0, 65, 0, 290);
  outside.addColorStop(0, '#d9f0f2');
  outside.addColorStop(0.65, '#d5ead7');
  outside.addColorStop(1, '#b9dfc5');
  ctx.fillStyle = outside;
  roundedRect(ctx, 601, 64, 148, 226, 12);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.beginPath();
  ctx.ellipse(650, 140, 65, 28, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(735, 215, 70, 32, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(127,174,137,.35)';
  ctx.beginPath();
  ctx.ellipse(620, 275, 65, 35, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fffaf4';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(675, 64);
  ctx.lineTo(675, 290);
  ctx.moveTo(601, 177);
  ctx.lineTo(749, 177);
  ctx.stroke();
  ctx.restore();
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
  const wall = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  wall.addColorStop(0, '#fff1ed');
  wall.addColorStop(0.55, '#f5d2d5');
  wall.addColorStop(1, '#efc2d0');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const light = ctx.createRadialGradient(660, 145, 15, 660, 145, 390);
  light.addColorStop(0, 'rgba(255,252,224,.42)');
  light.addColorStop(1, 'rgba(255,252,224,0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, 510);

  ctx.fillStyle = '#b9dfd2';
  ctx.fillRect(0, 405, LOGICAL_WIDTH, 105);
  ctx.strokeStyle = 'rgba(103,75,99,.13)';
  ctx.lineWidth = 2;
  for (let x = 30; x < 800; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 410);
    ctx.lineTo(x, 505);
    ctx.stroke();
  }
  ctx.fillStyle = '#e7b5cc';
  ctx.fillRect(0, 505, LOGICAL_WIDTH, 95);
  ctx.fillStyle = '#f8e4e5';
  ctx.fillRect(0, 398, LOGICAL_WIDTH, 10);

  drawWindow(ctx);

  ctx.fillStyle = '#d99ab9';
  roundedRect(ctx, 35, 105, 225, 14, 7);
  ctx.fill();
  roundedRect(ctx, 35, 260, 225, 14, 7);
  ctx.fill();
  const colours = ['#f7a8c9', '#b7a4ed', '#a9dfd2', '#ffd58a', '#f2c6a5'];
  colours.forEach((colour, index) => drawBottle(ctx, 70 + index * 40, 102, 0.65, colour));
  colours.slice().reverse().forEach((colour, index) => drawBottle(ctx, 75 + index * 40, 257, 0.58, colour));

  ctx.fillStyle = '#fffaf4';
  roundedRect(ctx, 300, 55, 115, 90, 12);
  ctx.fill();
  ctx.strokeStyle = '#d79ab8';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#f4b6ce';
  ctx.beginPath();
  ctx.arc(357, 95, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b7a4ed';
  ctx.beginPath();
  ctx.arc(337, 120, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a9dfd2';
  ctx.beginPath();
  ctx.arc(380, 120, 15, 0, Math.PI * 2);
  ctx.fill();

  drawPlant(ctx, 90, 440, 0.85);
  drawPlant(ctx, 710, 455, 0.72);

  // A few quiet brush marks keep the flat shapes from feeling like a wireframe.
  ctx.save();
  ctx.globalAlpha = 0.045;
  ctx.strokeStyle = '#9b6f83';
  ctx.lineWidth = 1;
  for (let y = 22; y < 390; y += 19) {
    for (let x = 18 + (y % 3) * 11; x < 570; x += 47) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 13, y - 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawChair(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.shadowColor = 'rgba(103,75,99,.18)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  const back = ctx.createLinearGradient(275, 285, 525, 560);
  back.addColorStop(0, '#f4b6ce');
  back.addColorStop(1, '#c98eae');
  ctx.fillStyle = back;
  ctx.strokeStyle = '#9a6f88';
  ctx.lineWidth = 3;
  roundedRect(ctx, 275, 285, 250, 275, 45);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#f8c7da';
  roundedRect(ctx, 295, 305, 210, 220, 35);
  ctx.fill();
  ctx.fillStyle = '#a96f91';
  roundedRect(ctx, 260, 515, 280, 35, 16);
  ctx.fill();
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(300, 548);
  ctx.lineTo(280, 590);
  ctx.moveTo(500, 548);
  ctx.lineTo(520, 590);
  ctx.stroke();
}

function drawBody(ctx: CanvasRenderingContext2D, customer: Customer): void {
  const shirt = ctx.createLinearGradient(300, 350, 510, 565);
  shirt.addColorStop(0, shade(customer.shirt, 0.22));
  shirt.addColorStop(0.55, customer.shirt);
  shirt.addColorStop(1, shade(customer.shirt, -0.14));
  ctx.fillStyle = shirt;
  ctx.strokeStyle = shade(customer.shirt, -0.28);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(318, 365);
  ctx.quadraticCurveTo(400, 325, 482, 365);
  ctx.lineTo(530, 555);
  ctx.quadraticCurveTo(400, 590, 270, 555);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = shade(customer.shirt, -0.04);
  ctx.beginPath();
  ctx.moveTo(320, 375);
  ctx.quadraticCurveTo(270, 410, 285, 500);
  ctx.lineTo(330, 490);
  ctx.quadraticCurveTo(315, 425, 350, 395);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(480, 375);
  ctx.quadraticCurveTo(530, 410, 515, 500);
  ctx.lineTo(470, 490);
  ctx.quadraticCurveTo(485, 425, 450, 395);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const hands = ctx.createLinearGradient(280, 490, 520, 525);
  hands.addColorStop(0, shade(customer.skin, 0.12));
  hands.addColorStop(1, customer.skin);
  ctx.fillStyle = hands;
  ctx.beginPath();
  ctx.ellipse(300, 505, 30, 18, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(500, 505, 30, 18, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = shade(customer.shirt, 0.28);
  ctx.beginPath();
  ctx.moveTo(365, 350);
  ctx.lineTo(400, 385);
  ctx.lineTo(435, 350);
  ctx.lineTo(420, 340);
  ctx.lineTo(400, 365);
  ctx.lineTo(380, 340);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.48)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(340, 405);
  ctx.quadraticCurveTo(400, 380, 460, 405);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(103,75,99,.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(325, 440);
  ctx.quadraticCurveTo(350, 455, 340, 500);
  ctx.moveTo(475, 440);
  ctx.quadraticCurveTo(450, 455, 460, 500);
  ctx.stroke();
  for (let y = 410; y <= 500; y += 30) circle(ctx, 400, y, 3.5, INK);
}

function drawHairSilhouette(ctx: CanvasRenderingContext2D, hair: HairState): void {
  if (hair.style === 'pixie') return;
  const left = locksFor(hair)[0];
  const right = locksFor(hair)[STRAND_COUNT - 1];
  const base = hair.colour;
  const bottom = Math.max(left.ey, right.ey, 150 + MAX_LENGTH[hair.style] * (hair.strands.reduce((sum, length) => sum + length, 0) / hair.strands.length));
  const gradient = ctx.createLinearGradient(400, 90, 400, bottom + 30);
  gradient.addColorStop(0, shade(base, 0.12));
  gradient.addColorStop(0.55, base);
  gradient.addColorStop(1, shade(base, -0.22));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(300, 190);
  ctx.bezierCurveTo(275, 115, 320, 72, 400, 72);
  ctx.bezierCurveTo(480, 72, 525, 115, 500, 190);
  ctx.bezierCurveTo(520, 250, right.ex + 38, right.ey - 65, right.ex + 18, right.ey);
  ctx.quadraticCurveTo(400, bottom + 35, left.ex - 18, left.ey);
  ctx.bezierCurveTo(left.ex - 38, left.ey - 65, 280, 250, 300, 190);
  ctx.closePath();
  ctx.fill();
}

function traceLock(ctx: CanvasRenderingContext2D, lock: Lock): void {
  ctx.beginPath();
  ctx.moveTo(lock.ox, lock.oy);
  ctx.bezierCurveTo(lock.c1x, lock.c1y, lock.c2x, lock.c2y, lock.ex, lock.ey);
}

/** A tapered ribbon reads more like painted hair than a constant-width rope. */
function drawLockRibbon(ctx: CanvasRenderingContext2D, lock: Lock, colour: string): void {
  const points = Array.from({ length: 17 }, (_, step) => lockPoint(lock, step / 16));
  const left: ScenePoint[] = [];
  const right: ScenePoint[] = [];
  for (let step = 0; step < points.length; step++) {
    const t = step / (points.length - 1);
    const before = points[Math.max(0, step - 1)];
    const after = points[Math.min(points.length - 1, step + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.max(0.001, Math.hypot(dx, dy));
    const width = lock.width * (0.58 + Math.sin(Math.PI * t) * 0.42) * (1 - t * 0.58);
    const nx = -dy / length;
    const ny = dx / length;
    left.push({ x: points[step].x + nx * width / 2, y: points[step].y + ny * width / 2 });
    right.push({ x: points[step].x - nx * width / 2, y: points[step].y - ny * width / 2 });
  }
  const gradient = ctx.createLinearGradient(lock.ox, lock.oy, lock.ex, lock.ey);
  gradient.addColorStop(0, shade(colour, 0.16));
  gradient.addColorStop(0.52, colour);
  gradient.addColorStop(1, shade(colour, -0.2));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (const point of left.slice(1)) ctx.lineTo(point.x, point.y);
  for (const point of right.slice().reverse()) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = shade(colour, -0.22);
  ctx.globalAlpha = 0.18;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawHairBack(ctx: CanvasRenderingContext2D, hair: HairState): void {
  drawHairSilhouette(ctx, hair);
  ctx.lineCap = 'round';
  for (let index = 0; index < STRAND_COUNT; index++) {
    const lock = locksFor(hair)[index];
    const colour = hair.colours[index] ?? hair.colour;
    drawLockRibbon(ctx, lock, colour);
    if (hair.style === 'curls') {
      for (const t of [0.42, 0.66, 0.88]) {
        const point = lockPoint(lock, t);
        const radius = 9 + (index % 3) * 2;
        circle(ctx, point.x, point.y, radius, colour);
        ctx.strokeStyle = shade(colour, -0.2);
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius * 0.72, 0.2, Math.PI * 1.65);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.strokeStyle = shade(colour, 0.38);
    ctx.globalAlpha = hair.brushed || hair.wet ? 0.48 : 0.25;
    ctx.lineWidth = 1.5;
    for (const offset of [-4, 4]) {
      ctx.beginPath();
      ctx.moveTo(lock.ox + offset, lock.oy + 8);
      ctx.bezierCurveTo(lock.c1x + offset, lock.c1y, lock.c2x + offset, lock.c2y, lock.ex + offset, lock.ey - 8);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function drawEye(ctx: CanvasRenderingContext2D, x: number, y: number, flip: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip, 1);
  ctx.fillStyle = '#fffaf4';
  ctx.beginPath();
  ctx.moveTo(-17, 0);
  ctx.quadraticCurveTo(0, -11, 17, 0);
  ctx.quadraticCurveTo(0, 10, -17, 0);
  ctx.closePath();
  ctx.fill();
  circle(ctx, 1, 0, 6, '#6b4a3a');
  circle(ctx, 1, 0, 3, INK);
  circle(ctx, -1, -2, 1.8, '#fff');
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.quadraticCurveTo(0, -13, 18, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(103,75,99,.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-13, 4);
  ctx.quadraticCurveTo(0, 10, 13, 4);
  ctx.stroke();
  ctx.restore();
}

type Cubic = readonly [ScenePoint, ScenePoint, ScenePoint];

/** Sample a closed cubic outline once so painting and hit-testing share geometry. */
function makeOutline(start: ScenePoint, curves: readonly Cubic[]): readonly ScenePoint[] {
  const points: ScenePoint[] = [start];
  let previous = start;
  for (const [c1, c2, end] of curves) {
    for (let step = 1; step <= 16; step++) {
      const t = step / 16;
      const u = 1 - t;
      points.push({
        x: u * u * u * previous.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * end.x,
        y: u * u * u * previous.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * end.y,
      });
    }
    previous = end;
  }
  return points;
}

function traceOutline(ctx: CanvasRenderingContext2D, points: readonly ScenePoint[]): void {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
}

function pointInOutline(point: ScenePoint, points: readonly ScenePoint[]): boolean {
  let inside = false;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const a = points[index];
    const b = points[previous];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const FACE_OUTLINE = makeOutline({ x: 400, y: 112 }, [
  [{ x: 455, y: 112 }, { x: 485, y: 150 }, { x: 487, y: 210 }],
  [{ x: 490, y: 270 }, { x: 465, y: 325 }, { x: 425, y: 343 }],
  [{ x: 410, y: 350 }, { x: 390, y: 350 }, { x: 375, y: 343 }],
  [{ x: 335, y: 325 }, { x: 310, y: 270 }, { x: 313, y: 210 }],
  [{ x: 315, y: 150 }, { x: 345, y: 112 }, { x: 400, y: 112 }],
]);

function facePath(ctx: CanvasRenderingContext2D): void {
  traceOutline(ctx, FACE_OUTLINE);
}

function drawFace(ctx: CanvasRenderingContext2D, customer: Customer): void {
  const skin = skinGradient(ctx, customer);
  ctx.fillStyle = skin;
  ctx.strokeStyle = shade(customer.skin, -0.3);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(372, 315);
  ctx.lineTo(365, 365);
  ctx.quadraticCurveTo(400, 385, 435, 365);
  ctx.lineTo(428, 315);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  circle(ctx, 304, 230, 21, customer.skin);
  circle(ctx, 496, 230, 21, customer.skin);
  ctx.strokeStyle = shade(customer.skin, -0.25);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(304, 230, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(496, 230, 10, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = skin;
  facePath(ctx);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = shade(customer.hairColour, -0.15);
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(340, 197);
  ctx.quadraticCurveTo(360, 187, 380, 197);
  ctx.moveTo(420, 197);
  ctx.quadraticCurveTo(440, 187, 460, 197);
  ctx.stroke();
  drawEye(ctx, 360, 225, 1);
  drawEye(ctx, 440, 225, -1);

  ctx.strokeStyle = shade(customer.skin, -0.25);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(400, 238);
  ctx.quadraticCurveTo(393, 260, 404, 263);
  ctx.stroke();
  ctx.fillStyle = '#c97588';
  ctx.beginPath();
  ctx.moveTo(374, 292);
  ctx.quadraticCurveTo(400, 280, 426, 292);
  ctx.quadraticCurveTo(400, 316, 374, 292);
  ctx.fill();
  ctx.strokeStyle = '#a95870';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(378, 292);
  ctx.quadraticCurveTo(400, 302, 422, 292);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(169,88,112,.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(369, 289);
  ctx.lineTo(374, 292);
  ctx.moveTo(426, 292);
  ctx.lineTo(431, 289);
  ctx.stroke();

  for (const x of [337, 463]) {
    const blush = ctx.createRadialGradient(x, 270, 2, x, 270, 20);
    blush.addColorStop(0, 'rgba(244,154,193,.32)');
    blush.addColorStop(1, 'rgba(244,154,193,0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(x, 270, 20, 0, Math.PI * 2);
    ctx.fill();
  }
  if (customer.id === 'sol') {
    ctx.fillStyle = 'rgba(140,82,65,.35)';
    for (const [x, y] of [[345, 267], [355, 273], [365, 267], [435, 267], [445, 273], [455, 267]]) {
      circle(ctx, x, y, 1.2, 'rgba(140,82,65,.35)');
    }
  }
}

const CAP_OUTLINE = makeOutline({ x: 292, y: 215 }, [
  [{ x: 275, y: 145 }, { x: 300, y: 88 }, { x: 360, y: 78 }],
  [{ x: 425, y: 62 }, { x: 495, y: 92 }, { x: 510, y: 160 }],
  [{ x: 520, y: 190 }, { x: 510, y: 220 }, { x: 496, y: 235 }],
  [{ x: 478, y: 190 }, { x: 450, y: 163 }, { x: 418, y: 158 }],
  [{ x: 382, y: 151 }, { x: 350, y: 174 }, { x: 326, y: 207 }],
  [{ x: 316, y: 222 }, { x: 304, y: 228 }, { x: 292, y: 215 }],
]);

function capLockAt(index: number): Lock {
  const t = (index / (STRAND_COUNT - 1)) * 2 - 1;
  return {
    ox: 400 + t * 65,
    oy: 92 + Math.abs(t) * 12,
    c1x: 400 + t * 85,
    c1y: 110,
    c2x: 400 + t * 105,
    c2y: 145,
    ex: 400 + t * 110,
    ey: 174 + Math.abs(t) * 38,
    width: 38,
  };
}

const CAP_LOCKS = Array.from({ length: STRAND_COUNT }, (_, index) => capLockAt(index));

function capPath(ctx: CanvasRenderingContext2D): void {
  traceOutline(ctx, CAP_OUTLINE);
}

function drawHairCap(ctx: CanvasRenderingContext2D, hair: HairState): void {
  const base = hair.colour;
  const cap = ctx.createLinearGradient(320, 80, 480, 230);
  cap.addColorStop(0, shade(base, 0.2));
  cap.addColorStop(0.5, base);
  cap.addColorStop(1, shade(base, -0.18));
  ctx.fillStyle = cap;
  capPath(ctx);
  ctx.fill();

  // Each top section uses its lock's colour, so dyeing the crown is local too.
  ctx.save();
  capPath(ctx);
  ctx.clip();
  ctx.lineCap = 'round';
  for (let index = 0; index < STRAND_COUNT; index++) {
    const lock = CAP_LOCKS[index];
    const colour = hair.colours[index] ?? hair.colour;
    const gradient = ctx.createLinearGradient(lock.ox, lock.oy, lock.ex, lock.ey);
    gradient.addColorStop(0, shade(colour, 0.16));
    gradient.addColorStop(1, colour);
    ctx.strokeStyle = gradient;
    ctx.lineWidth = lock.width;
    traceLock(ctx, lock);
    ctx.stroke();
    ctx.strokeStyle = shade(colour, 0.38);
    ctx.globalAlpha = hair.brushed || hair.wet ? 0.42 : 0.22;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lock.ox - 4, lock.oy + 5);
    ctx.bezierCurveTo(lock.c1x - 4, lock.c1y, lock.c2x - 4, lock.c2y, lock.ex - 4, lock.ey - 5);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  capPath(ctx);
  ctx.strokeStyle = shade(base, -0.28);
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Fine side-swept strands sit inside the cap rather than forming a headband.
  ctx.strokeStyle = shade(base, 0.34);
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(350, 125);
  ctx.quadraticCurveTo(330, 155, 325, 190);
  ctx.moveTo(415, 115);
  ctx.quadraticCurveTo(390, 145, 380, 175);
  ctx.moveTo(455, 125);
  ctx.quadraticCurveTo(475, 155, 480, 190);
  ctx.stroke();
  ctx.globalAlpha = hair.brushed || hair.wet ? 0.5 : 0.24;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(335, 145);
  ctx.quadraticCurveTo(400, 105, 465, 145);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (hair.wet) {
    ctx.fillStyle = '#b9e4f2';
    for (const [x, y] of [[315, 260], [485, 285], [340, 335]]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 10);
      ctx.quadraticCurveTo(x - 9, y + 5, x, y + 12);
      ctx.quadraticCurveTo(x + 9, y + 5, x, y - 10);
      ctx.fill();
    }
  }
}

function drawScissors(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, rotation: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(103,75,99,.18)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 4;
  const metal = ctx.createLinearGradient(-50, -60, 50, 40);
  metal.addColorStop(0, '#f4f4f8');
  metal.addColorStop(0.5, '#b9c2d0');
  metal.addColorStop(1, '#f8f8fb');
  ctx.fillStyle = metal;
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-5, 0);
  ctx.lineTo(-48, -60);
  ctx.lineTo(-28, -52);
  ctx.lineTo(5, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(5, 0);
  ctx.lineTo(48, -60);
  ctx.lineTo(28, -52);
  ctx.lineTo(-5, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(-30, 30);
  ctx.moveTo(4, 4);
  ctx.lineTo(30, 30);
  ctx.stroke();
  ctx.strokeStyle = '#b7a4ed';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.ellipse(-30, 30, 18, 25, -0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(30, 30, 18, 25, 0.35, 0, Math.PI * 2);
  ctx.stroke();
  circle(ctx, 0, 0, 6, '#f4f4f8');
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBrush(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, rotation: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(103,75,99,.16)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 4;
  const handle = ctx.createLinearGradient(-60, -20, 60, 30);
  handle.addColorStop(0, '#d2f0e2');
  handle.addColorStop(1, '#8fcbb5');
  ctx.fillStyle = handle;
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-60, 15);
  ctx.quadraticCurveTo(-25, -25, 35, -20);
  ctx.quadraticCurveTo(70, -15, 62, 18);
  ctx.quadraticCurveTo(20, 45, -60, 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#5c4a4a';
  ctx.beginPath();
  ctx.ellipse(20, -20, 40, 16, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3f3438';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let index = -5; index <= 5; index++) {
    const bx = 20 + index * 7;
    ctx.beginPath();
    ctx.moveTo(bx, -25);
    ctx.lineTo(bx + index * 1.5, -50 - Math.abs(index) * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#f7e5ef';
  circle(ctx, -38, 17, 4, '#f7e5ef');
  ctx.restore();
}

function drawTable(ctx: CanvasRenderingContext2D): void {
  const top = ctx.createLinearGradient(0, 505, 0, 600);
  top.addColorStop(0, '#fff4e8');
  top.addColorStop(1, '#f2d4df');
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(0, 530);
  ctx.quadraticCurveTo(400, 495, 800, 530);
  ctx.lineTo(800, 600);
  ctx.lineTo(0, 600);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d49ab5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 530);
  ctx.quadraticCurveTo(400, 495, 800, 530);
  ctx.stroke();
  ctx.fillStyle = '#a9dfd2';
  ctx.fillRect(0, 565, 800, 35);
  ctx.strokeStyle = '#8fcbb5';
  ctx.lineWidth = 2;
  for (const x of [45, 285, 525]) {
    roundedRect(ctx, x, 570, 190, 25, 6);
    ctx.stroke();
    circle(ctx, x + 95, 582, 4, '#d5a85f');
  }
  drawBottle(ctx, 105, 548, 0.62, '#f49ac1');
  drawScissors(ctx, 555, 552, 0.88, -0.25);
  drawBrush(ctx, 685, 548, 0.85, 0.18);
}

function drawWashStation(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = '#8c9fb5';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(610, 330);
  ctx.lineTo(610, 260);
  ctx.quadraticCurveTo(610, 225, 565, 225);
  ctx.lineTo(535, 225);
  ctx.stroke();
  ctx.strokeStyle = '#b9e4f2';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(535, 235);
  ctx.quadraticCurveTo(510, 300, 530, 365);
  ctx.stroke();
  const basin = ctx.createLinearGradient(0, 480, 0, 590);
  basin.addColorStop(0, '#f4fcfc');
  basin.addColorStop(1, '#b9e4f2');
  ctx.fillStyle = basin;
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(400, 535, 245, 60, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#b9e4f2';
  ctx.beginPath();
  ctx.ellipse(400, 525, 205, 38, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [x, y, r] of [[300, 450, 13], [500, 420, 10], [550, 480, 15], [260, 500, 9]] as const) {
    circle(ctx, x, y, r, '#ffffff');
    ctx.strokeStyle = '#b9e4f2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#fffaf4';
  roundedRect(ctx, 55, 520, 130, 65, 12);
  ctx.fill();
  ctx.strokeStyle = '#d49ab5';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawBottle(ctx, 90, 520, 0.5, '#a9dfd2');
  drawBottle(ctx, 140, 520, 0.5, '#f49ac1');
}

function drawDryStation(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#fffaf4';
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(285, 390);
  ctx.quadraticCurveTo(400, 350, 515, 390);
  ctx.lineTo(550, 535);
  ctx.quadraticCurveTo(400, 575, 250, 535);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#d8c9f2';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(290, 430);
  ctx.quadraticCurveTo(400, 395, 510, 430);
  ctx.stroke();
  const dryer = ctx.createLinearGradient(625, 300, 730, 445);
  dryer.addColorStop(0, '#f4f4f8');
  dryer.addColorStop(1, '#c9c9d8');
  ctx.fillStyle = dryer;
  ctx.strokeStyle = SOFT_INK;
  ctx.lineWidth = 3;
  roundedRect(ctx, 625, 300, 105, 145, 35);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f4b6ce';
  roundedRect(ctx, 590, 330, 55, 65, 18);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#b9e4f2';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let index = 0; index < 3; index++) {
    ctx.beginPath();
    ctx.moveTo(580 - index * 8, 345 + index * 22);
    ctx.quadraticCurveTo(530 - index * 12, 330 + index * 25, 500 - index * 8, 350 + index * 25);
    ctx.stroke();
  }
  ctx.strokeStyle = '#8c9fb5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(730, 420);
  ctx.bezierCurveTo(790, 450, 760, 520, 800, 540);
  ctx.stroke();
}

/** Small painted previews for the style machine cards. */
export function drawStylePreview(canvas: HTMLCanvasElement, style: HairStyle): void {
  canvas.width = 192;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, 96, 72);
  ctx.fillStyle = '#fff0f7';
  roundedRect(ctx, 1, 1, 94, 70, 10);
  ctx.fill();
  const hairColour = style === 'curls' ? '#302528' : style === 'pixie' ? '#b86b3f' : '#5d3b32';
  ctx.fillStyle = '#b7a4ed';
  ctx.beginPath();
  ctx.moveTo(20, 72);
  ctx.quadraticCurveTo(48, 48, 76, 72);
  ctx.closePath();
  ctx.fill();
  if (style !== 'pixie') {
    ctx.strokeStyle = hairColour;
    ctx.lineCap = 'round';
    ctx.lineWidth = style === 'curls' ? 8 : 7;
    for (const side of [-1, 1]) {
      const length = style === 'long' ? 31 : style === 'bob' ? 22 : 27;
      ctx.beginPath();
      ctx.moveTo(48 + side * 14, 18);
      ctx.quadraticCurveTo(48 + side * 28, 30, 48 + side * 22, 25 + length);
      ctx.stroke();
      if (style === 'curls') circle(ctx, 48 + side * 22, 25 + length, 5, hairColour);
    }
  }
  ctx.fillStyle = '#edbd98';
  ctx.beginPath();
  ctx.ellipse(48, 34, 17, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = hairColour;
  ctx.beginPath();
  if (style === 'pixie') {
    ctx.ellipse(48, 20, 20, 13, 0, Math.PI, 0);
  } else {
    ctx.ellipse(48, 20, 20, 14, 0, Math.PI, 0);
  }
  ctx.fill();
  circle(ctx, 41, 34, 1.8, INK);
  circle(ctx, 55, 34, 1.8, INK);
  ctx.strokeStyle = '#b56f82';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(48, 39, 5, 0.2, Math.PI - 0.2);
  ctx.stroke();
}

/** Small tool pictures for the table buttons. */
export function drawToolIcon(canvas: HTMLCanvasElement, tool: Tool): void {
  canvas.width = 96;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, 96, 64);
  if (tool === 'brush') drawBrush(ctx, 48, 35, 0.55, -0.15);
  else if (tool === 'scissors') drawScissors(ctx, 48, 35, 0.48, -0.2);
  else drawBottle(ctx, 48, 36, 0.65, '#f49ac1');
}

/** Draw on demand: there is no animation loop while the salon is still. */
export class SalonRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly background: HTMLCanvasElement;
  private readonly observer: ResizeObserver | null = null;
  private customer: Customer | null = null;
  private hair: HairState | null = null;
  private station: Station = 'chair';
  private frame: number | null = null;
  private hitRadius = 22;
  private highlight: HairPart | null = null;
  private highlightColour = '#f49ac1';
  private highlightTool: Tool = 'dye';

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Hair Hut needs a 2D canvas');
    this.ctx = context;
    this.background = h('canvas');
    this.background.width = LOGICAL_WIDTH;
    this.background.height = LOGICAL_HEIGHT;
    const backgroundContext = this.background.getContext('2d');
    if (!backgroundContext) throw new Error('Hair Hut could not paint its salon background');
    drawBackground(backgroundContext);
    drawChair(backgroundContext);
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.schedulePaint());
      this.observer.observe(canvas);
    }
  }

  destroy(): void {
    this.observer?.disconnect();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  render(customer: Customer, hair: HairState, station: Station): void {
    this.customer = customer;
    this.hair = hair;
    this.station = station;
    this.schedulePaint();
  }

  /** Show the active tool/colour on the locks affected under the finger. */
  setHighlight(point: ScenePoint | null, colour: string, tool: Tool = 'dye'): void {
    this.highlight = point ? this.hairPartAt(point) : null;
    this.highlightColour = colour;
    this.highlightTool = tool;
    this.schedulePaint();
  }

  toScene(event: PointerEvent): ScenePoint {
    const rect = this.canvas.getBoundingClientRect();
    this.hitRadius = 22 * LOGICAL_WIDTH / Math.max(1, rect.width);
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * LOGICAL_WIDTH,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * LOGICAL_HEIGHT,
    };
  }

  isHairPoint(point: ScenePoint): boolean {
    return this.hairPartAt(point) !== null;
  }

  hairPartAt(point: ScenePoint): HairPart | null {
    const hair = this.hair;
    if (!hair || point.x < 250 || point.x > 550 || point.y < 65 || point.y > 540) return null;
    const cap = pointInOutline(point, CAP_OUTLINE);
    const onEar = Math.hypot(point.x - 304, point.y - 230) <= 21
      || Math.hypot(point.x - 496, point.y - 230) <= 21;
    if (!cap && (pointInOutline(point, FACE_OUTLINE) || onEar)) return null;
    if (!cap && point.y > 315 && point.y < 385 && Math.abs(point.x - 400) < 45) return null;
    const locks = cap ? CAP_LOCKS : locksFor(hair);
    let best = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < STRAND_COUNT; index++) {
      const distance = distanceToLock(point, locks[index]);
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    }
    if (cap) return { index: best, cap: true };
    // Keep a 22 CSS-pixel finger radius at every canvas size.
    return bestDistance <= this.hitRadius ? { index: best, cap: false } : null;
  }

  private schedulePaint(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.resize();
    });
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.hitRadius = 22 * LOGICAL_WIDTH / width;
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
    ctx.drawImage(this.background, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawBody(ctx, this.customer);
    drawHairBack(ctx, this.hair);
    drawFace(ctx, this.customer);
    drawHairCap(ctx, this.hair);
    if (this.highlight && this.highlightTool !== 'brush') {
      const { index } = this.highlight;
      const first = Math.max(0, index - 1);
      const last = Math.min(STRAND_COUNT - 1, index + 1);
      const drawFootprint = (locks: readonly Lock[]): void => {
        for (let at = first; at <= last; at++) {
          traceLock(ctx, locks[at]);
          ctx.stroke();
        }
      };
      ctx.save();
      ctx.strokeStyle = this.highlightColour;
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.65;
      ctx.setLineDash([10, 8]);
      if (this.highlightTool === 'dye') {
        // A lock colour affects both its crown section and its length.
        drawFootprint(CAP_LOCKS);
        drawFootprint(locksFor(this.hair));
      } else {
        // Scissors change lengths, not the crown geometry.
        drawFootprint(locksFor(this.hair));
      }
      ctx.restore();
    }
    if (this.station === 'chair') drawTable(ctx);
    if (this.station === 'wash') drawWashStation(ctx);
    if (this.station === 'dry') drawDryStation(ctx);
  }
}
