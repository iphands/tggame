/**
 * Where a bucket fill goes when the line around a shape has a gap in it. The colour is spread
 * with a ball instead of a single pixel: a ball wider than the gap stays inside. What the ball
 * cannot reach (corners, the last bit before the line) is then shared out between the inside
 * and the outside, widest places first, so the two meet at the narrowest part of the gap.
 *
 * Pure functions over a page of `w * h` pixels where 1 means "the colour may go here".
 */

/** The gaps tried, narrowest first, in page units. */
const GAPS = [6, 8, 11, 14, 18, 22];
/**
 * Added to the gap that was needed: screens draw soft edges a little differently, and one that
 * is only just closed for the drawer must not be open for somebody else.
 */
const SPARE = 2;
/** The widest gap any fill closes. */
export const MAX_GAP = GAPS[GAPS.length - 1] + SPARE;
/** A room has to be this many times as wide as the ball, or a wobbly road would be cut into pieces. */
const ROOMY = 2;
/** A leak that stays on the page counts as one when the room is at most this part of all it covered. */
const SMALL_PART = 1 / 4;

/** Distances are kept in thirds of a pixel: 3 for a step across, 4 for a diagonal one. */
const STEP = 3;
const DIAGONAL = 4;

/** An area as a mask of the page (1 = in it), with its size and the page sides it touches (a bit each). */
type Area = { mask: Uint8Array; size: number; sides: number };

/** The page with a closed border of one pixel around it, so nothing below has to look out for the edge. */
type Page = { w: number; h: number; W: number; open: Uint8Array };

function framed(open: Uint8Array, w: number, h: number): Page {
  const W = w + 2;
  const out = new Uint8Array(W * (h + 2));
  for (let y = 0; y < h; y++) out.set(open.subarray(y * w, (y + 1) * w), (y + 1) * W + 1);
  return { w, h, W, open: out };
}

function unframed(page: Page, mask: Uint8Array): Uint8Array {
  const { w, h, W } = page;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) out.set(mask.subarray((y + 1) * W + 1, (y + 1) * W + 1 + w), y * w);
  return out;
}

const seedOf = (page: Page, x: number, y: number): number => (y + 1) * page.W + x + 1;

/** Every pixel joined to `seed` for which `limit[p] >= least`, marked 1 in `mask`. Returns how many. */
function spread(W: number, limit: Uint8Array | Uint16Array, least: number, seed: number, mask: Uint8Array): number {
  if (limit[seed] < least) return 0;
  const stack = [seed];
  let size = 0;
  while (stack.length) {
    const p = stack.pop()!;
    if (mask[p]) continue;
    let l = p;
    while (!mask[l - 1] && limit[l - 1] >= least) l--;
    let r = p;
    while (!mask[r + 1] && limit[r + 1] >= least) r++;
    // one entry for each run of pixels above and below, not one for each pixel
    let up = false;
    let down = false;
    for (let q = l; q <= r; q++) {
      mask[q] = 1;
      const u = !mask[q - W] && limit[q - W] >= least;
      if (u && !up) stack.push(q - W);
      up = u;
      const d = !mask[q + W] && limit[q + W] >= least;
      if (d && !down) stack.push(q + W);
      down = d;
    }
    size += r - l + 1;
  }
  return size;
}

function sidesOf({ w, h, W }: Page, mask: Uint8Array): number {
  let sides = 0;
  for (let x = 1; x <= w; x++) {
    if (mask[W + x] === 1) sides |= 1;
    if (mask[h * W + x] === 1) sides |= 2;
  }
  for (let y = 1; y <= h; y++) {
    if (mask[y * W + 1] === 1) sides |= 4;
    if (mask[y * W + w] === 1) sides |= 8;
  }
  return sides;
}

/** How far each open pixel is from the nearest closed one, the page's edge included. */
function distances({ w, h, W, open }: Page): Uint16Array {
  const d = new Uint16Array(open.length);
  for (let y = 1; y <= h; y++)
    for (let p = y * W + 1, end = p + w; p < end; p++)
      if (open[p]) d[p] = Math.min(d[p - 1] + STEP, d[p - W] + STEP, d[p - W - 1] + DIAGONAL, d[p - W + 1] + DIAGONAL);
  for (let y = h; y >= 1; y--)
    for (let p = y * W + w, end = p - w; p > end; p--)
      if (open[p]) d[p] = Math.min(d[p], d[p + 1] + STEP, d[p + W] + STEP, d[p + W + 1] + DIAGONAL, d[p + W - 1] + DIAGONAL);
  return d;
}

/** Pixels waiting for their turn, the ones with the most room around them first. */
class Widest {
  private readonly rows: number[][];
  private readonly heads: number[];
  private top = 0;

  constructor(levels: number) {
    this.rows = Array.from({ length: levels }, () => []);
    this.heads = new Array(levels).fill(0);
  }

  push(p: number, level: number): void {
    this.rows[level].push(p);
    if (level > this.top) this.top = level;
  }

  /** -1 when nothing is left. */
  pop(): number {
    while (this.top > 0 && this.heads[this.top] >= this.rows[this.top].length) this.top--;
    const at = this.heads[this.top];
    if (at >= this.rows[this.top].length) return -1;
    this.heads[this.top]++;
    return this.rows[this.top][at];
  }
}

/** What a ball needs around its middle to pass, in the units of `distances`. */
const needed = (gap: number): number => Math.ceil((gap / 2) * STEP);

