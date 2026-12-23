/** The cats: any body, coat, hat and pose together. Feet at 0,0, nose to the right, about 100 units tall. */
import { lookOf } from '../../../shared/src/constants';
import { INK, TAU, at, blob, curve, dark, ell, place, poly, rr, tube, type Box, type P, type Pen } from './pen';

const BODIES = {
  bean: { L: 72, H: 23, leg: 16, lw: 13, R: 25, up: false },
  bighead: { L: 46, H: 17, leg: 12, lw: 11, R: 37, up: false },
  upright: { L: 54, H: 20, leg: 22, lw: 12, R: 25, up: true },
} as const;
type Coat = { fur: string; belly: string; mark: string; mark2: string; kind: 'tabby' | 'tux' | 'patch' | 'points' | 'void' };
const COATS: Record<ReturnType<typeof lookOf>['coat'], Coat> = {
  orange: { fur: '#f59a3c', belly: '#ffe3b8', mark: '#d2691e', mark2: '', kind: 'tabby' },
  tuxedo: { fur: '#4a4a5c', belly: '#fdfbf4', mark: '#fdfbf4', mark2: '', kind: 'tux' },
  calico: { fur: '#fff3df', belly: '#fffaf0', mark: '#ee8f3a', mark2: '#4b4450', kind: 'patch' },
  siamese: { fur: '#f3e2c4', belly: '#fff4df', mark: '#7a5648', mark2: '', kind: 'points' },
  grey: { fur: '#9aa3b5', belly: '#e8ebf2', mark: '#6c7489', mark2: '', kind: 'tabby' },
  void: { fur: '#3a3350', belly: '#4b4365', mark: '#3a3350', mark2: '', kind: 'void' },
  moo: { fur: '#fbf8f1', belly: '#ffffff', mark: '#4a4555', mark2: '#4a4555', kind: 'patch' },
};
export type Face = 'unimpressed' | 'derp' | 'huge' | 'smug' | 'shocked' | 'dots' | 'asleep';
const FACES: readonly Face[] = ['unimpressed', 'derp', 'huge', 'smug', 'dots'];

/** `fly`: thrown by something. `paw`: a swipe. */
export type Pose = 'idle' | 'run' | 'jump' | 'fall' | 'loaf' | 'fly' | 'paw';
/** How many pictures of each. */
export const FRAMES: Record<Pose, number> = { idle: 2, run: 4, jump: 1, fall: 1, loaf: 1, fly: 1, paw: 1 };
/** How big a cat is in the world: its drawing times this. */
export const CAT_SIZE = 0.62;
export const CAT_BOX: Box = { x0: -96, y0: -152, x1: 98, y1: 14 };

/** The face a cat has when nothing is the matter goes with the rest of its looks. */
const faceOf = (look: number, pose: Pose): Face => (pose === 'loaf' ? 'asleep' : pose === 'fly' ? 'shocked' : pose === 'fall' ? 'unimpressed' : FACES[(look * 7 + 3) % FACES.length]);

