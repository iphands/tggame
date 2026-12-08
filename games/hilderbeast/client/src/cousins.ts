/**
 * The sixteen looks a Cousin can have: one picture, a 4×4 sheet of 64 px cells, read row by row in
 * the order of `COUSIN_NAMES`. Each faces right and stands on the bottom middle of its cell.
 */
import sheetUrl from './cousins.png';

/** Side of one cell of the sheet, in its own pixels. */
export const CELL = 64;
/** How far down its cell a Cousin's feet are, as a share of the cell. */
export const CELL_FEET = 0.92;

export { sheetUrl };

/** Where look `n` is on the sheet, in its pixels. */
export function cousinCell(n: number): { sx: number; sy: number } {
  const i = ((Math.floor(n) % 16) + 16) % 16;
  return { sx: (i % 4) * CELL, sy: Math.floor(i / 4) * CELL };
}

/**
 * Which way a Cousin is drawn facing: mirrored (`true`) to run left. Running nearly straight up or
 * down it keeps the side it had, so it does not flick from one to the other.
 */
export function flipFor(was: boolean, facing: number): boolean {
  const lx = Math.cos(facing);
  if (lx < -0.2) return true;
  if (lx > 0.2) return false;
  return was;
}

let img: HTMLImageElement | null = null;
const waiting: (() => void)[] = [];

/** Call `fn` once the sheet has loaded. */
export function onCousinsReady(fn: () => void): void {
  waiting.push(fn);
}

/** The sheet for `drawImage`. Asked for the first time, it starts loading: null until it has. */
export function cousinSheet(): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  if (!img) {
    img = new Image();
    img.onload = () => waiting.forEach((fn) => fn());
    img.src = sheetUrl;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
