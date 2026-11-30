/**
 * A small photo down to a few numbered colours. Colours are compared in Lab, where equal
 * distances look about equally different, so a face keeps its features and a sky does not eat
 * the palette. The same pixels always give the same picture.
 */

export interface Quantized {
  /** `#rrggbb`, most used first. Empty when every pixel was see-through. */
  palette: string[];
  /** 0 for a see-through pixel, else the colour number. */
  cells: Uint8Array;
}

/** Colours closer than this (Lab distance) are one colour: two numbers nobody could tell apart. */
const TWIN = 7;
/** A colour on fewer than this share of the cells is folded into its nearest neighbour. */
const RARE = 0.004;
/** Passes of settling the colours after the first cut. */
const SETTLE = 4;

// ---- colour spaces

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const labF = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const labInv = (t: number): number => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);

function rgbToLab(r: number, g: number, b: number, out: Float32Array, o: number): void {
  const R = toLinear(r / 255);
  const G = toLinear(g / 255);
  const B = toLinear(b / 255);
  const x = labF((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = labF(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = labF((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  out[o] = 116 * y - 16;
  out[o + 1] = 500 * (x - y);
  out[o + 2] = 200 * (y - z);
}

function labToHex(L: number, a: number, b: number): string {
  const y = (L + 16) / 116;
  const X = labInv(y + a / 500) * 0.95047;
  const Y = labInv(y);
  const Z = labInv(y - b / 200) * 1.08883;
  const chan = (v: number): string =>
    Math.round(Math.min(1, Math.max(0, fromLinear(v))) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${chan(3.2406 * X - 1.5372 * Y - 0.4986 * Z)}${chan(-0.9689 * X + 1.8758 * Y + 0.0415 * Z)}${chan(0.0557 * X - 0.204 * Y + 1.057 * Z)}`;
}

// ---- the cut

interface Centre {
  L: number;
  a: number;
  b: number;
  n: number;
}

/** Median cut: keep halving the box that is both big and spread out, along its widest side. */
function cut(lab: Float32Array, pixels: Int32Array, max: number): Centre[] {
  const boxes: Int32Array[] = [pixels];
  const spread = (box: Int32Array): { chan: number; range: number } => {
    let chan = 0;
    let range = 0;
    for (let c = 0; c < 3; c++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < box.length; i++) {
        const v = lab[box[i] * 3 + c];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (hi - lo > range) {
        range = hi - lo;
        chan = c;
      }
    }
    return { chan, range };
  };
  while (boxes.length < max) {
    let pick = -1;
    let pickChan = 0;
    let best = 0;
    boxes.forEach((box, bi) => {
      const { chan, range } = spread(box);
      const score = range * Math.sqrt(box.length);
      if (range > 0 && score > best) {
        best = score;
        pick = bi;
        pickChan = chan;
      }
    });
    if (pick < 0) break;
    const box = boxes[pick];
    box.sort((p, q) => lab[p * 3 + pickChan] - lab[q * 3 + pickChan] || p - q);
    const mid = box.length >> 1;
    boxes[pick] = box.subarray(0, mid);
    boxes.push(box.subarray(mid));
  }
  return boxes.map((box) => {
    const c = { L: 0, a: 0, b: 0, n: box.length };
    for (let i = 0; i < box.length; i++) {
      c.L += lab[box[i] * 3];
      c.a += lab[box[i] * 3 + 1];
      c.b += lab[box[i] * 3 + 2];
    }
    c.L /= c.n;
    c.a /= c.n;
    c.b /= c.n;
    return c;
  });
}

const dist2 = (p: Centre, q: Centre): number => (p.L - q.L) ** 2 + (p.a - q.a) ** 2 + (p.b - q.b) ** 2;

/** Gives every pixel its nearest centre, then moves each centre to the middle of its pixels. */
function settle(lab: Float32Array, pixels: Int32Array, centres: Centre[], owner: Uint8Array): Centre[] {
  const sums = centres.map(() => ({ L: 0, a: 0, b: 0, n: 0 }));
  for (let i = 0; i < pixels.length; i++) {
    const o = pixels[i] * 3;
    let best = 0;
    let bestD = Infinity;
    for (let c = 0; c < centres.length; c++) {
      const k = centres[c];
      const d = (lab[o] - k.L) ** 2 + (lab[o + 1] - k.a) ** 2 + (lab[o + 2] - k.b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    owner[pixels[i]] = best;
    const s = sums[best];
    s.L += lab[o];
    s.a += lab[o + 1];
    s.b += lab[o + 2];
    s.n++;
  }
  return sums.map((s, c) => (s.n ? { L: s.L / s.n, a: s.a / s.n, b: s.b / s.n, n: s.n } : { ...centres[c], n: 0 }));
}

/** Folds the two closest centres together while any two are twins. */
function mergeTwins(centres: Centre[]): Centre[] {
  const out = centres.slice();
  for (;;) {
    let bi = -1;
    let bj = -1;
    let best = TWIN * TWIN;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const d = dist2(out[i], out[j]);
        if (d < best) {
          best = d;
          bi = i;
          bj = j;
        }
      }
    }
    if (bi < 0) return out;
    const p = out[bi];
    const q = out[bj];
    const n = p.n + q.n;
    out[bi] = { L: (p.L * p.n + q.L * q.n) / n, a: (p.a * p.n + q.a * q.n) / n, b: (p.b * p.n + q.b * q.n) / n, n };
    out.splice(bj, 1);
  }
}

/**
 * `rgba` is `w * h` pixels, four bytes each. A pixel less than half opaque becomes an empty cell.
 * At most `maxColours` colours come back, often fewer.
 */
export function quantize(rgba: ArrayLike<number>, w: number, h: number, maxColours: number): Quantized {
  const n = w * h;
  const cells = new Uint8Array(n);
  const lab = new Float32Array(n * 3);
  const list: number[] = [];
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] < 128) continue;
    rgbToLab(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], lab, i * 3);
    list.push(i);
  }
  if (!list.length) return { palette: [], cells };
  const pixels = Int32Array.from(list);
  const owner = new Uint8Array(n);

  let centres = cut(lab, pixels.slice(), Math.max(1, Math.min(maxColours, 255)));
  for (let pass = 0; pass < SETTLE; pass++) centres = settle(lab, pixels, centres, owner).filter((c) => c.n > 0);
  centres = mergeTwins(centres);
  centres = settle(lab, pixels, centres, owner).filter((c) => c.n > 0);
  const rare = Math.max(2, pixels.length * RARE);
  const kept = centres.filter((c) => c.n >= rare);
  if (kept.length && kept.length < centres.length) centres = kept;
  settle(lab, pixels, centres, owner);

  // a lone cell ringed by one other colour is noise from the photo, and a chore to colour
  const smooth = owner.slice();
  const opaque = (i: number): boolean => rgba[i * 4 + 3] >= 128;
  for (const i of pixels) {
    const x = i % w;
    const near: number[] = [];
    if (x > 0 && opaque(i - 1)) near.push(owner[i - 1]);
    if (x < w - 1 && opaque(i + 1)) near.push(owner[i + 1]);
    if (i >= w && opaque(i - w)) near.push(owner[i - w]);
    if (i + w < n && opaque(i + w)) near.push(owner[i + w]);
    if (near.length >= 3 && near.every((c) => c === near[0]) && near[0] !== owner[i]) smooth[i] = near[0];
  }

  // number the colours, most used first
  const used = new Uint32Array(centres.length);
  for (const i of pixels) used[smooth[i]]++;
  const order = centres.map((_, c) => c).filter((c) => used[c] > 0).sort((p, q) => used[q] - used[p] || p - q);
  const number = new Uint8Array(centres.length);
  order.forEach((c, k) => (number[c] = k + 1));
  for (const i of pixels) cells[i] = number[smooth[i]];
  return { palette: order.map((c) => labToHex(centres[c].L, centres[c].a, centres[c].b)), cells };
}
