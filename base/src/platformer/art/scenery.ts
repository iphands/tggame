/**
 * The platformers' scenery that is more than a flat shape: lit mountains, soft clouds, the strips
 * that stand between the backdrop and the platforms, and the silhouettes at the arena's corners.
 * All of it is painted once onto canvases by `themes.ts`; nothing here runs in a frame.
 */
import { mulberry32, rgba } from './color.js';

type Ctx = CanvasRenderingContext2D;
type Rand = () => number;

function vfill(ctx: Ctx, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function poly(ctx: Ctx, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

export type RidgeLook = {
  /** Which side the light is on: -1 left, 1 right, 0 none. */
  sun?: number;
  /** The colour its lit faces take. */
  lit?: string;
  /** The air at its foot. */
  haze?: string;
  /** Snow on its tops. */
  cap?: string;
};

/** A row of mountains: faces lit from one side, tops capped, feet in haze. */
export function ridge(ctx: Ctx, rand: Rand, baseY: number, amp: number, step: number, color: string, jag: number, w: number, h: number, look: RidgeLook = {}): void {
  const pts: [number, number][] = [];
  let y = baseY - rand() * amp;
  for (let x = 0; x <= w + step; x += step) {
    y = Math.max(baseY - amp, Math.min(baseY, y + (rand() - 0.5) * amp * jag * 2));
    pts.push([x, y]);
  }
  const outline = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const [x, py] of pts) ctx.lineTo(x, py);
    ctx.lineTo(w, h);
    ctx.closePath();
  };
  ctx.fillStyle = color;
  outline();
  ctx.fill();
  ctx.save();
  outline();
  ctx.clip();
  const { sun = 0, lit = '#ffffff', haze, cap } = look;
  if (sun) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      // a face that falls away to the right looks right
      const faces = Math.sign(y1 - y0) === sun;
      const steep = Math.min(1, Math.abs(y1 - y0) / (step * 0.6));
      const top = Math.min(y0, y1);
      const deep = amp * 0.75;
      ctx.fillStyle = vfill(ctx, top, top + deep, [[0, faces ? rgba(lit, 0.34 * steep) : `rgba(8,10,40,${0.24 * steep})`], [1, 'rgba(0,0,0,0)']]);
      poly(ctx, [[x0, y0], [x1, y1], [x1 - sun * step * 0.35, y1 + deep], [x0 - sun * step * 0.35, y0 + deep]]);
    }
  }
  if (cap) {
    for (let i = 1; i + 1 < pts.length; i++) {
      const [x, py] = pts[i];
      if (pts[i - 1][1] <= py || pts[i + 1][1] <= py) continue;
      const k = 0.42;
      const lx = x + (pts[i - 1][0] - x) * k;
      const ly = py + (pts[i - 1][1] - py) * k;
      const rx = x + (pts[i + 1][0] - x) * k;
      const ry = py + (pts[i + 1][1] - py) * k;
      const low = Math.max(ly, ry);
      ctx.fillStyle = cap;
      poly(ctx, [[x, py - 1], [rx, ry], [x + (rx - x) * 0.55, (py + low) / 2 + 3], [x + (rx - x) * 0.2, low + 5], [x + (lx - x) * 0.35, (py + low) / 2 + 2], [x + (lx - x) * 0.65, low + 3], [lx, ly]]);
    }
  }
  if (haze) {
    ctx.fillStyle = vfill(ctx, baseY - amp * 0.55, Math.min(h, baseY + 70), [[0, rgba(haze, 0)], [1, rgba(haze, 0.8)]]);
    ctx.fillRect(0, baseY - amp * 0.55, w, h);
  }
  ctx.restore();
}

