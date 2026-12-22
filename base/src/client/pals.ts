/**
 * Jean Ralphio and Obie, two real pets, drawn in code from what they really look like. More than
 * one game is about them, and they must be the same two in every one.
 *
 * **Jean Ralphio** (the cat): a big long-haired grey and white tuxedo, something of a Maine Coon.
 * Slate grey, a white ruff, white paws and a white chin, tufted ears, green eyes, a black nose.
 * His upper lip is white on his right and grey on his left: keep it so.
 * **Obie** (the dog): a small Havanese and Maltese mix, no bigger than the cat. Dark grey curls,
 * nearly black floppy ears, a scruffy paler muzzle, a white bib, a plume of a tail with a dark tip.
 *
 * From above, an animal is parts (tail, paws, body, head), each to be baked once by a renderer and
 * turned to the way it faces, so each is painted with the nose toward +x and "its right" toward
 * +y. A head is painted as a portrait, looking out of the picture (`face`), and the one from above
 * is that same portrait turned: so his white lip is on the same side everywhere.
 */
export const CAT = 0;
export const DOG = 1;
export type Kind = typeof CAT | typeof DOG;
/** Looking at you; eyes screwed up; smiling with them shut; or shut only for a moment. */
export type Mood = 'calm' | 'itchy' | 'happy' | 'blink';

/** What they are called, and half the length and half the width of each body, in the units they are drawn in. */
export const PALS = [
  { name: 'Jean Ralphio', a: 100, b: 48 },
  { name: 'Obie', a: 98, b: 51 },
] as const;

type Ctx = CanvasRenderingContext2D;

const INK = '#22242e';

/** Their coats, and a collar each, so two grey animals are told apart across a room. */
export const COATS = [
  { fur: '#868b96', dark: '#686d79', deep: '#535763', light: '#a6abb4', white: '#fbfaf6', collar: '#2fd3c0', dry: '#d9b3a6' },
  { fur: '#5d5e66', dark: '#46474f', deep: '#2c2d34', light: '#85868d', white: '#f1eee6', collar: '#ff5d3d', dry: '#c69c90' },
] as const;

/** A steady little source of chance, so a coat is the same on every screen. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** An oval with a coat's edge: long points of hair (`curl` false) or round curls. */
function furry(g: Ctx, x: number, y: number, rx: number, ry: number, n: number, out: number, seed: number, curl: boolean, sweep = 0): void {
  const r = dice(seed);
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const px = x + Math.cos(a) * rx;
    const py = y + Math.sin(a) * ry;
    if (i === 0) {
      g.moveTo(px, py);
      continue;
    }
    const mid = ((i - 0.5) / n) * Math.PI * 2;
    const o = out * (curl ? 1 : 0.35 + r() * 1.1);
    const tip = mid + sweep / n;
    const mx = x + Math.cos(tip) * (rx + o);
    const my = y + Math.sin(tip) * (ry + o);
    if (curl) g.quadraticCurveTo(x + Math.cos(mid) * (rx + o * 1.7), y + Math.sin(mid) * (ry + o * 1.7), px, py);
    else {
      g.lineTo(mx, my);
      g.lineTo(px, py);
    }
  }
  g.closePath();
}

function inked(g: Ctx, fill: string, w = 3): void {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.fillStyle = fill;
  g.fill();
  if (w) {
    g.lineWidth = w;
    g.strokeStyle = INK;
    g.stroke();
  }
}

/** Little curls, or strands lying back along the coat, scattered over an oval. */
function coat(g: Ctx, rx: number, ry: number, n: number, seed: number, curl: boolean, colors: readonly string[], x0 = 0): void {
  const r = dice(seed);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.92;
    const x = x0 + Math.cos(a) * rx * d;
    const y = Math.sin(a) * ry * d;
    g.strokeStyle = colors[i % colors.length];
    g.lineWidth = curl ? 2 : 1.8;
    g.beginPath();
    if (curl) g.arc(x, y, 3 + r() * 2.6, r() * 6, r() * 6 + 3.4);
    else {
      const l = 8 + r() * 10;
      g.moveTo(x, y);
      g.quadraticCurveTo(x - l * 0.6, y + (y / ry) * 1.5, x - l, y + (y / ry) * 5);
    }
    g.stroke();
  }
}

// ---------------------------------------------------------------- in the yard: seen from above, nose to +x

