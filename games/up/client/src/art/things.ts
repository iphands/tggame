/** Everything on the tower that is not a cat. Things stand on 0,0; a ledge has its top left corner there. */
import { CAT, DOG, face } from '@tggame/base/client/pals';
import type { Ledge } from '../../../shared/src/tower';
import { INK, TAU, at, blob, curve, dark, ell, place, poly, rr, tube, type Box, type P, type Pen } from './pen';

type Art = { b: Box; n: number; d: (p: Pen, f: number) => void };
const flat = { flat: true } as const;

function pigeon(p: Pen, f: number, helmet = false): void {
  const n = f * 9;
  for (const x of [-6, 7]) {
    p.line([[x, -18], [x, -1]], '#ff7a59', 3.2);
    p.line([[x - 4, -1], [x + 7, -1]], '#ff7a59', 3);
  }
  p.shape(poly([-30, -30], [-50, -20], [-46, -14], [-22, -18]), '#6e7690');
  p.shape(blob([-34, -27], [-12, -46], [14, -49], [24, -32], [12, -15], [-14, -13]), '#99a3bb');
  p.shape(tube([[13, -38], [18 + n * 0.5, -58]], 19, 14), '#3fae8f');
  p.shape(ell(20 + n, -67, 12, 11), '#99a3bb');
  p.shape(poly([30 + n, -69], [43 + n, -64], [30 + n, -61]), '#ffb23d');
  p.dot(23 + n, -69, 4.6, 4.6, '#ff8b2d');
  p.dot(23.6 + n, -69, 2.2, 2.2);
  p.shape(poly([16, -46], [24, -46], [27, -28], [21, -21], [15, -28]), '#ff3f5e');
  p.shape(rr(31, -21, 25, 18, 3), '#8a5432');
  p.line(curve([[38, -21], [43, -27], [49, -21]]), '#5a3320', 2.6);
  if (helmet) {
    p.g.globalAlpha = 0.35;
    p.shape(ell(25 + n, -66, 23, 22), '#bfe9ff', flat);
    p.g.globalAlpha = 1;
    p.line([...ell(25 + n, -66, 23, 22), [48 + n, -66]], INK, 2.6);
  }
}
function sprinkler(p: Pen, f: number, on: boolean): void {
  p.shape(poly([-20, 0], [20, 0], [9, -15], [-9, -15]), '#e85a5a');
  p.shape(rr(-5, -31, 10, 18, 3), '#c9ced9');
  p.shape(rr(-17, -39, 34, 10, 5), '#ffc23d');
  if (on) for (const d of [-1, 1]) for (let i = 0; i < 5; i++) {
    const t = (i + f) / 5;
    const x = d * (17 + t * 50);
    const y = -38 - Math.sin(t * Math.PI * 0.92) * 58;
    p.shape(blob([x, y - 7], [x + 4.6, y + 1], [x, y + 6], [x - 4.6, y + 1]), '#4db4ff', { w: 1.6 });
  }
}
function duck(p: Pen, f: number, helmet: boolean): void {
  p.shape(ell(-26, -4, 7, 5), '#3b3550');
  p.shape(ell(26, -4, 7, 5), '#3b3550');
  p.shape(rr(-44, -22, 88, 18, 9), '#e6e9f0');
  p.shape(rr(-44, -13, 88, 6, 3), '#5a6078', flat);
  p.dot(33, -17, 3, 3, f < 0.5 ? '#ff4d4d' : '#7a2030');
  const y = -22 - f * 3;
  p.shape(blob([-27, y - 13], [-14, y - 18], [6, y - 14], [18, y - 20], [17, y - 3], [0, y + 1], [-17, y - 1]), '#ffd23f');
  p.shape(ell(10, y - 29, 13, 12), '#ffd23f');
  p.shape(blob([20, y - 32], [34, y - 29], [32, y - 24], [20, y - 23]), '#ff8b2d');
  p.dot(14, y - 33, 2.6, 3.2);
  p.shape(tube([[-13, y - 11], [2, y - 8]], 11, 5), '#f0b41f');
  if (helmet) {
    p.g.globalAlpha = 0.35;
    p.shape(ell(13, y - 30, 23, 21), '#bfe9ff', flat);
    p.g.globalAlpha = 1;
    p.line([...ell(13, y - 30, 23, 21), [36, y - 30]], INK, 2.6);
  } else {
    p.shape(rr(-4, y - 47, 27, 8, 4), '#5b7cff');
    p.shape(rr(1, y - 54, 16, 10, 4), '#5b7cff');
  }
}

