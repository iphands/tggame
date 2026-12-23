/** Runner's own textures: boxes, the gate, the finish line and the wall that chases you. The rest is shared. */
import Phaser from 'phaser';
import { canvas } from '@tggame/base/platformer/art/color';
import { addTexture } from '@tggame/base/platformer/art/sprites';

export { FIGHTER_H, FIGHTER_W, FRAMES, fighterTexture, makeCommonTextures } from '@tggame/base/platformer/art/sprites';

/** Course furniture. Call once at boot, after `makeCommonTextures`. */
export function makeCourseTextures(scene: Phaser.Scene): void {
  addTexture(scene, 'box', 48, 48, (ctx) => drawBox(ctx, 48, false, WOOD));
  addTexture(scene, 'box-cracked', 48, 48, (ctx) => drawBox(ctx, 48, true, WOOD));
  addTexture(scene, 'box-arms', 48, 48, (ctx) => drawBox(ctx, 48, false, BLUE));
  addTexture(scene, 'box-arms-cracked', 48, 48, (ctx) => drawBox(ctx, 48, true, BLUE));
  addTexture(scene, 'gate', 96, 96, (ctx) => drawGate(ctx, 96));

  // finish line: a checkered strip (tiled vertically)
  addTexture(scene, 'checker', 24, 24, (ctx) => {
    ctx.fillStyle = '#f5f6fa';
    ctx.fillRect(0, 0, 24, 24);
    ctx.fillStyle = '#14111c';
    ctx.fillRect(0, 0, 12, 12);
    ctx.fillRect(12, 12, 12, 12);
  });

  addTexture(scene, 'finish', FINISH_W, FINISH_H, (ctx) => drawFinish(ctx, FINISH_W, FINISH_H));
  addTexture(scene, 'flames', 128, 256, (ctx) => drawFlames(ctx, 128, 256));

  // the left edge of the screen: a hot danger glow fading to the right
  addTexture(scene, 'killwall', 96, 8, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 96, 0);
    g.addColorStop(0, 'rgba(255,60,90,0.85)');
    g.addColorStop(0.25, 'rgba(255,90,60,0.4)');
    g.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 8);
  });
}

/** The finish arch is this big, and stands with its middle on the line and its feet on the floor. */
export const FINISH_W = 340;
export const FINISH_H = 340;

