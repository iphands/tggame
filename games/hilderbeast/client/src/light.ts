/**
 * Sight as light. Where the game used to lay a flat dark over everything out of sight, it now
 * lights the picture: a lamp where we stand, shining exactly as far as we can see (the outline is
 * the same one the dark was cut to), and moonlight on the rest of the house. The light is painted
 * small on a canvas of its own and multiplied over the picture, which is what makes its edges soft.
 * Drawing only: nothing here decides what is seen. That is still the server's `sees`.
 */
import { glow } from './art';

type Ctx = CanvasRenderingContext2D;

/** A lesser light: a pill, an open way out, a window, her ears. `rgb` as `'120,96,30'`. */
export type Glow = { x: number; y: number; r: number; rgb: string; a: number };

/** The colours of a lamp from its middle to its rim, the warmth it adds, and the light there is with no lamp at all. */
export type LampLook = { stops: [number, string][]; warm: string; ambient: string };

/** Moonlight: what the house is lit by where our own light does not reach. */
export const AMBIENT = '#232a52';
/** A Cousin's lamp: warm. */
export const COUSIN_LAMP: LampLook = {
  stops: [[0, '#fffaf0'], [0.3, '#ffe9c2'], [0.62, '#d9a57c'], [0.86, '#6a5672'], [1, AMBIENT]],
  warm: '255,176,96',
  ambient: AMBIENT,
};
/** A Beast sees by her ears, which glow green. */
export const BEAST_LAMP: LampLook = {
  stops: [[0, '#f6fff4'], [0.3, '#d6f7dc'], [0.62, '#8fbf9f'], [0.86, '#4f6278'], [1, AMBIENT]],
  warm: '150,255,190',
  ambient: AMBIENT,
};

export type LampShot = {
  /** The screen, in CSS pixels, and how many real pixels to each. */
  cw: number;
  ch: number;
  dpr: number;
  /** Set a canvas to draw in world units, `px` pixels to the CSS pixel. */
  aim: (c: Ctx, px: number) => void;
  /** The outline of everything in sight, as a path. */
  path: (c: Ctx) => void;
  /** Where the lamp is and how far it shines. */
  x: number;
  y: number;
  r: number;
  look: LampLook;
  glows: Glow[];
  /** Dust in the lamplight. Left out for those who asked for less motion. */
  motes: boolean;
  /** The warm glow over the lamp and the dust in it, clipped to the sight: the first pass to cut when the machine is struggling. */
  warm: boolean;
  /** What fraction of the screen the lamp's own canvas is painted at: a quarter normally, an eighth when struggling. */
  small: number;
  now: number;
};

/** Specks of dust, each on its own slow way round the lamp. */
const MOTES = Array.from({ length: 46 }, (_, i) => {
  const f = (k: number): number => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  return { a: f(1) * 6.28, d: 30 + f(2) * 300, s: 0.2 + f(3) * 0.5, p: f(4) * 6.28 };
});

/** How many specks there are, their colour, how strong at their brightest, and how big (world units). */
export const MOTE_COUNT = MOTES.length;
export const MOTE_RGB = '255,236,190';
export const MOTE_ALPHA = 0.5;
export const MOTE_SIZE = 1.8;

/** Speck `i` round a lamp at `(x, y)` that shines `r` far: `out` is filled with where it is and how bright (0 to 1). */
export function moteAt(i: number, now: number, x: number, y: number, r: number, out: number[]): number[] {
  const m = MOTES[i];
  const a = m.a + (now / 9000) * m.s;
  const d = m.d + Math.sin(now / 2300 + m.p) * 18;
  out[0] = x + Math.cos(a) * d;
  out[1] = y + Math.sin(a) * d * 0.8 + Math.sin(now / 1700 + m.p) * 6;
  out[2] = (0.25 + 0.75 * Math.abs(Math.sin(now / 1300 + m.p))) * Math.max(0, Math.min(1, 1.15 - d / (r * 0.8)));
  return out;
}

/** How far a lamp that shines `r` far reaches this moment: it flickers a little, unless motion is off. */
export const lampRadius = (r: number, now: number, flicker: boolean): number => r * (flicker ? 1 + 0.02 * Math.sin(now / 90) + 0.015 * Math.sin(now / 37) : 1);

/** Inside this far from its middle a lamp is all its first colour (world units). */
export const LAMP_CORE = 8;
/** The warmth a lamp adds over the picture: how far out it reaches, as a share of the lamp's own reach, and how strong. */
export const WARM_REACH = 0.72;
export const WARM_ALPHA = 0.17;

const mote = [0, 0, 0];

/** A lamp with a canvas of its own. Call it once a frame, after everything it should light has been drawn. */
export function createLamp(): (ctx: Ctx, shot: LampShot) => void {
  const canvas = document.createElement('canvas');
  const l = canvas.getContext('2d')!;
  return (ctx, s) => {
    const w = Math.ceil(s.cw * s.small);
    const h = Math.ceil(s.ch * s.small);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.globalCompositeOperation = 'source-over';
    l.fillStyle = s.look.ambient;
    l.fillRect(0, 0, w, h);
    s.aim(l, s.small);
    // the lamp flickers a little
    const r = lampRadius(s.r, s.now, s.motes);
    l.save();
    l.beginPath();
    s.path(l);
    l.clip();
    const g = l.createRadialGradient(s.x, s.y, LAMP_CORE, s.x, s.y, r);
    for (const [at, color] of s.look.stops) g.addColorStop(at, color);
    l.fillStyle = g;
    l.fillRect(s.x - r, s.y - r, r * 2, r * 2);
    l.restore();
    l.globalCompositeOperation = 'lighter';
    for (const e of s.glows) glow(l, e.x, e.y, e.r, e.rgb, e.a);

    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(canvas, 0, 0, w / s.small, h / s.small);
    // the warmth of the lamp itself, and the dust in its light — the first pass to cut when the machine is struggling
    if (s.warm) {
      s.aim(ctx, s.dpr);
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.beginPath();
      s.path(ctx);
      ctx.clip();
      glow(ctx, s.x, s.y, r * WARM_REACH, s.look.warm, WARM_ALPHA);
      if (s.motes) {
        ctx.fillStyle = `rgba(${MOTE_RGB},${MOTE_ALPHA})`;
        for (let i = 0; i < MOTE_COUNT; i++) {
          moteAt(i, s.now, s.x, s.y, s.r, mote);
          ctx.globalAlpha = mote[2];
          ctx.fillRect(mote[0], mote[1], MOTE_SIZE, MOTE_SIZE);
        }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };
}
