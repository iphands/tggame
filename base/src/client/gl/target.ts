/**
 * A picture drawn by the GPU and kept as a texture, to be drawn from in the same frame: a small
 * lightmap that is then laid over the whole screen, say.
 *
 * Draw into the target before anything of the frame goes to the screen, not in the middle of it:
 * a tiled GPU (every phone and TV) has to save and reload the screen's picture to change over.
 */
import type { Gl } from './context.js';

export type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };

/** A target `w` by `h`, or null on a GPU that will not draw into a texture. */
export function createTarget(gl: Gl, w: number, h: number): Target | null {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE || gl.isContextLost();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return null;
  }
  return { tex, fbo, w, h };
}

/** Make `t` this size, if it is not already. */
export function sizeTarget(gl: Gl, t: Target, w: number, h: number): void {
  if (t.w === w && t.h === h) return;
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  t.w = w;
  t.h = h;
}

/**
 * Draw into `t` from now on, or onto the screen (null). Whatever a batch is holding must be
 * flushed first: it is drawn wherever the drawing goes at the moment it is flushed.
 * (A target's picture is kept the way the GPU counts rows, from the bottom: drawn through
 * `clipTransform` like a canvas, its top is at `v = 1` of its texture.)
 */
export function drawInto(gl: Gl, t: Target | null): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
  if (t) gl.viewport(0, 0, t.w, t.h);
  else gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
}
