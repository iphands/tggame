/** Bigger pictures made by a rule instead of by hand. */
import type { Art } from '../puzzle.js';
import { paint } from './util.js';

const near = (x: number, y: number, cx: number, cy: number, r: number): boolean => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r;

export const rainbow: Art = {
  id: 'rainbow',
  title: 'Rainbow',
  palette: { r: '#e63946', o: '#ff8c42', y: '#ffd23f', g: '#3ddc97', b: '#3d6fe0', p: '#9b5de5', w: '#ffffff' },
  rows: paint(32, 18, (x, y) => {
    if (near(x, y, 4, 15.5, 3.2) || near(x, y, 7.5, 16.5, 2.4) || near(x, y, 28, 15.5, 3.2) || near(x, y, 24.5, 16.5, 2.4)) return 'w';
    const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 18);
    if (d >= 16 || d < 4) return '.';
    return 'roygbp'[Math.min(5, Math.floor((16 - d) / 2))];
  }),
};

export const sunset: Art = {
  id: 'sunset',
  title: 'Sunset',
  palette: { n: '#3a2f6b', m: '#9b3d8f', c: '#ff5d73', o: '#ff8c42', y: '#ffd23f', s: '#fff3b0', d: '#1e3f94', t: '#3d6fe0' },
  rows: paint(32, 24, (x, y) => {
    if (y < 14) {
      if (near(x, y, 16, 14, 6)) return 's';
      return 'nnnmmmcccoooyy'[y];
    }
    const glint = Math.abs(x - 15.5) < 6.5 - (y - 14) * 0.6;
    if (glint && y % 2 === 0) return 'y';
    return (x + y * 3) % 7 < 2 ? 't' : 'd';
  }),
};

export const quilt: Art = {
  id: 'quilt',
  title: 'Quilt',
  palette: { a: '#ff5d73', b: '#ffd23f', c: '#3ddc97', d: '#3d6fe0', k: '#1f2440' },
  rows: paint(24, 24, (x, y) => {
    const u = x % 6;
    const v = y % 6;
    if (u === 0 || v === 0 || x === 23 || y === 23) return 'k';
    const odd = (Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 1;
    if (odd) return u + v < 7 ? 'a' : 'b';
    return u > v ? 'c' : u === v ? 'b' : 'd';
  }),
};