/** Two posts, a checkered banner across them and bunting under it. The line itself is the checkered strip. */
function drawFinish(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const post = 14;
  for (const x of [12, w - 12 - post]) {
    const g = ctx.createLinearGradient(x, 0, x + post, 0);
    g.addColorStop(0, '#fff0b8');
    g.addColorStop(0.45, '#f0b53c');
    g.addColorStop(1, '#93581c');
    ctx.fillStyle = '#14111c';
    ctx.fillRect(x - 2, 20, post + 4, h - 20);
    ctx.fillStyle = g;
    ctx.fillRect(x, 22, post, h - 24);
    ctx.fillStyle = '#14111c';
    ctx.fillRect(x - 7, h - 12, post + 14, 12);
    ctx.fillStyle = '#5d6480';
    ctx.fillRect(x - 5, h - 10, post + 10, 8);
    ctx.fillStyle = '#14111c';
    ctx.beginPath();
    ctx.arc(x + post / 2, 15, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(x + post / 2, 15, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(x + 3, 9, 4, 4);
  }
  // the banner: checks top and bottom, the word goes between them
  const x0 = 28;
  const bw = w - 56;
  ctx.fillStyle = '#14111c';
  ctx.fillRect(x0 - 2, 22, bw + 4, 66);
  ctx.fillStyle = '#3b1f6b';
  ctx.fillRect(x0, 24, bw, 62);
  const check = 7;
  for (let row = 0; row < 2; row++) {
    for (let x = 0, i = 0; x < bw; x += check, i++) {
      ctx.fillStyle = (i + row) % 2 ? '#14111c' : '#f5f6fa';
      const cw = Math.min(check, bw - x);
      ctx.fillRect(x0 + x, 24 + row * check, cw, check);
      ctx.fillRect(x0 + x, 72 + row * check, cw, check);
    }
  }
  // bunting, in two swags
  const flags = ['#ff5d5d', '#ffd23f', '#3ddc84', '#4da3ff', '#ff6bcb'];
  const swag = bw / 2;
  for (let s = 0; s < 2; s++) {
    const at = (t: number): [number, number] => [x0 + swag * (s + t), 92 + Math.sin(t * Math.PI) * 26];
    ctx.strokeStyle = '#f5f6fa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let t = 0; t <= 1.001; t += 0.1) ctx.lineTo(...at(t));
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const [ax, ay] = at((i + 0.15) / 6);
      const [bx, by] = at((i + 0.85) / 6);
      ctx.fillStyle = flags[(i + s) % flags.length];
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo((ax + bx) / 2, (ay + by) / 2 + 20);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(12,4,30,0.18)';
      ctx.beginPath();
      ctx.moveTo((ax + bx) / 2, (ay + by) / 2);
      ctx.lineTo(bx, by);
      ctx.lineTo((ax + bx) / 2, (ay + by) / 2 + 20);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** Fire along a straight left edge, its outline a few waves deep. Tiles from top to bottom. */
function drawFlames(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const turn = (Math.PI * 2) / h;
  for (const [reach, seed, color] of [[1, 0, '255,60,60'], [0.72, 2.1, '255,120,50'], [0.44, 4.4, '255,215,120']] as const) {
    const g = ctx.createLinearGradient(0, 0, w * reach, 0);
    g.addColorStop(0, `rgba(${color},0.62)`);
    g.addColorStop(0.5, `rgba(${color},0.3)`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let y = 0; y <= h; y += 2) {
      const lick = 0.5 + 0.24 * Math.sin(y * turn * 3 + seed) + 0.16 * Math.sin(y * turn * 7 + seed * 2.3) + 0.1 * Math.sin(y * turn * 13 + seed * 4);
      ctx.lineTo(w * reach * Math.max(0.12, lick), y);
    }
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  }
}

type BoxPalette = { edge: string; face: [string, string]; plank: [string, string]; frame: string; nail: string; crack: string };
const WOOD: BoxPalette = { edge: '#3a2210', face: ['#c08a4a', '#a8703c'], plank: ['#a8733a', '#8f5c30'], frame: '#7a4a22', nail: '#e8d2a8', crack: '#2a1608' };
/** Weapon boxes: break one and everyone gets the same weapon. */
const BLUE: BoxPalette = { edge: '#0c1c44', face: ['#3d8bff', '#2f6fd6'], plank: ['#2f74e0', '#255bb5'], frame: '#1b4396', nail: '#cfe6ff', crack: '#081230' };

/** A crate: shoot it. `cracked` once it has taken damage. Blue ones are weapon boxes (marked with a star). */
function drawBox(ctx: CanvasRenderingContext2D, s: number, cracked: boolean, pal: BoxPalette): void {
  ctx.fillStyle = pal.edge;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = pal.face[cracked ? 1 : 0];
  ctx.fillRect(2, 2, s - 4, s - 4);
  // planks
  ctx.fillStyle = pal.plank[cracked ? 1 : 0];
  for (let y = 2; y < s - 2; y += 11) ctx.fillRect(2, y + 9, s - 4, 2);
  // frame
  ctx.fillStyle = pal.frame;
  ctx.fillRect(2, 2, s - 4, 6);
  ctx.fillRect(2, s - 8, s - 4, 6);
  ctx.fillRect(2, 2, 6, s - 4);
  ctx.fillRect(s - 8, 2, 6, s - 4);
  // cross brace
  ctx.strokeStyle = pal.frame;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.lineTo(s - 8, s - 8);
  ctx.stroke();
  // highlights and nails
  ctx.fillStyle = 'rgba(255,230,180,0.35)';
  ctx.fillRect(2, 2, s - 4, 2);
  ctx.fillRect(2, 2, 2, s - 4);
  ctx.fillStyle = pal.nail;
  for (const [x, y] of [[4, 4], [s - 7, 4], [4, s - 7], [s - 7, s - 7]]) ctx.fillRect(x, y, 3, 3);
  if (pal === BLUE) {
    // a white star in the middle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? s * 0.11 : s * 0.25;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  }
  if (cracked) {
    ctx.strokeStyle = pal.crack;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s * 0.3, 3);
    ctx.lineTo(s * 0.42, s * 0.3);
    ctx.lineTo(s * 0.3, s * 0.5);
    ctx.lineTo(s * 0.5, s * 0.72);
    ctx.lineTo(s * 0.44, s - 3);
    ctx.moveTo(s * 0.42, s * 0.3);
    ctx.lineTo(s * 0.7, s * 0.4);
    ctx.lineTo(s - 4, s * 0.3);
    ctx.stroke();
  }
}

/** One tile of a co-op gate: riveted shutter with hazard stripes. */
function drawGate(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.fillStyle = '#14111c';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#4a4f66';
  ctx.fillRect(3, 0, s - 6, s);
  // shutter slats
  for (let y = 0; y < s; y += 16) {
    ctx.fillStyle = '#5f6580';
    ctx.fillRect(3, y, s - 6, 3);
    ctx.fillStyle = '#353a4e';
    ctx.fillRect(3, y + 13, s - 6, 3);
  }
  // hazard band
  ctx.save();
  ctx.beginPath();
  ctx.rect(3, s / 2 - 12, s - 6, 24);
  ctx.clip();
  ctx.fillStyle = '#ffc23d';
  ctx.fillRect(0, s / 2 - 12, s, 24);
  ctx.fillStyle = '#14111c';
  for (let x = -s; x < s * 2; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, s / 2 + 12);
    ctx.lineTo(x + 12, s / 2 + 12);
    ctx.lineTo(x + 36, s / 2 - 12);
    ctx.lineTo(x + 24, s / 2 - 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // rivets
  ctx.fillStyle = '#c9cee0';
  for (const y of [8, s - 11]) for (const x of [8, s - 11]) ctx.fillRect(x, y, 3, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(3, 0, 3, s);
}

/** Texture for a permanent steel block of the given size (cached). Jump it: it never breaks. */
export function blockTexture(scene: Phaser.Scene, w: number, h: number): string {
  const key = `block-${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#14111c';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#8189a6');
  g.addColorStop(1, '#4a5069');
  ctx.fillStyle = g;
  ctx.fillRect(2, 2, w - 4, h - 4);
  // panel seams every 48 px
  ctx.fillStyle = 'rgba(20,17,28,0.55)';
  for (let x = 48; x < w; x += 48) ctx.fillRect(x - 1, 2, 2, h - 4);
  for (let y = 48; y < h; y += 48) ctx.fillRect(2, y - 1, w - 4, 2);
  // bevel
  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  ctx.fillRect(2, 2, w - 4, 3);
  ctx.fillRect(2, 2, 3, h - 4);
  ctx.fillStyle = 'rgba(10,6,24,0.4)';
  ctx.fillRect(2, h - 5, w - 4, 3);
  ctx.fillRect(w - 5, 2, 3, h - 4);
  // bolts in every panel corner
  ctx.fillStyle = '#d7dbe8';
  for (let x = 0; x < w; x += 48) {
    for (let y = 0; y < h; y += 48) {
      const pw = Math.min(48, w - x);
      const ph = Math.min(48, h - y);
      for (const [bx, by] of [[8, 8], [pw - 11, 8], [8, ph - 11], [pw - 11, ph - 11]]) ctx.fillRect(x + bx, y + by, 3, 3);
    }
  }
  scene.textures.addCanvas(key, c);
  return key;
}