export function cat(p: Pen, look: number, color: string, pose: Pose = 'idle', frame = 0, face: Face = faceOf(look, pose)): void {
  const { body, coat, hat } = lookOf(look);
  const B = BODIES[body];
  const C = COATS[coat];
  const f = frame / FRAMES[pose];
  const sw = Math.sin(f * TAU + (pose === 'run' ? 0.4 : pose === 'idle' ? 0.8 : 0));
  const limb = C.kind === 'points' ? C.mark : C.fur;
  const paw = C.kind === 'points' || C.kind === 'void' ? limb : '#fffaf0';
  const loaf = pose === 'loaf';
  const up = B.up && !loaf;
  const like = pose === 'fly' ? 'jump' : pose === 'paw' ? 'idle' : pose;
  const ang = up ? { idle: 0, run: 0.16, jump: 0.12, fall: 0, loaf: 0 }[like] : { idle: 0, run: sw * 0.07, jump: -0.5, fall: -0.06, loaf: 0 }[like];
  const lift = pose === 'run' ? Math.abs(Math.cos(f * TAU + 0.4)) * 5 : like === 'jump' ? 12 : pose === 'fall' ? 14 : 0;
  const breath = pose === 'idle' || loaf ? sw * 0.9 : 0;
  const HH = up ? B.L / 2 : B.H;
  const by = loaf ? -HH * 0.92 - breath : -(B.leg + HH) - lift - breath;

  // ---- how each leg hangs: back pair, then front (or legs, then arms)
  const swing =
    pose === 'run' ? [sw, Math.sin(f * TAU + 1.1), -sw, -Math.sin(f * TAU + 1.1)].map((v) => v * 0.95)
    : pose === 'fly' ? [-1.1, -0.6, 1.3, 0.8]
    : like === 'jump' ? [0.95, 0.75, -1.15, -0.9]
    : pose === 'fall' ? [0.42, 0.15, -0.42, -0.12]
    : pose === 'paw' ? [0.05, -0.02, 1.75, -0.05]
    : [0.05, -0.02, 0.02, -0.05];
  const leg = (i: number): void => {
    const front = i > 1;
    const far = i % 2 === 1;
    const hip: P = up ? [far ? 9 : -7, B.L * 0.36] : [(front ? 1 : -1) * B.L * 0.35 + (far ? 6 : -3), B.H * 0.35];
    const [hx, hy] = at(0, by, ang, hip[0], hip[1]);
    const len = (up ? B.leg + B.L * 0.14 : B.leg + B.H * 0.65) + (pose === 'paw' && i === 2 ? 14 : 0);
    const a = Math.PI / 2 - (up ? swing[i % 2 ? 2 : 0] : swing[i]);
    const bend = pose === 'run' ? sw * 3 : 0;
    const fx = hx + Math.cos(a) * len;
    const fy = hy + Math.sin(a) * len;
    p.shape(tube([[hx, hy], [(hx + fx) / 2 + bend, (hy + fy) / 2], [fx, fy]], B.lw + 2, B.lw), far ? dark(limb, 0.16) : limb);
    p.shape(ell(fx + 2.5, fy - 1, B.lw * 0.72, B.lw * 0.5), far ? dark(paw, 0.12) : paw);
  };

  // ---- tail
  const rear = up ? at(0, by, ang, -B.H * 0.7, B.L * 0.3) : at(0, by, ang, -B.L / 2 + 5, -B.H * 0.25);
  const [rx, ry] = rear;
  const t = sw * 6;
  const tail: P[] = loaf ? [rear, [rx - 14, -9], [rx + 8, -4], [rx + B.L * 0.45, -5]]
    : pose === 'fall' ? [rear, [rx - 11, ry - 18], [rx - 5, ry - 40], [rx - 9, ry - 62]]
    : pose === 'fly' ? [rear, [rx - 16, ry - 12], [rx - 10, ry - 34], [rx - 26, ry - 46]]
    : like === 'jump' ? [rear, [rx - 18, ry + 7], [rx - 34, ry + 4], [rx - 50, ry + 14]]
    : pose === 'run' ? [rear, [rx - 17, ry - 5 + t * 0.4], [rx - 32, ry - 10 - t * 0.5], [rx - 47, ry - 22 + t]]
    : [rear, [rx - 17, ry - 3], [rx - 23 + t * 0.4, ry - 25], [rx - 11 + t, ry - 43]];
  p.shape(tube(tail, pose === 'fly' ? 17 : 11, pose === 'fly' ? 15 : 8), limb);
  if (C.kind === 'tabby' || C.kind === 'tux') p.shape(ell(tail[3][0], tail[3][1], 5.2, 5.2), C.kind === 'tux' ? '#fdfbf4' : C.mark);

  if (!loaf) {
    leg(1);
    if (!up) leg(3);
    leg(0);
    if (!up) leg(2);
  }

  // ---- body
  const W = up ? B.H : B.L / 2 + (loaf ? 4 : 0);
  const shape = place(
    up ? blob([0, -HH - 3], [W * 0.82, -HH * 0.45], [W * 1.05, HH * 0.5], [0, HH + 3], [-W * 1.05, HH * 0.5], [-W * 0.82, -HH * 0.45])
    : loaf ? blob([-W, B.H * 0.5], [-W * 0.92, -B.H * 0.55], [-W * 0.3, -B.H], [W * 0.5, -B.H * 0.95], [W * 1.02, -B.H * 0.25], [W * 1.02, B.H * 0.6], [W * 0.7, B.H * 0.95], [-W * 0.75, B.H * 0.95])
    : blob([-W, 0], [-W * 0.75, -B.H * 0.88], [0, -B.H * 0.9], [W * 0.75, -B.H], [W, -B.H * 0.1], [W * 0.72, B.H * 0.85], [0, B.H * 1.08], [-W * 0.75, B.H * 0.92]),
    0, by, ang,
  );
  p.shape(shape, C.fur);
  p.inside(shape, () => {
    const on = (pts: P[], c: string): void => p.shape(place(pts, 0, by, ang), c, { flat: true });
    if (up) {
      if (C.kind !== 'void') on(ell(4, 7, W * 0.66, HH * 0.72), C.belly);
    } else if (C.kind === 'tux') on(ell(W * 0.82, B.H * 0.5, W * 0.45, B.H * 0.85), C.belly);
    else if (C.kind !== 'void') on(ell(0, B.H * 0.98, W * 0.82, B.H * 0.42), C.belly);
    if (C.kind === 'tabby') for (let i = 0; i < 3; i++) {
      const x = up ? -W : -W * 0.62 + i * W * 0.4;
      const y = up ? -HH * 0.35 + i * 14 : -B.H * 1.05;
      on(up ? tube([[x, y], [x + W * 0.8, y + 2]], 6, 2) : tube([[x, y], [x + 4, y + B.H * 0.95]], 7, 2.5), C.mark);
    }
    if (C.kind === 'patch') {
      on(up ? ell(-W * 0.6, -HH * 0.3, 13, 15) : ell(-W * 0.45, -B.H * 0.6, W * 0.36, B.H * 0.66, 0.2), C.mark);
      on(up ? ell(W * 0.8, HH * 0.4, 10, 13) : ell(W * 0.28, -B.H * 0.9, W * 0.24, B.H * 0.5), C.mark2);
    }
  });
  if (loaf) p.line([[W * 0.35, -3], [W * 0.62, -5], [W * 0.88, -3]], dark(C.fur, 0.45), 2);

  // ---- head
  const R = B.R;
  const h = up ? at(0, by, ang, 4, -HH - R * 0.62) : at(0, by, ang, B.L / 2 + (body === 'bighead' ? 2 : 3), -B.H * 0.72 - R * (loaf ? 0.24 : 0.34));
  const nod = like === 'jump' ? -0.14 : pose === 'run' ? sw * 0.04 : loaf ? 0.03 : 0;
  scarf(p, up ? [h[0] - 1, h[1] + R * 0.86] : [h[0] - R * 0.36, h[1] + R * 0.8], R, color, pose, sw);
  head(p, h[0], h[1], R, nod, C, face, hat, f);
  if (up) {
    // the arm nearest to us, last: it may be holding a cup
    const s = at(0, by, ang, -3, -HH * 0.42);
    const a: P = { idle: [7, 25], run: [16 * -sw + 4, 19], jump: [17, -22], fall: [23, 2], fly: [24, -18], paw: [40, -8], loaf: [0, 0] }[pose] as P;
    const e: P = [s[0] + a[0], s[1] + a[1]];
    p.shape(tube([s, [(s[0] + e[0]) / 2 - 3, (s[1] + e[1]) / 2 + 3], e], B.lw, B.lw - 1), limb);
    p.shape(ell(e[0], e[1], 7, 6.5), paw);
  }
  if (pose === 'fall') cup(p, up ? 30 : h[0] + R + 13, up ? by - 12 : h[1] + R * 0.55);
}

