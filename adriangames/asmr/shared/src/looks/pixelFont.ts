/**
 * A bitmap alphabet, and the font file made from it. The game ships no font files, so the Pocket
 * look builds a small TrueType font in memory and hands it to the browser: every button, label and
 * search box is then set in it, with nothing special in the page. Pure: bytes in, bytes out.
 *
 * Seven rows to a letter, the last below the line (for g, j, p, q, y).
 */
const GLYPHS: Record<string, string> = {
  A: '.##.|#..#|#..#|####|#..#|#..#', B: '###.|#..#|###.|#..#|#..#|###.', C: '.##.|#..#|#...|#...|#..#|.##.',
  D: '###.|#..#|#..#|#..#|#..#|###.', E: '####|#...|###.|#...|#...|####', F: '####|#...|###.|#...|#...|#...',
  G: '.###|#...|#...|#.##|#..#|.###', H: '#..#|#..#|####|#..#|#..#|#..#', I: '###|.#.|.#.|.#.|.#.|###',
  J: '..##|...#|...#|...#|#..#|.##.', K: '#..#|#.#.|##..|##..|#.#.|#..#', L: '#...|#...|#...|#...|#...|####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#', N: '#..#|##.#|##.#|#.##|#.##|#..#', O: '.##.|#..#|#..#|#..#|#..#|.##.',
  P: '###.|#..#|#..#|###.|#...|#...', Q: '.##.|#..#|#..#|#..#|#.#.|.#.#', R: '###.|#..#|#..#|###.|#.#.|#..#',
  S: '.###|#...|.##.|...#|...#|###.', T: '#####|..#..|..#..|..#..|..#..|..#..', U: '#..#|#..#|#..#|#..#|#..#|.##.',
  V: '#...#|#...#|#...#|.#.#.|.#.#.|..#..', W: '#...#|#...#|#.#.#|#.#.#|##.##|#...#', X: '#..#|#..#|.##.|.##.|#..#|#..#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..', Z: '####|...#|..#.|.#..|#...|####',
  a: '....|....|.###|#..#|#..#|.###', b: '#...|#...|###.|#..#|#..#|###.', c: '...|...|.##|#..|#..|.##',
  d: '...#|...#|.###|#..#|#..#|.###', e: '....|....|.##.|####|#...|.###', f: '.##|#..|###|#..|#..|#..',
  g: '....|....|.###|#..#|#..#|.###|###.', h: '#...|#...|###.|#..#|#..#|#..#', i: '#|.|#|#|#|#',
  j: '.#|..|.#|.#|.#|.#|#.', k: '#...|#...|#..#|###.|#.#.|#..#', l: '#.|#.|#.|#.|#.|.#',
  m: '.....|.....|####.|#.#.#|#.#.#|#.#.#', n: '....|....|###.|#..#|#..#|#..#', o: '....|....|.##.|#..#|#..#|.##.',
  p: '....|....|###.|#..#|#..#|###.|#...', q: '....|....|.###|#..#|#..#|.###|...#', r: '...|...|#.#|##.|#..|#..',
  s: '...|...|.##|##.|..#|##.', t: '#..|#..|###|#..|#..|.##', u: '....|....|#..#|#..#|#..#|.###',
  v: '...|...|#.#|#.#|#.#|.#.', w: '.....|.....|#.#.#|#.#.#|#.#.#|.#.#.', x: '...|...|#.#|.#.|.#.|#.#',
  y: '....|....|#..#|#..#|#..#|.###|###.', z: '...|...|###|..#|#..|###',
  '0': '.##.|#..#|#.##|##.#|#..#|.##.', '1': '.#.|##.|.#.|.#.|.#.|###', '2': '###.|...#|..#.|.#..|#...|####',
  '3': '###.|...#|.##.|...#|...#|###.', '4': '#..#|#..#|####|...#|...#|...#', '5': '####|#...|###.|...#|...#|###.',
  '6': '.##.|#...|###.|#..#|#..#|.##.', '7': '####|...#|..#.|..#.|.#..|.#..', '8': '.##.|#..#|.##.|#..#|#..#|.##.',
  '9': '.##.|#..#|#..#|.###|...#|.##.',
  '.': '.|.|.|.|.|#', ',': '..|..|..|..|.#|#.', '!': '#|#|#|#|.|#', '?': '###.|...#|..#.|.#..|....|.#..',
  "'": '#|#|.|.|.|.', ':': '.|.|#|.|.|#', '-': '...|...|...|###|...|...', '+': '...|...|.#.|###|.#.|...',
  '=': '...|...|###|...|###|...', '/': '...#|..#.|..#.|.#..|.#..|#...', '(': '.#|#.|#.|#.|#.|.#', ')': '#.|.#|.#|.#|.#|#.',
  '%': '#..#|...#|..#.|.#..|#...|#..#', '&': '.#..|#.#.|.#..|#.##|#.#.|.#.#', '\u2014': '....|....|....|####|....|....',
  '\u2026': '.....|.....|.....|.....|.....|#.#.#', '\u00b7': '.|.|.|#|.|.', '\u2190': '....|.#..|####|.#..|....|....',
};