/** A cloud: one shape, light on top and shaded towards its foot. */
export function cloud(ctx: Ctx, x: number, y: number, s: number, color: string, shadow: string): void {
  const blobs: [number, number, number][] = [[0, 0, 1], [0.9, -0.35, 0.85], [1.8, 0, 0.95], [0.9, 0.25, 1], [-0.8, 0.15, 0.7], [2.6, 0.2, 0.65]];
  const heap = (dx: number, dy: number, k: number): void => {
    ctx.beginPath();
    for (const [bx, by, r] of blobs) {
      const cx = x + (bx + dx) * s;
      const cy = y + (by + dy) * s;
      ctx.moveTo(cx + r * k * s, cy);
      ctx.arc(cx, cy, r * k * s, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  ctx.fillStyle = shadow;
  heap(0, 0.18, 1);
  ctx.fillStyle = vfill(ctx, y - s * 0.4, y + s * 1.3, [[0, color], [1, shadow]]);
  heap(0, 0, 1);
  // the lumps nearest the light
  ctx.fillStyle = color;
  heap(-0.08, -0.14, 0.78);
}

/** Takes the foot of a strip away softly, so it stands in the air of the backdrop. */
function fadeFoot(ctx: Ctx, w: number, y0: number, y1: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = vfill(ctx, y0, y1, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,1)']]);
  ctx.fillRect(0, y0, w, y1 - y0 + 2);
  ctx.restore();
}

// ---------------------------------------------------------------- the strips between far and near

/** Islands with a tree or two and a thread of water falling off. */
export function isles(ctx: Ctx, w: number): void {
  const rand = mulberry32(17);
  for (let i = 0; i < 5; i++) {
    const x = ((i + 0.5) / 5) * w + (rand() - 0.5) * 90;
    const y = 90 + rand() * 170;
    const s = 38 + rand() * 34;
    ctx.fillStyle = vfill(ctx, y, y + s * 1.2, [[0, '#8fa6bd'], [1, '#a9c9e6']]);
    poly(ctx, [[x - s, y], [x + s, y], [x + s * 0.62, y + s * 0.42], [x + s * 0.3, y + s * 0.6], [x + s * 0.08, y + s * 1.15], [x - s * 0.22, y + s * 0.7], [x - s * 0.66, y + s * 0.36]]);
    ctx.fillStyle = 'rgba(90,120,160,0.28)';
    poly(ctx, [[x - s, y], [x - s * 0.1, y], [x + s * 0.08, y + s * 1.15], [x - s * 0.22, y + s * 0.7], [x - s * 0.66, y + s * 0.36]]);
    if (i % 2) {
      const fx = x + s * 0.72;
      ctx.fillStyle = vfill(ctx, y, y + s * 1.9, [[0, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']]);
      ctx.fillRect(fx, y, 5, s * 1.9);
    }
    for (let t = 0; t < 2 + (i % 2); t++) {
      const tx = x + (rand() - 0.6) * s * 1.1;
      const r = 9 + rand() * 9;
      ctx.fillStyle = '#7d8fa3';
      ctx.fillRect(tx - 2, y - r * 1.5, 4, r * 1.5);
      ctx.fillStyle = '#79b796';
      ctx.beginPath();
      ctx.arc(tx, y - r * 1.8, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9cd3a8';
      ctx.beginPath();
      ctx.arc(tx + r * 0.25, y - r * 2, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#7fc391';
    ctx.fillRect(x - s, y - 4, s * 2, 7);
    ctx.fillStyle = '#aee3ae';
    ctx.fillRect(x - s, y - 4, s * 2, 2);
  }
}

function pine(ctx: Ctx, x: number, y: number, s: number, body: string, snow: string): void {
  ctx.fillStyle = body;
  ctx.fillRect(x - s * 0.05, y - s * 0.2, s * 0.1, s * 0.25);
  for (const [k, r] of [[0.12, 0.34], [0.38, 0.27], [0.62, 0.19]]) {
    ctx.fillStyle = body;
    poly(ctx, [[x - s * r, y - s * k], [x, y - s * (k + 0.42)], [x + s * r, y - s * k]]);
    ctx.fillStyle = snow;
    poly(ctx, [[x - s * r * 0.95, y - s * k - 1], [x, y - s * (k + 0.42)], [x + s * r * 0.15, y - s * (k + 0.24)], [x - s * r * 0.35, y - s * (k + 0.12)]]);
  }
}

/** A wood of snowy pines on a hill, with a lit cabin in it. */
export function pines(ctx: Ctx, w: number, h: number): void {
  const rand = mulberry32(29);
  const hill = (x: number): number => h * 0.62 + Math.sin((x / w) * Math.PI * 4) * 14;
  for (let i = 0; i < 46; i++) {
    const x = (i / 46) * w + rand() * 18;
    pine(ctx, x, hill(x) + 8, 44 + rand() * 42, i % 3 ? '#1d3563' : '#24406f', 'rgba(196,220,250,0.55)');
  }
  ctx.fillStyle = '#5b7fb4';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 20) ctx.lineTo(x, hill(x));
  ctx.lineTo(w, h);
  ctx.fill();
  const cx = w * 0.7;
  const cy = hill(cx) + 5;
  const glow = ctx.createRadialGradient(cx, cy - 10, 0, cx, cy - 10, 60);
  glow.addColorStop(0, 'rgba(255,200,110,0.6)');
  glow.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 60, cy - 70, 120, 120);
  ctx.fillStyle = '#1a2747';
  ctx.fillRect(cx - 17, cy - 19, 34, 20);
  ctx.fillStyle = '#dcebff';
  poly(ctx, [[cx - 23, cy - 18], [cx, cy - 36], [cx + 23, cy - 18]]);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(cx - 10, cy - 14, 7, 8);
  ctx.fillRect(cx + 4, cy - 14, 7, 8);
  fadeFoot(ctx, w, h * 0.68, h);
}

function palm(ctx: Ctx, x: number, y: number, s: number, lean: number, color: string, rim?: string): void {
  const tx = x + lean * s;
  const ty = y - s;
  ctx.lineCap = 'round';
  const trunk = (c: string, lw: number, dx: number): void => {
    ctx.strokeStyle = c;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x + dx, y);
    ctx.quadraticCurveTo(x + dx + lean * s * 0.2, y - s * 0.6, tx + dx, ty);
    ctx.stroke();
  };
  trunk(color, s * 0.075, 0);
  if (rim) trunk(rim, s * 0.018, s * 0.035);
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI * (0.02 + (i / 7) * 0.96);
    const len = s * (0.5 + (i % 2) * 0.09);
    const ex = tx + Math.cos(a) * len;
    const ey = ty + Math.sin(a) * len * 0.5 + len * 0.36;
    const mx = tx + Math.cos(a) * len * 0.55;
    const my = ty + Math.sin(a) * len * 0.75 - len * 0.05;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(mx, my - len * 0.13, ex, ey);
    ctx.quadraticCurveTo(mx, my + len * 0.13, tx, ty);
    ctx.fill();
    if (!rim) continue;
    ctx.strokeStyle = rim;
    ctx.lineWidth = s * 0.012;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(mx, my - len * 0.13, ex, ey);
    ctx.stroke();
  }
}

/** Old arches and columns among palms, dark against the low sun. */
export function ruins(ctx: Ctx, w: number, h: number): void {
  const rand = mulberry32(37);
  const c = '#6d3348';
  const lit = 'rgba(255,190,120,0.5)';
  const foot = h * 0.8;
  for (const [fx, n] of [[0.06, 3], [0.44, 2], [0.8, 4]] as const) {
    const x0 = fx * w;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * 46;
      const top = i === n - 1 ? foot - 48 - rand() * 20 : foot - 92;
      ctx.fillStyle = c;
      ctx.fillRect(x, top, 15, foot - top + 12);
      ctx.fillRect(x - 4, top, 23, 6);
      ctx.fillStyle = lit;
      ctx.fillRect(x + (x < w / 2 ? 13 : 0), top + 6, 2, foot - top);
    }
    ctx.fillStyle = c;
    ctx.fillRect(x0 - 7, foot - 104, (n - 2) * 46 + 29, 13);
    ctx.fillStyle = lit;
    ctx.fillRect(x0 - 7, foot - 104, (n - 2) * 46 + 29, 2);
  }
  for (let i = 0; i < 9; i++) palm(ctx, (i / 9) * w + rand() * 80, foot + 8, 54 + rand() * 40, (rand() - 0.5) * 0.4, '#5d2b42');
  ctx.fillStyle = '#8f4a45';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 20) ctx.lineTo(x, foot + Math.sin((x / w) * Math.PI * 6) * 8);
  ctx.lineTo(w, h);
  ctx.fill();
  fadeFoot(ctx, w, foot + 8, h);
}

/** Furnaces, stacks and pipes, with fire behind their grates. */
export function works(ctx: Ctx, w: number, h: number): void {
  const rand = mulberry32(43);
  const iron = '#2b1416';
  for (let i = 0; i < 9; i++) {
    const x = (i / 9) * w + rand() * 40;
    const bw = 66 + rand() * 56;
    const top = h * 0.3 + rand() * h * 0.3;
    ctx.fillStyle = vfill(ctx, top, h, [[0, '#30171a'], [1, '#5a1f12']]);
    ctx.fillRect(x, top, bw, h - top);
    ctx.fillStyle = iron;
    ctx.fillRect(x + bw * 0.62, top - 54 - rand() * 40, 16, 100);
    ctx.fillRect(x - 5, top, bw + 10, 7);
    ctx.fillStyle = 'rgba(255,130,50,0.55)';
    ctx.fillRect(x - 5, top, bw + 10, 1.5);
    if (i % 3 === 2) continue;
    const gx = x + bw * 0.34;
    const gy = top + 44;
    const heat = ctx.createRadialGradient(gx, gy, 0, gx, gy, 62);
    heat.addColorStop(0, 'rgba(255,140,40,0.6)');
    heat.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = heat;
    ctx.fillRect(gx - 62, gy - 62, 124, 124);
    ctx.fillStyle = vfill(ctx, gy - 13, gy + 13, [[0, '#ff9a3d'], [1, '#ffe08a']]);
    ctx.beginPath();
    ctx.arc(gx, gy, 14, Math.PI, 0);
    ctx.lineTo(gx + 14, gy + 13);
    ctx.lineTo(gx - 14, gy + 13);
    ctx.fill();
    ctx.fillStyle = iron;
    for (let b = -9; b <= 9; b += 6) ctx.fillRect(gx + b - 1, gy - 15, 2.4, 29);
  }
  // a pipe right along, with its collars
  ctx.fillStyle = '#3a1c1c';
  ctx.fillRect(0, h * 0.72, w, 13);
  ctx.fillStyle = 'rgba(255,150,80,0.4)';
  ctx.fillRect(0, h * 0.72 + 1, w, 2);
  ctx.fillStyle = '#4b2624';
  for (let x = 30; x < w; x += 98) ctx.fillRect(x, h * 0.72 - 3, 10, 19);
  fadeFoot(ctx, w, h * 0.72, h);
}

/** A night city along the horizon, some of its windows lit. */
export function city(ctx: Ctx, w: number, h: number): void {
  const rand = mulberry32(61);
  for (const [color, tall, edge] of [['#2b0a4a', 1, 'rgba(255,79,216,0.35)'], ['#160430', 0.66, 'rgba(61,242,255,0.5)']] as const) {
    for (let x = 0; x < w; ) {
      const bw = Math.min(w - x, 24 + Math.floor(rand() * 34));
      // low in the middle, where the sun goes down
      const mid = Math.abs(x + bw / 2 - w / 2) / (w / 2);
      const bh = h * tall * (0.16 + 0.74 * Math.min(1, mid * 1.5) * (0.45 + rand() * 0.55));
      ctx.fillStyle = color;
      ctx.fillRect(x, h - bh, bw, bh);
      ctx.fillStyle = edge;
      ctx.fillRect(x, h - bh, bw, 1.5);
      if (rand() < 0.25) ctx.fillRect(x + bw / 2, h - bh - 12, 1.5, 12);
      for (let wy = h - bh + 7; wy < h - 5; wy += 8) {
        for (let wx = x + 5; wx < x + bw - 5; wx += 7) {
          if (rand() > 0.3) continue;
          ctx.fillStyle = ['rgba(255,227,110,0.75)', 'rgba(61,242,255,0.7)', 'rgba(255,122,182,0.75)'][Math.floor(rand() * 3)];
          ctx.fillRect(wx, wy, 3, 3);
        }
      }
      x += bw;
    }
  }
}

// ---------------------------------------------------------------- the corners of an arena

export const CORNER_W = 250;
export const CORNER_H = 330;

/** What stands in the lower left corner (the other side is the same picture, turned). Kept to its
 * corner and behind the platforms: nobody is ever hidden by it. */
export const CORNERS: Record<'sky' | 'frost' | 'temple' | 'forge' | 'neon', (ctx: Ctx, w: number, h: number) => void> = {
  sky(ctx, w, h) {
    ctx.fillStyle = vfill(ctx, h - 120, h, [[0, '#4d7a8c'], [1, '#84b5d0']]);
    poly(ctx, [[0, h - 118], [w * 0.4, h - 104], [w * 0.62, h - 70], [w * 0.8, h - 34], [w, h], [0, h]]);
    ctx.fillStyle = '#3f6b62';
    ctx.fillRect(34, h - 232, 17, 130);
    for (const [x, y, r] of [[42, 246, 50], [4, 218, 46], [82, 212, 38], [26, 186, 38]]) {
      ctx.fillStyle = '#3e8a6d';
      ctx.beginPath();
      ctx.arc(x, h - y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#5bab7c';
    for (const [x, y, r] of [[52, 258, 34], [10, 230, 28], [90, 220, 23]]) {
      ctx.beginPath();
      ctx.arc(x, h - y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#4f9d70';
    poly(ctx, [[0, h - 124], [w * 0.4, h - 110], [w * 0.62, h - 75], [w * 0.6, h - 66], [w * 0.38, h - 98], [0, h - 108]]);
  },
  frost(ctx, w, h) {
    pine(ctx, 118, h - 34, 170, '#142a52', 'rgba(205,226,252,0.6)');
    pine(ctx, 34, h - 40, 270, '#0f2145', 'rgba(205,226,252,0.7)');
    ctx.fillStyle = '#6f93c6';
    poly(ctx, [[0, h - 66], [w * 0.45, h - 46], [w, h], [0, h]]);
  },
  temple(ctx, w, h) {
    ctx.fillStyle = '#5a2a40';
    ctx.fillRect(26, h - 210, 44, 210);
    ctx.fillRect(14, h - 214, 68, 14);
    poly(ctx, [[18, h - 214], [74, h - 214], [66, h - 240], [44, h - 228], [30, h - 250]]);
    ctx.fillStyle = 'rgba(255,186,120,0.45)';
    ctx.fillRect(66, h - 200, 4, 200);
    ctx.fillStyle = 'rgba(30,8,34,0.3)';
    for (const x of [34, 44, 54]) ctx.fillRect(x, h - 198, 3, 198);
    palm(ctx, 124, h, 176, 0.18, '#4b2238', 'rgba(255,186,120,0.55)');
    ctx.fillStyle = '#7d3c42';
    poly(ctx, [[0, h - 44], [w * 0.5, h - 32], [w, h], [0, h]]);
  },
  forge(ctx, w, h) {
    ctx.fillStyle = '#1f0e11';
    ctx.fillRect(0, h - 300, 40, 300);
    ctx.fillRect(0, h - 176, 128, 32);
    ctx.fillRect(98, h - 176, 32, 176);
    ctx.fillStyle = '#35191b';
    for (const [x, y, bw, bh] of [[-2, 240, 46, 13], [90, 186, 48, 12], [92, 92, 44, 12], [50, 182, 12, 44]]) ctx.fillRect(x, h - y, bw, bh);
    ctx.fillStyle = 'rgba(255,120,50,0.5)';
    ctx.fillRect(38, h - 300, 2.5, 124);
    ctx.fillRect(127, h - 142, 3, 142);
    ctx.fillRect(40, h - 146, 58, 2.5);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#7a2a1a';
    ctx.beginPath();
    ctx.arc(72, h - 206, 17, 0, Math.PI * 2);
    ctx.moveTo(55, h - 206);
    ctx.lineTo(89, h - 206);
    ctx.moveTo(72, h - 223);
    ctx.lineTo(72, h - 176);
    ctx.stroke();
  },
  neon(ctx, w, h) {
    palm(ctx, 96, h, 214, 0.16, '#12042a', 'rgba(255,79,216,0.85)');
    palm(ctx, 26, h, 286, 0.12, '#0b021c', 'rgba(61,242,255,0.8)');
    void w;
  },
};