function scarf(p: Pen, [x, y]: P, R: number, color: string, pose: Pose, sw: number): void {
  const back = pose === 'run' || pose === 'jump' || pose === 'fly' ? -26 : -9;
  const rise = pose === 'fall' ? -24 : pose === 'run' ? -3 + sw * 4 : pose === 'jump' ? 12 : pose === 'fly' ? -8 : 17;
  p.shape(tube([[x - R * 0.3, y - 1], [x - R * 0.3 + back * 0.6, y + rise * 0.5 + 2], [x - R * 0.3 + back, y + rise]], 9, 12), dark(color, 0.12));
  p.shape(tube([[x - R * 0.55, y - 3], [x, y + 4], [x + R * 0.7, y]], 11, 11), color);
}
/** Falling is no reason to spill. */
function cup(p: Pen, x: number, y: number): void {
  p.line(curve([[x + 8, y - 3], [x + 15, y - 1], [x + 7, y + 5]]), '#e9e4f2', 3);
  p.shape(poly([x - 9, y - 7], [x + 9, y - 7], [x + 6, y + 6], [x - 6, y + 6]), '#fdfbff', { w: 2.4 });
  p.shape(rr(x - 11, y + 6, 22, 3.6, 1.8), '#ff8fa3', { w: 2 });
  p.line(curve([[x - 2, y - 11], [x + 1, y - 15], [x - 2, y - 19]]), '#b9aecb', 1.8);
}