export const THINGS = {
  // ---- in the way
  duck: { b: { x0: -52, y0: -86, x1: 52, y1: 8 }, n: 2, d: (p, f) => duck(p, f, false) },
  moonduck: { b: { x0: -52, y0: -86, x1: 52, y1: 8 }, n: 2, d: (p, f) => duck(p, f, true) },
  cucumber: { b: { x0: -50, y0: -38, x1: 50, y1: 8 }, n: 1, d(p) {
    p.shape(tube([[-34, -12], [-10, -16], [14, -15], [35, -10]], 22, 21), '#3fa34d');
    for (const [x, y] of [[-26, -15], [-14, -11], [-4, -20], [8, -12], [19, -18], [29, -10]]) p.dot(x, y, 2.4, 1.9, '#a8e06b');
    p.dot(28, -16, 2, 2.4);
    p.dot(37, -15, 2, 2.4);
    p.line(curve([[28, -8], [33, -6], [37, -8]]), INK, 1.8);
  } },
  fan: { b: { x0: -52, y0: -116, x1: 52, y1: 8 }, n: 4, d(p, f) {
    p.shape(rr(-26, -9, 52, 9, 4), '#6f7bd0');
    p.shape(rr(-5, -34, 10, 28, 3), '#8c97e6');
    p.shape(ell(0, -66, 41, 41), '#dff3ff');
    for (let i = 0; i < 3; i++) p.shape(place(blob([0, -4], [16, -14], [33, -9], [31, 5], [12, 6]), 0, -66, (i / 3 + f / 3) * TAU), '#ff8a5c', { w: 2.4 });
    p.shape(ell(0, -66, 7, 7), '#ffd23f');
    for (let i = 0; i < 8; i++) p.line([at(0, -66, (i / 8) * TAU, 9, 0), at(0, -66, (i / 8) * TAU, 39, 0)], '#7f8ad8', 1.3);
  } },
  sprinkler: { b: { x0: -76, y0: -108, x1: 76, y1: 8 }, n: 3, d: (p, f) => sprinkler(p, f, true) },
  sprinkleroff: { b: { x0: -26, y0: -46, x1: 26, y1: 8 }, n: 1, d: (p) => sprinkler(p, 0, false) },
  wetfloor: { b: { x0: -62, y0: -86, x1: 62, y1: 12 }, n: 1, d(p) {
    p.shape(blob([-54, -1], [-30, -6], [10, -5], [52, -3], [50, 4], [0, 6], [-46, 5]), '#7cc8ff');
    p.shape(poly([4, -76], [14, -76], [32, -2], [20, -2]), '#d9a400');
    p.shape(poly([-13, -78], [13, -78], [25, -2], [-25, -2]), '#ffd23f');
    p.dot(4, -61, 5, 4.6);
    p.line([[1, -56], [-7, -43], [6, -34], [-3, -24]], INK, 3.4);
    p.line([[-3, -51], [10, -49]], INK, 3);
    p.line([[-7, -43], [-15, -52]], INK, 2.6);
    p.line([[1, -65], [1, -69]], INK, 2.4);
    p.line([[6, -65], [7, -69]], INK, 2.4);
    p.text('WET', 0, -13, 13);
  } },
  pigeon: { b: { x0: -56, y0: -92, x1: 64, y1: 8 }, n: 2, d: (p, f) => pigeon(p, f) },
  moonpigeon: { b: { x0: -56, y0: -96, x1: 68, y1: 8 }, n: 2, d: (p, f) => pigeon(p, f, true) },
  // (a wing by itself, to flap in front of it)
  wing: { b: { x0: -34, y0: -34, x1: 16, y1: 14 }, n: 1, d(p) {
    p.shape(blob([-28, -20], [-6, -26], [10, -4], [2, 6], [-14, -2]), '#7a84a0');
  } },
  vent: { b: { x0: -50, y0: -26, x1: 50, y1: 8 }, n: 1, d(p) {
    p.shape(rr(-40, -16, 80, 16, 4), '#8c97a8');
    for (let i = 0; i < 6; i++) p.line([[-32 + i * 13, -12], [-32 + i * 13, -4]], '#4a5266', 3);
    p.shape(rr(-44, -20, 88, 7, 3), '#b9c2d0');
  } },
  // ---- what comes in a parcel (about 0,0)
  catnip: { b: { x0: -38, y0: -42, x1: 38, y1: 36 }, n: 1, d(p) {
    p.line(curve([[0, 27], [-2, 8], [1, -16]]), '#3c8f45', 4);
    const leaf = (x: number, y: number, a: number, s: number): void => p.shape(place(blob([0, 0], [9 * s, -8 * s], [22 * s, -6 * s], [28 * s, 0], [20 * s, 7 * s], [8 * s, 7 * s]), x, y, a), '#66c95b');
    leaf(0, 14, -0.3, 1);
    leaf(-1, 14, Math.PI + 0.3, 1);
    leaf(0, -2, -0.6, 0.9);
    leaf(-1, -2, Math.PI + 0.6, 0.9);
    leaf(1, -13, -Math.PI / 2, 0.8);
  } },
  tuna: { b: { x0: -38, y0: -42, x1: 38, y1: 54 }, n: 2, d(p, f) {
    p.shape(blob([-13, 17], [0, 21], [13, 17], [8, 30 + f * 8], [0, 42 + f * 6], [-8, 30 + f * 8]), '#ff7a2d');
    p.shape(blob([-6, 18], [6, 18], [0, 31 + f * 6]), '#ffe04d', flat);
    p.shape(poly([-23, 4], [-33, 22], [-22, 18]), '#ff4f5e');
    p.shape(poly([23, 4], [33, 22], [22, 18]), '#ff4f5e');
    p.shape(rr(-25, -20, 50, 39, 7), '#b9c6d8');
    p.shape(rr(-25, -10, 50, 20, 1), '#3c78e0', flat);
    p.shape(ell(0, -21, 25, 7), '#e3eaf3');
    p.shape(blob([-13, 0], [-2, -6], [10, 0], [-2, 6]), '#ffffff', flat);
    p.shape(poly([-10, 0], [-18, -6], [-18, 6]), '#ffffff', flat);
    p.dot(5, -1, 1.6);
  } },
  toast: { b: { x0: -38, y0: -38, x1: 38, y1: 36 }, n: 1, d(p) {
    p.shape(blob([-27, -14], [-18, -28], [0, -25], [18, -28], [27, -14], [22, 0], [23, 25], [0, 27], [-23, 25], [-22, 0]), '#c98644');
    p.shape(blob([-21, -13], [-15, -21], [0, -19], [15, -21], [21, -13], [17, 0], [18, 20], [0, 21], [-18, 20], [-17, 0]), '#f7cf86', { w: 1.6 });
    p.shape(place(rr(-10, -8, 20, 16, 4), 1, 0, 0.25), '#ffee70');
  } },
  loaf: { b: { x0: -44, y0: -38, x1: 44, y1: 28 }, n: 1, d(p) {
    p.shape(poly([-26, -14], [-24, -31], [-10, -20]), '#c77f3c');
    p.shape(poly([10, -20], [24, -31], [26, -14]), '#c77f3c');
    p.shape(blob([-35, 3], [-28, -17], [0, -22], [28, -17], [35, 3], [31, 19], [0, 20], [-31, 19]), '#e0a055');
    for (const x of [-11, 0, 11]) p.line([[x, -19], [x - 2, -11]], '#fbe2b0', 3);
    p.line(curve([[-17, 0], [-12, 4], [-7, 0]]), INK, 2.4);
    p.line(curve([[7, 0], [12, 4], [17, 0]]), INK, 2.4);
    p.line(curve([[-4, 7], [0, 10], [4, 7]]), INK, 2);
  } },
  yarn: { b: { x0: -38, y0: -36, x1: 44, y1: 48 }, n: 1, d(p) {
    p.line(curve([[14, 18], [32, 24], [18, 34], [34, 41]]), '#e0457b', 3.6);
    p.shape(ell(0, 0, 26, 26), '#ff6b9d');
    p.inside(ell(0, 0, 24, 24), () => {
      for (const d of [-14, -5, 4, 13]) p.line(curve([[-26, d + 6], [0, d - 8], [26, d + 4]]), '#c93a6d', 2);
      for (const d of [-9, 3]) p.line(curve([[d, -26], [d + 12, 0], [d + 2, 26]]), '#ffb3cf', 2);
    });
  } },
  parcel: { b: { x0: -36, y0: -38, x1: 36, y1: 32 }, n: 1, d(p) {
    p.shape(rr(-25, -20, 50, 46, 4), '#5dc8f0');
    p.shape(rr(-6, -20, 12, 46, 1), '#ff5d8f', flat);
    p.shape(rr(-25, -3, 50, 11, 1), '#ff5d8f', flat);
    p.shape(blob([0, -20], [-20, -33], [-23, -20]), '#ff5d8f');
    p.shape(blob([0, -20], [20, -33], [23, -20]), '#ff5d8f');
    p.text('?', 0, 3, 34, '#ffffff');
  } },
  // ---- boxes, and the glass at the top
  carton: { b: { x0: -62, y0: -64, x1: 62, y1: 8 }, n: 1, d(p) {
    p.shape(poly([-42, -42], [-57, -57], [-26, -58], [-6, -43]), '#b98550');
    p.shape(poly([42, -42], [57, -57], [26, -58], [6, -43]), '#b98550');
    p.shape(poly([-43, -43], [43, -43], [39, 0], [-39, 0]), '#d9a36a');
    p.shape(rr(-8, -43, 16, 15, 1), '#f0d6a2', flat);
    p.text('IF I FITS', 0, -14, 14, '#6b4322');
  } },
  // (the same, once it is yours: with somebody's tail out of it)
  mybox: { b: { x0: -62, y0: -82, x1: 62, y1: 8 }, n: 1, d(p) {
    p.line([[30, -44], [30, -76]], '#7a5a3a', 4);
    p.shape(poly([32, -77], [58, -69], [32, -60]), '#3ddc97');
    THINGS.carton.d(p);
  } },
  glass: { b: { x0: -24, y0: -54, x1: 24, y1: 8 }, n: 1, d(p) {
    p.shape(poly([-16, -46], [16, -46], [12, 0], [-12, 0]), '#e2f5ff');
    p.shape(poly([-14, -32], [14, -32], [12, -3], [-12, -3]), '#5dbbff', flat);
    p.line([[-9, -40], [-7, -10]], '#ffffff', 3);
  } },
  // ---- scenery
  meeting: { b: { x0: -150, y0: -130, x1: 160, y1: 20 }, n: 1, d(p) {
    p.shape(rr(-146, 0, 300, 14, 4), '#c99a6b');
    p.line([[84, 0], [98, -108]], '#7a5a3a', 5);
    p.line([[134, 0], [120, -108]], '#7a5a3a', 5);
    p.shape(rr(66, -122, 86, 66, 3), '#ffffff');
    p.text('CRUMBS', 108, -110, 12);
    p.line([[76, -70], [92, -78], [106, -74], [122, -92], [142, -100]], '#ff3f5e', 4);
    for (const x of [-112, -48, 20]) {
      p.g.save();
      p.g.translate(x, 0);
      p.g.scale(0.72, 0.72);
      pigeon(p, x === -48 ? 0.5 : 0);
      p.g.restore();
    }
  } },
  cloud: { b: { x0: -110, y0: -70, x1: 110, y1: 44 }, n: 1, d(p) {
    const lumps = [[-62, 6, 34], [-24, -20, 40], [24, -26, 42], [66, 4, 34], [0, 10, 40]];
    for (const [x, y, r] of lumps) p.dot(x, y + 6, r, r * 0.86, '#cfe6f5');
    for (const [x, y, r] of lumps) p.dot(x - 2, y, r * 0.97, r * 0.82, '#ffffff');
  } },
  crater: { b: { x0: -64, y0: -46, x1: 64, y1: 46 }, n: 1, d(p) {
    p.dot(0, 0, 60, 42, '#dba331');
    p.dot(4, 6, 50, 32, '#c98f24');
  } },
  // over the moon, of course
  cow: { b: { x0: -84, y0: -76, x1: 96, y1: 52 }, n: 1, d(p) {
    for (const [x, a] of [[-40, 0.6], [-26, 0.3], [28, -0.5], [42, -0.8]]) p.shape(place(rr(-6, 0, 12, 38, 5), x, 10, a), '#fbf8f1');
    p.line(curve([[-56, -12], [-72, -26], [-66, -48]]), INK, 3.4);
    const body = blob([-56, -6], [-40, -28], [10, -30], [46, -24], [50, 4], [30, 20], [-40, 20]);
    p.shape(body, '#fbf8f1');
    p.inside(body, () => {
      p.shape(ell(-26, -14, 20, 15), '#4a4555', flat);
      p.shape(ell(24, 6, 17, 12), '#4a4555', flat);
    });
    p.shape(ell(-14, 21, 11, 7), '#ffb3b5');
    p.shape(rr(44, -50, 34, 36, 12), '#fbf8f1');
    p.shape(rr(48, -30, 36, 18, 9), '#ffb3b5');
    p.dot(56, -41, 3, 4);
    p.dot(70, -41, 3, 4);
    p.dot(60, -21, 2, 2.6);
    p.dot(73, -21, 2, 2.6);
    p.g.globalAlpha = 0.35;
    p.shape(ell(64, -34, 31, 31), '#bfe9ff', flat);
    p.g.globalAlpha = 1;
    p.line([...ell(64, -34, 31, 31), [95, -34]], INK, 2.6);
  } },
  ufo: { b: { x0: -76, y0: -62, x1: 76, y1: 40 }, n: 1, d(p) {
    p.shape(ell(0, -20, 34, 34), '#c9f2ff');
    p.shape(blob([-18, -8], [-20, -36], [-10, -28], [10, -28], [20, -36], [18, -8]), '#8be07a');
    for (const d of [-1, 1]) p.dot(d * 8, -19, 5, 6.5);
    p.shape(ell(0, 6, 70, 18), '#b36bff');
    for (const x of [-48, -24, 0, 24, 48]) p.dot(x, 8, 5, 4, '#ffe04d');
  } },
  earth: { b: { x0: -104, y0: -104, x1: 104, y1: 104 }, n: 1, d(p) {
    p.shape(ell(0, 0, 98, 98), '#57b6ea', { big: true });
    p.inside(ell(0, 0, 97, 97), () => {
      p.shape(blob([-74, -32], [-8, -66], [24, -8], [-40, 18]), '#6fce7a', flat);
      p.shape(blob([16, 32], [90, 0], [74, 66]), '#6fce7a', flat);
      p.shape(blob([-60, 50], [-20, 44], [-30, 84]), '#6fce7a', flat);
    });
  } },
  saturn: { b: { x0: -84, y0: -52, x1: 84, y1: 52 }, n: 1, d(p) {
    const ring = ell(0, 0, 76, 20, -0.24);
    p.line([...ring, ring[0]], '#c9a24f', 8);
    p.shape(ell(0, 0, 42, 42), '#ff7fae', { big: true });
    p.line(curve([[-36, -12], [0, -24], [35, -10]]), '#d9508a', 4);
    p.line(ring.slice(0, Math.ceil(ring.length / 2) + 1), '#ffe08a', 8);
  } },
  washing: { b: { x0: -160, y0: -20, x1: 160, y1: 74 }, n: 1, d(p) {
    p.line(curve([[-156, -10], [0, 6], [156, -12]]), '#7a5a6a', 3);
    ['#ff9db5', '#ffe08a', '#8fe0c4', '#8ac4ff'].forEach((c, i) => {
      const x = -128 + i * 70;
      if (i % 2) p.shape(poly([x, -2], [x + 46, 0], [x + 43, 58], [x + 26, 58], [x + 23, 26], [x + 20, 58], [x + 3, 56]), c, { big: true });
      else p.shape(blob([x, -2], [x + 21, 0], [x + 21, 30], [x + 38, 40], [x + 31, 53], [x + 4, 44]), c, { big: true });
    });
  } },
} satisfies Record<string, Art>;
export type ThingArt = keyof typeof THINGS;

