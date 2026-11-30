/** A picture as pixels: the thumbnails, and the finished picture to keep. */
import { downloadBlob } from '@tggame/base/client/download';
import { isFilled, type Progress } from '../../shared/src/progress';
import type { Puzzle } from '../../shared/src/puzzle';

/** `#rrggbb` to its three bytes. */
export function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** How light a colour looks, 0 to 1. */
export function lightness(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * One pixel per cell. Coloured cells show their colour; with `pr`, the others show a pale grey
 * that only hints at the picture. Without `pr` the whole picture is coloured.
 */
export function cellsImage(p: Puzzle, pr?: Progress): ImageData {
  const img = new ImageData(p.w, p.h);
  const rgb = p.palette.map(rgbOf);
  const pale = p.palette.map((hex) => Math.round(208 + lightness(hex) * 40));
  for (let i = 0; i < p.cells.length; i++) {
    const n = p.cells[i];
    if (!n) continue;
    const o = i * 4;
    if (!pr || isFilled(pr, i)) [img.data[o], img.data[o + 1], img.data[o + 2]] = rgb[n - 1];
    else img.data[o] = img.data[o + 1] = img.data[o + 2] = pale[n - 1];
    img.data[o + 3] = 255;
  }
  return img;
}

/** A small canvas of the picture as it stands; CSS scales it up with hard edges. */
export function thumb(p: Puzzle, pr?: Progress): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'thumb';
  canvas.width = p.w;
  canvas.height = p.h;
  canvas.getContext('2d')!.putImageData(cellsImage(p, pr), 0, 0);
  return canvas;
}

/** The finished picture about 1024 pixels on its long side, every cell a whole number of pixels. */
function bigCanvas(p: Puzzle): HTMLCanvasElement {
  const scale = Math.max(1, Math.floor(1024 / Math.max(p.w, p.h)));
  const canvas = document.createElement('canvas');
  canvas.width = p.w * scale;
  canvas.height = p.h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(thumb(p), 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Gives the player the finished picture: the phone's share sheet where there is one that takes
 * files, a download otherwise. Resolves false when no picture could be made.
 */
export async function savePicture(p: Puzzle): Promise<boolean> {
  const blob = await new Promise<Blob | null>((done) => bigCanvas(p).toBlob(done, 'image/png'));
  if (!blob) return false;
  const name = `${p.title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'picture'}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: p.title });
      return true;
    } catch (err) {
      // the player closed the sheet: that is an answer, not a failure
      if ((err as DOMException).name === 'AbortError') return true;
    }
  }
  downloadBlob(blob, name);
  return true;
}