function head(p: Pen, x: number, y: number, R: number, a: number, C: Coat, face: Face, top: string, f: number): void {
  const s = R / 25;
  const Q = (pts: P[]): P[] => place(pts.map(([u, v]): P => [u * s, v * s]), x, y, a);
  const D = (u: number, v: number, rx: number, ry = rx, c = INK): void => {
    const q = at(x, y, a, u * s, v * s);
    p.dot(q[0], q[1], rx * s, ry * s, c);
  };
  const S = (pts: P[], c: string): void => p.shape(Q(pts), c);
  const F = (pts: P[], c: string): void => p.shape(Q(pts), c, { flat: true });
  const L = (pts: P[], c = INK, w = 2.2): void => p.line(Q(pts), c, w * Math.min(1.35, s));
  const earC = C.kind === 'points' ? C.mark : C.fur;
  if (top === 'cone') S(poly([-13, 13], [13, 13], [41, -33], [-41, -33]), '#dff4fb');
  if (top === 'toast') {
    S(blob([-33, -23], [-20, -38], [0, -35], [20, -38], [33, -23], [31, 5], [31, 27], [0, 29], [-31, 27], [-31, 5]), '#c98644');
    S(blob([-28, -21], [-18, -32], [0, -30], [18, -32], [28, -21], [26, 4], [26, 22], [0, 24], [-26, 22], [-26, 4]), '#ffe2a6');
  }
  for (const d of [-1, 1]) {
    S(curve([[d * 23, -6], [d * 24, -34], [d * 5, -19]], true, 4), C.kind === 'patch' ? (d < 0 ? C.mark : C.mark2) : earC);
    F(poly([d * 20, -13], [d * 21, -27], [d * 10, -18]), C.kind === 'void' ? '#7d6a9c' : '#ffb3b5');
  }
  const skull = Q(blob([0, -23], [18, -18], [28, 0], [22, 17], [0, 22], [-22, 17], [-28, 0], [-18, -18]));
  p.shape(skull, C.fur);
  p.inside(skull, () => {
    if (C.kind === 'tabby') for (const d of [-7, 0, 7]) F(tube([[d, -25], [d * 0.8, -13]], 4.5, 2), C.mark);
    if (C.kind === 'patch') {
      F(ell(-17, -13, 14, 13), C.mark);
      F(ell(20, -15, 10, 11), C.mark2);
    }
    if (C.kind === 'points') F(ell(0, 6, 17, 16), C.mark);
    if (C.kind === 'tux') F(blob([0, -20], [6, -2], [18, 10], [14, 24], [-14, 24], [-18, 10], [-6, -2]), C.mark);
  });
  if (C.kind !== 'points' && C.kind !== 'void') {
    F(ell(-5.5, 9.5, 7.5, 5.6), C.belly);
    F(ell(5.5, 9.5, 7.5, 5.6), C.belly);
  }
  const ink = C.kind === 'void' ? '#efe9ff' : C.kind === 'points' ? '#2a1a1e' : INK;
  const eye = C.kind === 'void' ? '#ffe04d' : C.kind === 'points' ? '#8fd0ff' : '#c9e86b';
  for (const d of [-1, 1]) for (const k of [0, 1]) L([[d * 14, 8 + k * 4], [d * 33, 5 + k * 7]], C.kind === 'void' ? '#cfc6e6' : '#5a5068', 1.1);
  const mouth = (...pts: P[]): void => L(curve(pts), ink);
  const w3 = (): void => {
    mouth([-7, 10], [-4, 13], [0, 10]);
    mouth([0, 10], [4, 13], [7, 10]);
  };
  F(poly([-3.8, 4], [3.8, 4], [0, 8]), '#f0768b');
  // each face has its eyes at +-10
  const faces: Record<Face, () => void> = {
    unimpressed() {
      for (const d of [-1, 1]) {
        D(d * 10, -2, 7.4, 6.6, '#fffef6');
        D(d * 10 + 1.5, -0.4, 5.2, 5.2, eye);
        D(d * 10 + 1.5, 0, 2.2, 4.4);
        F(poly([d * 10 - 9, -10], [d * 10 + 9, -10], [d * 10 + 9, -2.6], [d * 10 - 9, -2.6]), C.kind === 'points' ? C.mark : C.fur);
        L([[d * 10 - 8, -2.6], [d * 10 + 8, -2.6]], ink, 2.6);
      }
      mouth([-7, 13.5], [0, 11.5], [7, 13.5]);
    },
    derp() {
      D(-10, -4, 9, 9.6, '#fffef6');
      D(-14, -2, 4, 4.4);
      D(11, -3, 7, 7.4, '#fffef6');
      D(13.5, -6, 3.4, 3.6);
      F(tube([[2, 11], [4, 21]], 8.5, 8), '#ff7f98');
      L([[3, 12], [3.6, 18]], '#d9506c', 1.4);
      mouth([-9, 9.5], [0, 12.5], [9, 9.5]);
    },
    huge() {
      for (const d of [-1, 1]) {
        D(d * 11, -3, 9.8, 10.6, eye);
        D(d * 11, -2.6, 8.2, 9.2, '#1c1428');
        D(d * 11 - 3, -6.4, 3.1, 3.1, '#ffffff');
        D(d * 11 + 3.4, 1.2, 1.6, 1.6, '#ffffff');
      }
      w3();
    },
    smug() {
      for (const d of [-1, 1]) L(curve([[d * 10 - 7, -1], [d * 10, -6.5], [d * 10 + 7, -1]]), ink, 3);
      mouth([-8, 9.5], [0, 12.6], [11, 7]);
      L([[5, -14], [15, -17]], ink, 2.2);
    },
    shocked() {
      for (const d of [-1, 1]) {
        D(d * 11, -4, 9.6, 10.4, ink);
        D(d * 11, -4, 8.4, 9.2, '#fffef6');
        D(d * 11, -4, 2, 2.6);
      }
      D(0, 14.5, 4.4, 5.6, '#7a2740');
      D(0, 17, 2.8, 2.4, '#ff8fa3');
    },
    dots() {
      for (const d of [-1, 1]) D(d * 10, -1, 3.4, 3.8, ink);
      w3();
    },
    asleep() {
      for (const d of [-1, 1]) L(curve([[d * 10 - 6.5, -2], [d * 10, 2.4], [d * 10 + 6.5, -2]]), ink, 2.7);
      w3();
    },
  };
  faces[face]();
  const hats: Record<string, () => void> = {
    party() {
      S(poly([-12, -19], [12, -21], [3, -53]), '#ff5d8f');
      F(poly([-9, -28], [9, -30], [7, -36], [-6, -34]), '#ffe04d');
      S(ell(3, -54, 5, 5), '#4fd1ff');
    },
    propeller() {
      S(blob([-17, -16], [-13, -30], [0, -35], [13, -30], [17, -16], [0, -19]), '#ff5a4a');
      F(blob([-5, -17], [-4, -31], [0, -34], [4, -31], [5, -17]), '#ffe04d');
      L([[0, -34], [0, -42]], '#594d6b', 3);
      const w = 21 * Math.abs(Math.cos(f * TAU + 0.5)) + 3;
      S(ell(-w / 2, -42, w / 2 + 1, 3.4), '#4fd1ff');
      S(ell(w / 2, -42, w / 2 + 1, 3.4), '#3ddc84');
    },
    cowboy() {
      S(blob([-37, -21], [-22, -17], [0, -15], [22, -17], [37, -21], [28, -11], [0, -8], [-28, -11]), '#a8683a');
      S(blob([-17, -15], [-15, -36], [-6, -39], [0, -34], [6, -39], [15, -36], [17, -15]), '#bd7a45');
      F(poly([-16, -21], [16, -21], [17, -15], [-17, -15]), '#5a3320');
    },
    saucepan() {
      S(rr(18, -31, 35, 6, 3), '#4a4458');
      S(poly([-21, -15], [21, -15], [23, -39], [-23, -39]), '#aeb8c8');
      F(rr(-23, -39, 46, 5, 2), '#dde4ee');
    },
    fish() {
      S(poly([-24, -25], [-41, -36], [-38, -16]), '#ff9a52');
      S(blob([-29, -25], [-8, -36], [16, -33], [29, -23], [14, -15], [-8, -15]), '#ffb067');
      D(18, -26, 3.4, 3.4, '#ffffff');
      D(18.6, -26, 1.7, 1.7);
      L([[4, -31], [1, -25], [4, -19]], '#d9702a', 2);
    },
    cone() {
      S(poly([-22, 15], [22, 15], [25, 22], [-25, 22]), '#a9dcec');
    },
  };
  hats[top]?.();
}