/** The nearest place to `seed` where the ball fits, by the widest way there; -1 when there is none. */
function settle(W: number, dist: Uint16Array, least: number, seed: number): number {
  if (dist[seed] >= least) return seed;
  if (!dist[seed]) return -1;
  const seen = new Uint8Array(dist.length);
  const queue = new Widest(least);
  seen[seed] = 1;
  queue.push(seed, dist[seed]);
  for (let p = queue.pop(); p >= 0; p = queue.pop()) {
    for (const q of [p - 1, p + 1, p - W, p + W]) {
      if (seen[q] || !dist[q]) continue;
      if (dist[q] >= least) return q;
      seen[q] = 1;
      queue.push(q, dist[q]);
    }
  }
  return -1;
}

/**
 * Give the pixels no ball reaches to the inside or the outside. `mask` comes in with 1 wherever
 * the ball got from the tapped spot and goes out with the whole room as 1 and the rest as 2.
 */
function share({ W }: Page, dist: Uint16Array, least: number, mask: Uint8Array): void {
  for (let p = 0; p < dist.length; p++) if (dist[p] >= least && !mask[p]) mask[p] = 2;
  const queue = new Widest(least);
  for (let p = 0; p < dist.length; p++) {
    if (!dist[p] || dist[p] >= least) continue;
    const n = dist[p - 1] >= least ? p - 1 : dist[p + 1] >= least ? p + 1 : dist[p - W] >= least ? p - W : dist[p + W] >= least ? p + W : 0;
    if (!n) continue; // no place beside it where the ball fits: its turn comes from its neighbours
    mask[p] = mask[n];
    queue.push(p, dist[p]);
  }
  for (let p = queue.pop(); p >= 0; p = queue.pop()) {
    for (const q of [p - 1, p + 1, p - W, p + W]) {
      if (mask[q] || !dist[q]) continue;
      mask[q] = mask[p];
      queue.push(q, dist[q]);
    }
  }
}

/** The room around `seed` with every gap up to `gap` closed; null when no ball that size fits in it. */
function room(page: Page, dist: Uint16Array, seed: number, gap: number): Uint8Array | null {
  const least = needed(gap);
  const start = settle(page.W, dist, least, seed);
  if (start < 0) return null;
  const mask = new Uint8Array(dist.length);
  spread(page.W, dist, least, start, mask);
  share(page, dist, least, mask);
  return mask;
}

/**
 * The area a fill at `x, y` covers, as a mask of the page (1 = covered), with every gap up to
 * `gap` closed. 0 closes nothing: the colour goes wherever a single pixel can.
 */
export function areaAt(open: Uint8Array, w: number, h: number, x: number, y: number, gap: number): Uint8Array {
  const page = framed(open, w, h);
  const seed = seedOf(page, x, y);
  let mask = gap > 0 ? room(page, distances(page), seed, Math.min(gap, MAX_GAP)) : null;
  if (!mask) {
    mask = new Uint8Array(page.open.length);
    spread(page.W, page.open, 1, seed, mask);
  }
  for (let p = 0; p < mask.length; p++) if (mask[p] !== 1) mask[p] = 0;
  return unframed(page, mask);
}

/**
 * The gap to close for a fill at `x, y`: the narrowest that keeps in a colour that would have
 * leaked, plus a little to spare; 0 when nothing leaks or nothing that narrow would hold it.
 *
 * A leak is a fill that gets to a side of the page the room itself does not touch. On `paper`
 * it is also one that stays on the page but covers far more than the room (an eye open to its
 * face); not on ink, where that is only a blob on the end of a line.
 */
export function gapAt(open: Uint8Array, w: number, h: number, x: number, y: number, paper: boolean): number {
  const page = framed(open, w, h);
  const { W } = page;
  const seed = seedOf(page, x, y);
  const all: Area = { mask: new Uint8Array(page.open.length), size: 0, sides: 0 };
  all.size = spread(W, page.open, 1, seed, all.mask);
  all.sides = sidesOf(page, all.mask);
  if (!all.size || (!all.sides && !paper)) return 0;

  // from here on nothing matters but what the plain fill reaches
  const inside: Page = { ...page, open: all.mask };
  const dist = distances(inside);

  /** null: no ball this size or larger will do. */
  const holds = (gap: number): boolean | null => {
    const least = needed(gap);
    const start = settle(W, dist, least, seed);
    if (start < 0) return null;
    const mask = new Uint8Array(dist.length);
    const reached = spread(W, dist, least, start, mask);
    let fits = 0;
    let widest = 0;
    for (let p = 0; p < dist.length; p++) {
      if (dist[p] < least) continue;
      fits++;
      if (mask[p] && dist[p] > widest) widest = dist[p];
    }
    if (widest < least * ROOMY) return null;
    if (reached === fits) return false; // the ball gets everywhere the colour does
    share(inside, dist, least, mask);
    if (mask[seed] !== 1) return false;
    if (all.sides & ~sidesOf(inside, mask)) return true;
    let size = 0;
    for (let p = 0; p < mask.length; p++) if (mask[p] === 1) size++;
    return paper && size <= all.size * SMALL_PART;
  };

  for (const gap of GAPS) {
    const held = holds(gap);
    if (held === null) return 0;
    if (held) return holds(gap + SPARE) ? gap + SPARE : gap;
  }
  return 0;
}