/** The signs at the bottom of each zone. */
export const SIGNS = ['THE ROOFTOPS|way out: up', 'PIGEON CITY|please do not feed the board', 'THE MOON|100% cheese. wipe paws'] as const;
export const SIGN_BOX: Box = { x0: -92, y0: -104, x1: 92, y1: 6 };
export function signpost(p: Pen, zone: number): void {
  const [a, b] = SIGNS[zone].split('|');
  p.shape(rr(-5, -50, 10, 50, 2), '#8a5a34');
  p.shape(place(rr(-84, -96, 168, 50, 8), 0, 0, -0.02), ['#e8b06a', '#cfd6e4', '#ffe27a'][zone]);
  p.text(a, 0, -78, 22, INK, -0.02);
  p.text(b, 0, -58, 12.5, '#5a4a5e', -0.02);
}

// ---------------------------------------------------------------- ledges

export const ledgeBox = (w: number): Box => ({ x0: -10, y0: -14, x1: w + 10, y1: 74 });
/** The pictures of a ledge differ by these. */
export const ledgeKey = (l: Ledge): string => `${l.kind}|${l.kind === 'awning' || l.kind === 'biscuit' ? 0 : l.zone}|${l.w}${l.wet ? '|w' : ''}`;

export function ledge(p: Pen, l: Ledge): void {
  const { w } = l;
  switch (l.kind) {
    case 'chimney': {
      p.shape(rr(14, 10, w - 28, 56, 3), '#a0604f');
      for (let y = 20; y < 62; y += 11) p.line([[17, y], [w - 17, y]], '#7d463a', 1.8);
      for (let y = 20, j = 0; y < 60; y += 11, j++) for (let x = 24 + (j % 2) * 10; x < w - 20; x += 22) p.line([[x, y], [x, y + 11]], '#7d463a', 1.8);
      return p.shape(rr(0, 0, w, 15, 4), '#d9b0a0');
    }
    case 'cradle':
      p.shape(rr(4, 6, w - 8, 24, 5), l.zone === 2 ? '#a7b0d8' : '#8c97e6');
      for (let x = 16; x < w - 10; x += 20) p.line([[x, 28], [x + 10, 12]], '#ffd23f', 5);
      return p.shape(rr(0, 0, w, 11, 4), '#ffd23f');
    case 'lift': {
      p.shape(rr(3, 8, w - 6, 56, 8), '#7d8bd0');
      p.shape(rr(w / 2 - 28, 14, 56, 44, 6), '#2b2f55');
      p.inside(rr(w / 2 - 27, 15, 54, 42, 6), () => {
        // Obie runs the lift, in a cap
        p.g.save();
        p.g.translate(w / 2, 42);
        p.g.scale(0.3, 0.3);
        face(p.g, DOG, 'calm');
        p.g.restore();
      });
      p.shape(blob([w / 2 - 15, 22], [w / 2, 12], [w / 2 + 15, 22], [w / 2, 25]), '#ff4f5e', { w: 2.4 });
      p.text('UP', 17, 36, 13, '#ffd23f');
      p.text('ish', w - 16, 36, 13, '#ffd23f');
      return p.shape(rr(0, 0, w, 12, 4), '#ffd23f');
    }
    case 'awning': {
      const n = Math.max(4, Math.round(w / 26));
      const s = w / n;
      for (let i = 0; i < n; i++) p.shape(blob([i * s, 3], [i * s + s, 3], [i * s + s + (i - n / 2 + 1) * 1.5, 34], [i * s + s / 2, 43], [i * s + (i - n / 2) * 1.5, 34]), i % 2 ? '#ffffff' : '#ff5d73', { w: 2.6 });
      p.shape(rr(-3, -4, w + 6, 11, 5), '#ff8fa0');
      return;
    }
    case 'biscuit': {
      p.shape(rr(0, 0, w, 24, 11), '#dd9e52');
      for (let i = 0; i < w / 15; i++) p.dot(12 + i * 14.5, 8 + ((i * 7) % 3) * 5, 3.8, 3, '#5c3423');
      p.line([[w * 0.4, 0], [w * 0.44, 9], [w * 0.38, 15], [w * 0.42, 24]], '#7a4a22', 2.2);
      p.line([[w * 0.72, 0], [w * 0.68, 9], [w * 0.74, 24]], '#7a4a22', 2.2);
      return;
    }
    case 'jean': {
      // Jean Ralphio, asleep the whole length of a window sill
      p.shape(rr(0, 46, w, 15, 4), l.zone === 2 ? '#ffd84d' : '#e8d6c0');
      p.shape(tube([[30, 34], [6, 42], [4, 58], [22, 66]], 20, 16), '#686d79');
      const fluff: P[] = [];
      for (let i = 0; i <= 44; i++) {
        const a = (i / 44) * TAU;
        const r = i % 2 ? 1 : 1.1;
        fluff.push([w * 0.44 + Math.cos(a) * w * 0.37 * r, 26 + Math.sin(a) * 24 * r]);
      }
      p.shape(fluff, '#868b96');
      p.shape(ell(w * 0.47, 42, w * 0.24, 9), '#fbfaf6', flat);
      p.shape(tube([[w * 0.62, 42], [w * 0.72, 56], [w * 0.73, 66]], 15, 14), '#fbfaf6');
      p.g.save();
      p.g.translate(w - 40, 26);
      p.g.rotate(0.16);
      p.g.scale(0.4, 0.4);
      face(p.g, CAT, 'blink');
      p.g.restore();
      return;
    }
    case 'top':
      p.shape(rr(6, 14, w - 12, 24, 4), '#a8683a');
      for (const x of [40, w - 40]) p.shape(poly([x - 8, 38], [x + 8, 38], [x + 8, 70], [x - 8, 62]), '#8a5432');
      p.shape(rr(0, 0, w, 18, 5), '#e0a868');
      p.line([[14, 8], [w * 0.4, 9]], '#b98048', 2);
      return p.line([[w * 0.55, 10], [w - 18, 8]], '#b98048', 2);
  }
  if (l.zone === 0) {
    p.shape(rr(4, 10, w - 8, 26, 2), '#b9705a');
    for (let i = 0; i < 2; i++) for (let x = 14 + i * 12; x < w - 18; x += 24) p.line([[x, 21 + i * 7], [x + 12, 21 + i * 7]], '#8a4a3c', 1.8);
    const n = Math.max(3, Math.round(w / 24));
    const s = w / n;
    for (let i = 0; i < n; i++) p.shape(blob([i * s, 0], [i * s + s, 0], [i * s + s, 12], [i * s + s / 2, 19], [i * s, 12]), i % 2 ? '#d85f52' : '#e87461');
  } else if (l.zone === 1) {
    p.shape(rr(8, 12, w - 16, 26, 3), '#b5bccb');
    for (let x = 20; x < w - 18; x += 9) p.line([[x, 19], [x, 32]], '#6d758c', 2);
    p.shape(rr(0, 0, w, 15, 3), '#e3e7f0');
    p.shape(blob([w - 26, 1], [w - 14, 0], [w - 13, 9], [w - 18, 18], [w - 22, 8]), '#ffffff', flat);
    p.shape(blob([22, 1], [32, 1], [30, 12], [25, 7]), '#ffffff', flat);
  } else {
    p.shape(blob([0, 1], [w * 0.5, -1], [w, 1], [w - 2, 24], [w * 0.7, 34], [w * 0.4, 26], [w * 0.14, 33], [2, 21]), '#ffd84d');
    const n = Math.round(w / 34);
    for (let i = 0; i < n; i++) p.shape(ell(((i + 0.5) * w) / n, 10 + ((i * 5) % 3) * 5, 3.5 + ((i * 3) % 4), 3 + ((i * 3) % 4) * 0.7), '#e0a72a', flat);
  }
  if (l.wet) {
    p.g.globalAlpha = 0.85;
    p.shape(blob([6, -2], [w * 0.4, -4], [w - 6, -2], [w - 10, 6], [w * 0.7, 9], [w * 0.62, 17], [w * 0.55, 7], [10, 6]), '#7cc8ff', { w: 2 });
    p.g.globalAlpha = 1;
    p.line([[w * 0.2, 0], [w * 0.42, -1]], '#ffffff', 2.6);
  }
}

/** Something said. Its tail points at 0,0. */
export const bubbleBox = (w: number): Box => ({ x0: -w / 2 - 4, y0: -48, x1: w / 2 + 4, y1: 4 });
export function bubble(p: Pen, text: string, w: number): void {
  const r = rr(-w / 2, -45, w, 32, 14);
  p.shape([...r.slice(0, 12), [9, -13], [1, 0], [-6, -13], ...r.slice(12)], '#ffffff', { w: 2.4 });
  p.text(text, 0, -28, 16, INK);
}
export const crumbColor = dark('#dd9e52', 0.1);
