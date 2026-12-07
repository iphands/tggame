/**
 * Words as pictures. A stroked webfont glyph is the most expensive thing an old engine draws (a
 * TV software-paints every glyph path every frame), and a GPU cannot draw one at all: so a word is
 * rasterised once and kept, by a 2D drawing to blit and by a WebGL one to put in its atlas.
 */

/** The picture, how far down it the baseline is (world units), and the pixels to the world unit it was baked at. */
export type Label = { c: HTMLCanvasElement; base: number; kb: number };

/** How a word is written: a CSS font (its size in world units), its colour, and the ink round it if any (`ink` wide). */
export type Hand = { font: string; size: number; color: string; ink?: string; inkWidth?: number; alpha?: number };

/**
 * `text` in `hand`, baked `kb` pixels to the world unit. Drawn with its baseline on `y` and
 * centred on `x`, its top left goes at `(x - c.width / (2 * kb), y - base)`.
 */
export function bakeText(text: string, hand: Hand, kb: number): Label {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  g.font = hand.font;
  const w = g.measureText(text).width;
  const ink = hand.ink ? (hand.inkWidth ?? 3) : 0;
  const pad = ink / 2 + 2; // the stroke spills half its width, and a hair besides
  const base = pad + hand.size * 1.2; // room above the baseline for ascenders
  c.width = Math.max(1, Math.ceil((w + pad * 2) * kb));
  c.height = Math.max(1, Math.ceil((base + hand.size * 0.55 + pad) * kb));
  g.setTransform(kb, 0, 0, kb, 0, 0);
  g.font = hand.font; // sizing the canvas cleared it
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.globalAlpha = hand.alpha ?? 1;
  if (hand.ink) {
    g.lineWidth = ink;
    g.lineJoin = 'round';
    g.strokeStyle = hand.ink;
    g.strokeText(text, (w + pad * 2) / 2, base);
  }
  g.fillStyle = hand.color;
  g.fillText(text, (w + pad * 2) / 2, base);
  return { c, base, kb };
}
