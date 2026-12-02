/** A picture to colour: a grid of cells, each empty or asking for one numbered colour. */
import { fromB64, toB64 } from './b64.js';

/** The most colours a picture may have (a cell is one byte, and a palette has to fit a phone). */
export const MAX_COLOURS = 32;
/** The longest side a picture may have, in cells. */
export const MAX_SIDE = 128;

export interface Puzzle {
  id: string;
  title: string;
  w: number;
  h: number;
  /** Colour number `n` (1 and up) is `palette[n - 1]`, as `#rrggbb`. */
  palette: string[];
  /** Row by row: 0 is an empty cell, `n` asks for colour number `n`. Never written after it is made. */
  cells: Uint8Array;
}

/** A picture as it is drawn in a source file: one character per cell, `.` for empty. */
export interface Art {
  id: string;
  title: string;
  /** Character to `#rrggbb`. The colours are numbered in this order. */
  palette: Record<string, string>;
  rows: string[];
}

/** Turns drawn art into a puzzle. Throws on a mistake in the drawing, so a test finds it. */
export function parseArt(art: Art): Puzzle {
  const h = art.rows.length;
  const w = art.rows[0]?.length ?? 0;
  if (!w || !h) throw new Error(`${art.id}: empty picture`);
  const keys = Object.keys(art.palette);
  const used = new Set<string>();
  for (const row of art.rows) {
    if (row.length !== w) throw new Error(`${art.id}: row "${row}" is ${row.length} wide, not ${w}`);
    for (const ch of row) {
      if (ch === '.') continue;
      if (!(ch in art.palette)) throw new Error(`${art.id}: "${ch}" is not in the palette`);
      used.add(ch);
    }
  }
  const numbered = keys.filter((k) => used.has(k));
  if (numbered.length !== keys.length) throw new Error(`${art.id}: a palette colour is never used`);
  const cells = new Uint8Array(w * h);
  art.rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) cells[y * w + x] = row[x] === '.' ? 0 : numbered.indexOf(row[x]) + 1;
  });
  return { id: art.id, title: art.title, w, h, palette: numbered.map((k) => art.palette[k].toLowerCase()), cells };
}

/** How many cells ask for each colour number; index 0 counts the empty ones. */
export function counts(p: Puzzle): Uint32Array {
  const out = new Uint32Array(p.palette.length + 1);
  for (let i = 0; i < p.cells.length; i++) out[p.cells[i]]++;
  return out;
}

/** A puzzle as text, for a picture the player made from a photo. */
export function encodePuzzle(p: Puzzle): string {
  return JSON.stringify({ id: p.id, title: p.title, w: p.w, h: p.h, palette: p.palette, cells: toB64(p.cells) });
}

/** Null unless the text is a whole, sane puzzle: storage can hold anything. */
export function decodePuzzle(text: string): Puzzle | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const { id, title, w, h, palette, cells } = raw as Record<string, unknown>;
  if (typeof id !== 'string' || typeof title !== 'string' || typeof cells !== 'string') return null;
  if (!Number.isInteger(w) || !Number.isInteger(h)) return null;
  const W = w as number;
  const H = h as number;
  if (W < 1 || H < 1 || W > MAX_SIDE || H > MAX_SIDE) return null;
  if (!Array.isArray(palette) || !palette.length || palette.length > MAX_COLOURS) return null;
  if (!palette.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c))) return null;
  const bytes = fromB64(cells);
  if (!bytes || bytes.length !== W * H) return null;
  for (let i = 0; i < bytes.length; i++) if (bytes[i] > palette.length) return null;
  return { id, title, w: W, h: H, palette: palette as string[], cells: bytes };
}
