/** What the player has coloured so far: one bit per cell, kept apart from the picture itself. */
import { fromB64, toB64 } from './b64.js';
import { counts, type Puzzle } from './puzzle.js';

export interface Progress {
  /** Bit `i` (cell `row * w + col`) is set once that cell is coloured. */
  bits: Uint8Array;
  /** Cells still to colour for each colour number; index 0 is unused. */
  left: Uint32Array;
  /** Cells that can be coloured at all, and how many are. */
  total: number;
  filled: number;
}

export function newProgress(p: Puzzle): Progress {
  const left = counts(p);
  const total = p.cells.length - left[0];
  left[0] = 0;
  return { bits: new Uint8Array(Math.ceil(p.cells.length / 8)), left, total, filled: 0 };
}

export const isFilled = (pr: Progress, i: number): boolean => (pr.bits[i >> 3] & (1 << (i & 7))) !== 0;

/**
 * Colours cell `i` with colour number `n`. False, and nothing changes, when the cell is empty,
 * already coloured, or asks for another number: a wrong colour never lands.
 */
export function fill(p: Puzzle, pr: Progress, i: number, n: number): boolean {
  if (i < 0 || i >= p.cells.length || n === 0 || p.cells[i] !== n || isFilled(pr, i)) return false;
  pr.bits[i >> 3] |= 1 << (i & 7);
  pr.left[n]--;
  pr.filled++;
  return true;
}

export const isDone = (pr: Progress): boolean => pr.filled === pr.total;

/** The first colour number at or after `from` (wrapping) with cells left; 0 when there are none. */
export function nextColour(pr: Progress, from: number): number {
  const n = pr.left.length - 1;
  for (let k = 0; k < n; k++) {
    const c = ((from - 1 + k) % n) + 1;
    if (pr.left[c] > 0) return c;
  }
  return 0;
}

export const encodeProgress = (pr: Progress): string => toB64(pr.bits);

/**
 * Saved progress back onto a picture. Bits on empty cells or past the end are dropped, and text
 * that does not fit the picture gives a fresh start.
 */
export function decodeProgress(p: Puzzle, text: string | null): Progress {
  const pr = newProgress(p);
  const bytes = text ? fromB64(text) : null;
  if (!bytes || bytes.length !== pr.bits.length) return pr;
  for (let i = 0; i < p.cells.length; i++) {
    if (bytes[i >> 3] & (1 << (i & 7))) fill(p, pr, i, p.cells[i]);
  }
  return pr;
}
