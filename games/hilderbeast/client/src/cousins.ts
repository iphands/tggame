/**
 * The sixteen looks a Cousin can have: one picture, a 4×4 sheet of 64 px cells, read row by row in
 * the order of `COUSIN_NAMES`. Each faces right and stands on the bottom middle of its cell.
 */
import { COUSIN_NAMES } from '../../shared/src/constants';
import sheetUrl from './cousins.png';

/** Each look on its own, 192 px, for the catch's cutscene, where one Cousin is drawn large. Fetched only when asked for. */
const bigUrls = import.meta.glob<string>('./cousins/*.png', { eager: true, query: '?url', import: 'default' });
/** Side of one of those, in its own pixels. */
export const BIG_CELL = 192;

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

const bigs = new Map<number, HTMLImageElement>();

/**
 * Look `n` at 192 px, for drawing one Cousin large. Asked for the first time, it starts loading:
 * null until it has (ask early, `play.ts` asks as a round starts).
 */
export function cousinBig(n: number): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let pic = bigs.get(n);
  if (!pic) {
    const url = bigUrls[`./cousins/${COUSIN_NAMES[n]}.png`];
    if (!url) return null;
    pic = new Image();
    pic.src = url;
    bigs.set(n, pic);
  }
  return pic.complete && pic.naturalWidth > 0 ? pic : null;
}