/** The rows of a letter, `#` for ink. */
export function glyphRows(ch: string): string[] {
  return (GLYPHS[ch] ?? '').split('|').filter(Boolean);
}

export const FONT_CHARS: readonly string[] = Object.keys(GLYPHS);

/** One pixel of a letter, in the font's own units. */
const PX = 128;
const EM = 8 * PX;
const ASCENT = 7 * PX;
const DESCENT = 2 * PX;

type Glyph = { advance: number; rects: [number, number, number, number][] };

/** A letter as boxes: each run of ink along a row is one. */
function boxes(ch: string): Glyph {
  const rows = glyphRows(ch);
  const rects: Glyph['rects'] = [];
  rows.forEach((row, y) => {
    const top = (6 - y) * PX;
    for (const run of row.matchAll(/#+/g)) rects.push([run.index * PX, top - PX, (run.index + run[0].length) * PX, top]);
  });
  return { advance: (rows[0].length + 1) * PX, rects };
}

class Bytes {
  private readonly out: number[] = [];
  u8(...v: number[]): this {
    for (const n of v) this.out.push(n & 255);
    return this;
  }
  u16(...v: number[]): this {
    for (const n of v) this.u8(n >> 8, n);
    return this;
  }
  u32(...v: number[]): this {
    for (const n of v) this.u16(n >>> 16, n);
    return this;
  }
  text(s: string): this {
    return this.u8(...[...s].map((c) => c.charCodeAt(0)));
  }
  add(b: number[]): this {
    for (const n of b) this.out.push(n);
    return this;
  }
  pad(): this {
    while (this.out.length % 4) this.out.push(0);
    return this;
  }
  get bytes(): number[] {
    return this.out;
  }
}

function glyphBytes(g: Glyph): number[] {
  const b = new Bytes();
  if (!g.rects.length) return [];
  const xs = g.rects.flatMap((r) => [r[0], r[2]]);
  const ys = g.rects.flatMap((r) => [r[1], r[3]]);
  b.u16(g.rects.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  g.rects.forEach((_, i) => b.u16(i * 4 + 3));
  b.u16(0); // no hinting
  for (let i = 0; i < g.rects.length * 4; i++) b.u8(1); // every point is on the curve
  const points = g.rects.flatMap(([x0, y0, x1, y1]) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
  for (const axis of [0, 1]) {
    let last = 0;
    for (const p of points) {
      b.u16(p[axis] - last);
      last = p[axis];
    }
  }
  return b.pad().bytes;
}

function sum(bytes: number[]): number {
  let n = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    n = (n + (((bytes[i] << 24) >>> 0) + ((bytes[i + 1] ?? 0) << 16) + ((bytes[i + 2] ?? 0) << 8) + (bytes[i + 3] ?? 0))) >>> 0;
  }
  return n;
}

/** The whole alphabet as a TrueType file. */
export function buildPixelFont(family: string): Uint8Array<ArrayBuffer> {
  const chars = [' ', ...FONT_CHARS].sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
  const missing: Glyph = { advance: 5 * PX, rects: [[0, 0, 4 * PX, 6 * PX]] };
  const glyphs: Glyph[] = [missing, ...chars.map((c) => (c === ' ' ? { advance: 3 * PX, rects: [] } : boxes(c)))];

  const glyf = new Bytes();
  const loca = new Bytes().u32(0);
  for (const g of glyphs) {
    glyf.add(glyphBytes(g));
    loca.u32(glyf.bytes.length);
  }
  const hmtx = new Bytes();
  for (const g of glyphs) hmtx.u16(g.advance, g.rects.length ? Math.min(...g.rects.map((r) => r[0])) : 0);
  const widest = Math.max(...glyphs.map((g) => g.advance));

  // cmap: one segment to a letter, then the one that ends the list.
  const segs = chars.map((c, i) => ({ code: c.charCodeAt(0), glyph: i + 1 }));
  const n = segs.length + 1;
  const pow = 2 ** Math.floor(Math.log2(n));
  const cmap = new Bytes().u16(0, 1, 3, 1).u32(12);
  cmap.u16(4, 16 + n * 8, 0, n * 2, pow * 2, Math.log2(pow), (n - pow) * 2);
  for (const s of segs) cmap.u16(s.code);
  cmap.u16(0xffff, 0);
  for (const s of segs) cmap.u16(s.code);
  cmap.u16(0xffff);
  for (const s of segs) cmap.u16(s.glyph - s.code);
  cmap.u16(1);
  for (let i = 0; i < n; i++) cmap.u16(0);

  const names: [number, string][] = [[1, family], [2, 'Regular'], [3, family], [4, family], [5, 'Version 1.0'], [6, family.replace(/\s/g, '')]];
  const strings = new Bytes();
  const name = new Bytes().u16(0, names.length, 6 + names.length * 12);
  for (const [id, text] of names) {
    name.u16(3, 1, 0x409, id, text.length * 2, strings.bytes.length);
    for (const c of text) strings.u16(c.charCodeAt(0));
  }
  name.add(strings.bytes);

  const points = Math.max(...glyphs.map((g) => g.rects.length));
  const os2 = new Bytes()
    .u16(4, 4 * PX, 400, 5, 0, 5 * PX, 5 * PX, 0, PX, 5 * PX, 5 * PX, 0, 3 * PX, PX, 3 * PX, 0)
    .u8(...new Array<number>(10).fill(0))
    .u32(1, 0, 0, 0)
    .text('SOFT')
    .u16(0x40, chars[0].charCodeAt(0), chars[chars.length - 1].charCodeAt(0), ASCENT, -DESCENT, 0, ASCENT, DESCENT)
    .u32(1, 0)
    .u16(4 * PX, 6 * PX, 0, 32, 1);

  const tables: Record<string, number[]> = {
    'OS/2': os2.bytes,
    cmap: cmap.bytes,
    glyf: glyf.bytes,
    head: new Bytes().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(0x0b, EM).u32(0, 0, 0, 0).u16(0, -PX, widest, 6 * PX, 0, 8, 2, 1, 0).bytes,
    hhea: new Bytes().u32(0x10000).u16(ASCENT, -DESCENT, 0, widest, 0, 0, widest, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length).bytes,
    hmtx: hmtx.bytes,
    loca: loca.bytes,
    maxp: new Bytes().u32(0x10000).u16(glyphs.length, points * 4, points, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0).bytes,
    name: name.bytes,
    post: new Bytes().u32(0x30000, 0).u16(-PX, PX / 2).u32(0, 0, 0, 0, 0).bytes,
  };
  const tags = Object.keys(tables).sort();
  const tpow = 2 ** Math.floor(Math.log2(tags.length));
  const head = new Bytes().u32(0x10000).u16(tags.length, tpow * 16, Math.log2(tpow), (tags.length - tpow) * 16);
  let offset = 12 + tags.length * 16;
  const body = new Bytes();
  let headAt = 0;
  for (const tag of tags) {
    if (tag === 'head') headAt = offset;
    head.text(tag).u32(sum(tables[tag]), offset, tables[tag].length);
    body.add(tables[tag]).pad();
    offset = 12 + tags.length * 16 + body.bytes.length;
  }
  const file = new Uint8Array([...head.bytes, ...body.bytes]);
  new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - sum([...file])) >>> 0);
  return file;
}
