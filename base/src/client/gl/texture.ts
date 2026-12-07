/**
 * Textures made from pictures drawn in 2D: a canvas baked once, kept on the GPU, and drawn from
 * there every frame after.
 *
 * Every texture here is premultiplied (what a 2D canvas holds anyway, and what the batch blends
 * by), clamped at its edges and without mipmaps, which is all WebGL 1 allows a texture whose
 * sides are not powers of two.
 */
import type { Gl } from './context.js';

/** Anything a texture can be filled from. */
export type Picture = HTMLCanvasElement | HTMLImageElement | ImageBitmap | ImageData;

function settle(gl: Gl): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** A texture holding `pic`. */
export function textureFrom(gl: Gl, pic: Picture): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic as TexImageSource);
  settle(gl);
  return tex;
}

/** An empty (clear) texture `w` by `h`, to be filled a piece at a time with `texturePut`. */
export function textureBlank(gl: Gl, w: number, h: number): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  settle(gl);
  return tex;
}

/** Put `pic` into `tex` with its top left at `(x, y)`. */
export function texturePut(gl: Gl, tex: WebGLTexture, x: number, y: number, pic: Picture): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, pic as TexImageSource);
}

/** The longest side a texture may have on this GPU, and never more than `want`. */
export function maxTexture(gl: Gl, want = 4096): number {
  return Math.min(want, (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 2048);
}