/** Room for each part, in world units about the animal's middle (a tail's: about where it joins; a paw's: its own). */
export const PET_BOX = {
  body: { x0: -122, y0: -72, x1: 122, y1: 72 },
  head: { x0: -62, y0: -66, x1: 62, y1: 66 },
  tail: { x0: -112, y0: -46, x1: 16, y1: 46 },
  paw: { x0: -20, y0: -16, x1: 20, y1: 16 },
};
/** Where the head sits and the tail joins, and how big a head is against its portrait. */
export const HEAD_AT = [106, 102] as const;
export const TAIL_AT = [-90, -84] as const;
const HEAD_SIZE = [0.66, 0.66] as const;
/** The paws' places, along and across: the front pair, then the back. */
export const PAWS: readonly (readonly [number, number])[] = [[58, -44], [58, 44], [-58, -44], [-58, 44]];

export function petBody(g: Ctx, kind: Kind): void {
  const c = COATS[kind];
  const { a, b } = PALS[kind];
  if (kind === CAT) {
    furry(g, 0, 0, a - 4, b - 1, 46, 8, 11, false, -2.4);
    inked(g, c.fur);
    g.save();
    g.clip();
    // the darker saddle down his back, and a paler flank
    g.fillStyle = c.dark;
    g.beginPath();
    g.ellipse(-10, 0, a * 0.95, b * 0.52, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.5;
    g.fillStyle = c.deep;
    g.beginPath();
    g.ellipse(-22, 0, a * 0.72, b * 0.22, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    coat(g, a, b, 170, 5, false, [c.light, c.deep, c.dark]);
    g.restore();
    // the white ruff, all round his neck
    const r = dice(3);
    const edge: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const y = -b - 3 + ((2 * b + 6) * i) / 12;
      const x = 38 + 12 * Math.cos((y / b) * 1.4);
      edge.push([x - 4 - r() * 10, y], [x + 4, y + 3.6]);
    }
    g.beginPath();
    g.moveTo(84, -b * 0.62);
    for (const [x, y] of edge) g.lineTo(x, y);
    g.lineTo(84, b * 0.62);
    g.closePath();
    inked(g, c.white, 2.5);
  } else {
    furry(g, 0, 0, a - 6, b - 3, 25, 7, 21, true);
    inked(g, c.fur);
    g.save();
    g.clip();
    g.fillStyle = c.dark;
    g.globalAlpha = 0.75;
    g.beginPath();
    g.ellipse(-12, 0, a * 0.8, b * 0.55, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    coat(g, a, b, 190, 9, true, [c.light, c.deep, c.dark, c.light]);
    g.restore();
  }
  // the collar, so they are told apart from across the room
  g.lineCap = 'round';
  g.beginPath();
  g.ellipse(26, 0, kind === CAT ? 35 : 30, b - 3, 0, -1.02, 1.02);
  g.lineWidth = 12;
  g.strokeStyle = INK;
  g.stroke();
  g.lineWidth = 7;
  g.strokeStyle = c.collar;
  g.stroke();
}

export function petTail(g: Ctx, kind: Kind): void {
  const c = COATS[kind];
  const curl = kind === DOG;
  g.beginPath();
  if (curl) {
    // a plume of curls
    const lumps: [number, number, number][] = [[-10, 0, 13], [-28, -4, 17], [-47, -5, 20], [-66, -2, 20], [-83, 5, 16]];
    for (const [x, y, r] of lumps) {
      furry(g, x, y, r, r, 9, 4, 7 + r, true);
      g.lineWidth = 6;
      g.strokeStyle = INK;
      g.stroke();
    }
    lumps.forEach(([x, y, r], i) => {
      furry(g, x, y, r, r, 9, 4, 7 + r, true);
      inked(g, i === 4 ? c.deep : i === 3 ? c.dark : c.light, 0);
    });
    g.save();
    g.beginPath();
    g.rect(-100, -40, 110, 80);
    g.clip();
    coat(g, 36, 13, 26, 31, true, [c.fur, c.dark, c.white], -42);
    g.restore();
    return;
  }
  // a bottle brush, thickest near the end
  const r = dice(17);
  const pts: [number, number][] = [];
  const wide = (t: number): number => 5 + 5 * (1 - t) + 23 * Math.sin(Math.pow(t, 1.25) * Math.PI);
  for (let i = 0; i <= 13; i++) {
    const t = i / 13;
    pts.push([8 - t * 104, -wide(t)], [8 - t * 104 - 9, -wide(t) - 3 - r() * 4]);
  }
  pts.push([-107, 0]);
  for (let i = 13; i >= 0; i--) {
    const t = i / 13;
    pts.push([8 - t * 104 - 9, wide(t) + 3 + r() * 4], [8 - t * 104, wide(t)]);
  }
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  inked(g, c.dark);
  g.save();
  g.clip();
  coat(g, 50, 26, 70, 13, false, [c.fur, c.deep, c.light], -46);
  g.restore();
}

export function petPaw(g: Ctx, kind: Kind): void {
  const c = COATS[kind];
  if (kind === CAT) {
    g.beginPath();
    g.ellipse(0, 0, 15, 11, 0, 0, Math.PI * 2);
    inked(g, c.white);
  } else {
    furry(g, 0, 0, 12, 9, 9, 3.5, 6, true);
    inked(g, c.light);
  }
  g.lineWidth = 2;
  g.strokeStyle = INK;
  for (const y of [-3.5, 3.5]) {
    g.beginPath();
    g.moveTo(8, y);
    g.lineTo(13, y);
    g.stroke();
  }
}

/** The head from above: the portrait, laid down with its nose toward +x. (`happy`: eyes shut.) */
export function petHead(g: Ctx, kind: Kind, mood: Mood = 'calm', ears = true): void {
  g.save();
  g.rotate(-Math.PI / 2);
  g.scale(HEAD_SIZE[kind], HEAD_SIZE[kind]);
  face(g, kind, mood, false, ears);
  g.restore();
}

/**
 * One ear by itself, in the same place about the same point as on the head from above, for a
 * renderer that moves them (with a `petHead` painted without). His go under the head, Obie's over it.
 */
export function petEar(g: Ctx, kind: Kind, side: -1 | 1): void {
  g.save();
  g.rotate(-Math.PI / 2);
  g.scale(HEAD_SIZE[kind], HEAD_SIZE[kind]);
  (kind === CAT ? catEar : dogEar)(g, side);
  g.restore();
}
/** Where each ear of a head from above is hinged: along, and across toward `side` -1 (the other's is the other way). */
export const EAR_AT = [[-18, 31], [-25, 31]] as const;

// ---------------------------------------------------------------- portraits: about 180 across, looking at you

/** Room for a portrait. */
export const FACE_BOX = { x0: -92, y0: -92, x1: 92, y1: 92 };

/** `bust`: with the white fur under the chin (from above it is under the head, out of sight). */
export function face(g: Ctx, kind: Kind, mood: Mood = 'calm', bust = true, ears = true): void {
  if (kind === CAT) jeanRalphio(g, mood, bust, ears);
  else obie(g, mood, bust, ears);
}

/** A pair of strokes for eyes shut tight (itchy), in a smile, or only for a moment. */
function shutEyes(g: Ctx, x: number, y: number, mood: Mood): void {
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.strokeStyle = INK;
  for (const s of [-1, 1]) {
    g.beginPath();
    if (mood === 'happy') g.arc(s * x, y + 4, 11, Math.PI * 1.12, Math.PI * 1.88);
    else if (mood === 'blink') g.arc(s * x, y - 6, 12, Math.PI * 0.14, Math.PI * 0.86);
    else {
      g.moveTo(s * (x + 11), y - 7);
      g.lineTo(s * (x - 8), y + 1);
      g.lineTo(s * (x + 11), y + 8);
    }
    g.stroke();
  }
}

/** Big ears set wide, with tufts at their tips. */
function catEar(g: Ctx, s: -1 | 1): void {
  const c = COATS[CAT];
  g.beginPath();
  g.moveTo(s * 20, -40);
  g.quadraticCurveTo(s * 44, -74, s * 66, -82);
  g.lineTo(s * 72, -90);
  g.lineTo(s * 73, -76);
  g.quadraticCurveTo(s * 76, -44, s * 60, -10);
  g.closePath();
  inked(g, c.dark, 4);
  g.beginPath();
  g.moveTo(s * 36, -42);
  g.quadraticCurveTo(s * 50, -64, s * 65, -72);
  g.quadraticCurveTo(s * 67, -46, s * 57, -22);
  g.closePath();
  inked(g, '#c9a7a6', 0);
  // the hair in them
  g.lineWidth = 2.5;
  g.strokeStyle = c.light;
  for (const [x, y] of [[44, -52], [50, -58], [54, -46]]) {
    g.beginPath();
    g.moveTo(s * (x - 6), y + 22);
    g.lineTo(s * x, y);
    g.stroke();
  }
}

/** Long ears, nearly black, hanging either side in waves. */
function dogEar(g: Ctx, s: -1 | 1): void {
  const c = COATS[DOG];
  g.beginPath();
  g.moveTo(s * 34, -44);
  g.quadraticCurveTo(s * 66, -54, s * 74, -22);
  g.quadraticCurveTo(s * 88, -4, s * 80, 14);
  g.quadraticCurveTo(s * 90, 32, s * 76, 42);
  g.quadraticCurveTo(s * 70, 56, s * 58, 44);
  g.quadraticCurveTo(s * 46, 44, s * 49, 26);
  g.quadraticCurveTo(s * 40, 8, s * 46, -10);
  g.quadraticCurveTo(s * 36, -24, s * 34, -44);
  g.closePath();
  inked(g, c.deep, 4);
  g.strokeStyle = '#5a5b66';
  g.lineWidth = 3;
  g.lineCap = 'round';
  for (const [x, y] of [[56, -28], [66, -8], [58, 14], [70, 22]]) {
    g.beginPath();
    g.moveTo(s * x, y - 8);
    g.quadraticCurveTo(s * (x + 7), y, s * x, y + 9);
    g.stroke();
  }
}

function jeanRalphio(g: Ctx, mood: Mood, bust: boolean, ears: boolean): void {
  const c = COATS[CAT];
  if (ears) for (const s of [-1, 1] as const) catEar(g, s);
  // the white ruff under his chin, then the head over it
  if (bust) {
    furry(g, 0, 44, 50, 34, 19, 13, 8, false);
    inked(g, c.white, 4);
  }
  furry(g, 0, -4, 60, 48, 25, 9, 12, false);
  inked(g, c.fur, 4);
  g.save();
  g.clip();
  // darker crown with the faint stripes down it, paler round the eyes
  g.fillStyle = c.dark;
  g.beginPath();
  g.ellipse(0, -50, 50, 30, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = c.light;
  g.globalAlpha = 0.55;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(s * 26, -4, 21, 17, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.strokeStyle = c.deep;
  g.lineWidth = 3.5;
  g.lineCap = 'round';
  for (const [x, l] of [[-15, 15], [-5, 20], [5, 20], [15, 15]]) {
    g.beginPath();
    g.moveTo(x, -48);
    g.lineTo(x * 0.75, -48 + l);
    g.stroke();
  }
  g.restore();
  // the muzzle. His right lip (the left of the picture) is white; his left one is grey; the chin is white
  g.beginPath();
  g.ellipse(0, 41, 17, 13, 0, 0, Math.PI * 2);
  inked(g, c.white, 3);
  g.beginPath();
  g.ellipse(15, 28, 18, 14, 0.12, 0, Math.PI * 2);
  inked(g, c.fur, 3);
  g.beginPath();
  g.moveTo(1, 14);
  g.quadraticCurveTo(-9, 12, -15, 16);
  g.quadraticCurveTo(-36, 22, -33, 32);
  g.quadraticCurveTo(-26, 44, -12, 42);
  g.quadraticCurveTo(-1, 40, 0, 30);
  g.closePath();
  inked(g, c.white, 3);
  // the pads his whiskers grow from
  g.fillStyle = 'rgba(34,36,46,.45)';
  for (const [x, y] of [[-17, 27], [-23, 31], [-14, 34], [15, 27], [21, 31], [12, 34]]) {
    g.beginPath();
    g.arc(x, y, 1.5, 0, Math.PI * 2);
    g.fill();
  }
  // the bridge of the nose, paler, and the black nose
  g.fillStyle = c.light;
  g.beginPath();
  g.moveTo(-6, -12);
  g.lineTo(6, -12);
  g.lineTo(9, 12);
  g.lineTo(-9, 12);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(-11, 11);
  g.quadraticCurveTo(0, 6, 11, 11);
  g.quadraticCurveTo(9, 21, 0, 25);
  g.quadraticCurveTo(-9, 21, -11, 11);
  g.closePath();
  inked(g, INK, 1);
  g.fillStyle = 'rgba(255,255,255,.5)';
  g.beginPath();
  g.ellipse(-3, 12.5, 4, 1.8, 0, 0, Math.PI * 2);
  g.fill();
  // eyes: round, green, all pupil
  if (mood !== 'calm') shutEyes(g, 28, -8, mood);
  else
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 28, -8, 14.5, 13.5, s * 0.15, 0, Math.PI * 2);
      inked(g, '#b7cc6a', 4);
      g.beginPath();
      g.ellipse(s * 27.5, -8, 8.5, 10, 0, 0, Math.PI * 2);
      inked(g, '#15161c', 0);
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(s * 27.5 - 3.5, -12, 3.2, 0, Math.PI * 2);
      g.fill();
    }
  // long white whiskers
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  for (const s of [-1, 1]) {
    for (const [y0, x1, y1] of [[27, 84, 14], [31, 88, 31], [35, 80, 48]]) {
      g.beginPath();
      g.moveTo(s * 24, y0);
      g.quadraticCurveTo(s * 56, y0 - 5, s * x1, y1);
      g.stroke();
    }
  }
}

function obie(g: Ctx, mood: Mood, bust: boolean, ears: boolean): void {
  const c = COATS[DOG];
  // the bib
  if (bust) {
    furry(g, 0, 58, 30, 22, 13, 6, 4, true);
    inked(g, c.white, 4);
  }
  // a mop of a head
  furry(g, 0, -4, 53, 51, 18, 8, 15, true);
  inked(g, c.fur, 4);
  g.save();
  g.clip();
  coat(g, 58, 56, 70, 23, true, [c.light, c.dark, c.light, c.deep]);
  g.restore();
  if (ears) for (const s of [-1, 1] as const) dogEar(g, s);
  // the scruffy, paler muzzle, dark round the mouth, with a white wisp on the chin
  furry(g, 0, 46, 14, 11, 9, 5, 5, false);
  inked(g, c.white, 3);
  furry(g, 0, 27, 30, 18, 17, 6, 19, false);
  inked(g, '#9a9893', 3);
  g.fillStyle = c.dark;
  g.beginPath();
  g.ellipse(0, 37, 19, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 26);
  g.lineTo(0, 32);
  g.moveTo(-11, 34);
  g.quadraticCurveTo(-4, 38, 0, 32);
  g.quadraticCurveTo(5, 38, 12, 33);
  g.stroke();
  // the wide black nose
  g.beginPath();
  g.ellipse(0, 16, 14, 10.5, 0, 0, Math.PI * 2);
  inked(g, INK, 1);
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.beginPath();
  g.ellipse(-4, 11.5, 5, 2.4, -0.2, 0, Math.PI * 2);
  g.fill();
  // dark round eyes under shaggy brows
  if (mood !== 'calm') shutEyes(g, 24, -13, mood);
  else
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 24, -12, 10.5, 0, Math.PI * 2);
      inked(g, '#17181d', 3);
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(s * 24 - 3.4, -15.5, 3.4, 0, Math.PI * 2);
      g.moveTo(s * 24 + 5, -9);
      g.arc(s * 24 + 3.5, -9, 1.5, 0, Math.PI * 2);
      g.fill();
    }
  g.strokeStyle = c.light;
  g.lineWidth = 5;
  for (const s of [-1, 1]) {
    for (const k of [0, 1, 2]) {
      g.beginPath();
      g.moveTo(s * (12 + k * 8), -35 + k * 1.5);
      g.quadraticCurveTo(s * (16 + k * 8), -31, s * (18 + k * 8), -26 + k * 3);
      g.stroke();
    }
  }
  // the curl that falls over the forehead
  g.strokeStyle = c.light;
  g.lineWidth = 4;
  for (const x of [-12, 0, 11]) {
    g.beginPath();
    g.arc(x, -42, 7, 0.4, 4.2);
    g.stroke();
  }
}

/** The whole animal from above, with 2D (the join page and the icon): `sway` turns the tail. */
export function drawPet(g: Ctx, kind: Kind, x: number, y: number, a: number, size: number, sway = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(size, size);
  for (const [u, v] of PAWS) {
    g.save();
    g.translate(u, v);
    petPaw(g, kind);
    g.restore();
  }
  g.save();
  g.translate(TAIL_AT[kind], 0);
  g.rotate(sway);
  petTail(g, kind);
  g.restore();
  petBody(g, kind);
  g.translate(HEAD_AT[kind], 0);
  petHead(g, kind);
  g.restore();
}

/** One of their portraits, as an element for the screens around a game. */
export function portrait(kind: Kind, mood: 'calm' | 'itchy' | 'happy' = 'calm', size = 96): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const k = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  c.width = c.height = Math.round(size * k);
  c.style.width = c.style.height = `${size}px`;
  c.className = 'portrait';
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', PALS[kind].name);
  const g = c.getContext('2d')!;
  const s = c.width / (FACE_BOX.x1 - FACE_BOX.x0);
  g.setTransform(s, 0, 0, s, -FACE_BOX.x0 * s, -FACE_BOX.y0 * s);
  face(g, kind, mood);
  return c;
}
