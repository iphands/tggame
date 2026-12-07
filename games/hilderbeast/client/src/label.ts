/**
 * A word over somebody's head, as a picture: stroked and filled once, and blitted after. A stroked
 * webfont glyph is the most expensive thing an old engine does (a TV software-paints every glyph
 * path every frame), so each word is rasterised once at the camera's sharpness and kept.
 */
import { INK } from './art';

/** The picture, how far down it the baseline is (world units), and the pixels to the world unit it was baked at. */
export type Label = { c: HTMLCanvasElement; base: number; kb: number };

/**
 * `text` in `color`, for a camera at `scale` (CSS pixels to the world unit), baked `kb` pixels to
 * the world unit. Drawn with its baseline on `y` and centred on `x`, its top left goes at
 * `(x - c.width / (2 * kb), y - base)`.
 */
export function bakeLabel(text: string, color: string, scale: number, kb: number): Label {
  // never smaller than 13 pixels on the screen, however far out the camera is (a TV shows the whole house)
  const fs = Math.max(12, 13 / scale); // world units, the size a label always was
  const font = `${fs.toFixed(1)}px "Patrick Hand", sans-serif`;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  g.font = font;
  const w = g.measureText(text).width;
  const pad = 3; // world units: the stroke spills half its width, and a hair besides
  const base = pad + fs * 1.2; // room above the baseline for ascenders
  c.width = Math.max(1, Math.ceil((w + pad * 2) * kb));
  c.height = Math.max(1, Math.ceil((base + fs * 0.55 + pad) * kb));
  g.setTransform(kb, 0, 0, kb, 0, 0);
  g.font = font; // sizing the canvas cleared it
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.strokeText(text, (w + pad * 2) / 2, base);
  g.fillStyle = color;
  g.fillText(text, (w + pad * 2) / 2, base);
  return { c, base, kb };
}

/** A word in the game's display hand at `(x, y)` (its baseline, centred): inked round and filled. For the ! and the words that rise. */
export function strokeWord(c: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, ink: number, color: string): void {
  c.font = `${px}px Chewy, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.lineWidth = ink;
  c.strokeStyle = INK;
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}

/** Such a word as a picture, baked `kb` pixels to the world unit: drawn like a `Label`, its top left at `(x - c.width / (2 * kb), y - base)`. */
export function bakeWord(text: string, px: number, ink: number, color: string, kb: number): Label {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  g.font = `${px}px Chewy, sans-serif`;
  const w = g.measureText(text).width;
  const pad = ink / 2 + 2;
  const base = pad + px * 1.1;
  c.width = Math.max(1, Math.ceil((w + pad * 2) * kb));
  c.height = Math.max(1, Math.ceil((base + px * 0.4 + pad) * kb));
  g.setTransform(kb, 0, 0, kb, 0, 0);
  strokeWord(g, text, (w + pad * 2) / 2, base, px, ink, color);
  return { c, base, kb };
}
