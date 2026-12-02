/** The patch the bucket fills. */
import { isFilled, type Progress } from './progress.js';
import type { Puzzle } from './puzzle.js';

/**
 * Every uncoloured cell joined to `start` (up, down, left, right) that asks for the same number.
 * Empty when `start` is off the picture, an empty cell, or already coloured.
 */
export function patch(p: Puzzle, pr: Progress, start: number): number[] {
  if (start < 0 || start >= p.cells.length) return [];
  const n = p.cells[start];
  if (n === 0 || isFilled(pr, start)) return [];
  const seen = new Uint8Array(p.cells.length);
  const out: number[] = [];
  const stack = [start];
  seen[start] = 1;
  const visit = (i: number): void => {
    if (seen[i] || p.cells[i] !== n || isFilled(pr, i)) return;
    seen[i] = 1;
    stack.push(i);
  };
  while (stack.length) {
    const i = stack.pop()!;
    out.push(i);
    const x = i % p.w;
    if (x > 0) visit(i - 1);
    if (x < p.w - 1) visit(i + 1);
    if (i >= p.w) visit(i - p.w);
    if (i + p.w < p.cells.length) visit(i + p.w);
  }
  return out;
}

/** The uncoloured cell asking for `n` that is nearest to (`cx`, `cy`), in cells; -1 when none is left. */
export function nearest(p: Puzzle, pr: Progress, n: number, cx: number, cy: number): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < p.cells.length; i++) {
    if (p.cells[i] !== n || isFilled(pr, i)) continue;
    const dx = (i % p.w) + 0.5 - cx;
    const dy = Math.floor(i / p.w) + 0.5 - cy;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
