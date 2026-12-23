/**
 * One big picture kept on the GPU: the ground a game is played on. It is painted once with 2D, as
 * richly as the game likes, and from then on costs one quad and one draw call a frame, where the
 * same ground drawn from flat shapes is painted over several times.
 */
import type { Stage } from './stage.js';
import { textureFrom } from './texture.js';

export type Ground = {
  /**
   * The texture of the picture called `key`, painted by `paint(k)` at `k` pixels to the world unit
   * the first time it is asked for. `k` is `sharp`, or less where the longest side (`long` world
   * units) would pass what a texture may be. A picture sharp enough already is kept: a screen
   * that steps its resolution down paints nothing again.
   */
  texture(key: string, sharp: number, long: number, paint: (k: number) => HTMLCanvasElement): WebGLTexture;
  /** How long the last one took to paint and hand over, in ms, for a heartbeat. */
  ms(): number;
};

/** No picture's side is longer than this: a TV's memory is small, and a ground is soft. */
export const GROUND_MOST_PX = 2560;

/** How sharp to paint: a little over what is wanted, in steps, so that a window being dragged does not paint one a frame. */
export const groundSharp = (sharp: number, long: number, most: number): number => Math.min(Math.ceil(sharp * 4) / 4, most / long);

export function createGround(st: Stage): Ground {
  let made: { key: string; k: number; tex: WebGLTexture } | null = null;
  let took = 0;
  // a context that comes back has none of our textures
  st.onRefill(() => (made = null));
  return {
    texture(key, sharp, long, paint) {
      const k = groundSharp(sharp, long, Math.min(GROUND_MOST_PX, st.longest));
      if (made && made.key === key && made.k >= k - 1e-6) return made.tex;
      const t0 = performance.now();
      if (made) st.gl.deleteTexture(made.tex);
      const pic = paint(k);
      made = { key, k, tex: textureFrom(st.gl, pic) };
      // the GPU has it now, and a ground is megabytes
      pic.width = pic.height = 0;
      took = performance.now() - t0;
      return made.tex;
    },
    ms: () => took,
  };
}
