/**
 * Many textured quads in one draw call: the whole of a 2D game's picture, drawn by the GPU.
 *
 * One program, one vertex layout. Colours and textures are premultiplied and blended with
 * `ONE, ONE_MINUS_SRC_ALPHA`, which makes the two blends a 2D game uses the same draw call:
 * a quad whose colour has its full alpha paints over what is there (`source-over`), and one whose
 * alpha is 0 is added to it (`lighter`). Everything between is a mix of the two.
 *
 * The fragment shader hands its texture coordinate straight to the sampler and does no sums on
 * it: on GPUs whose fragment precision is only `mediump`, that is what keeps a big texture sharp.
 */
import { PRECISION, createProgram, type Gl } from './context.js';
import type { Region } from './atlas.js';

/** Floats to a vertex: where, where in the texture, and the colour it is multiplied by. */
export const VERTEX_FLOATS = 8;
/** And to a quad: four corners. */
export const QUAD_FLOATS = VERTEX_FLOATS * 4;

const VERTEX = `
attribute vec2 a_pos;
attribute vec2 a_uv;
attribute vec4 a_color;
uniform vec4 u_view;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
  v_uv = a_uv;
  v_color = a_color;
  gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0);
}`;

const FRAGMENT = `${PRECISION}
uniform sampler2D u_tex;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
  gl_FragColor = texture2D(u_tex, v_uv) * v_color;
}`;

/**
 * What takes a drawing's own coordinates to the screen: `[sx, sy, ox, oy]`, for a drawing that
 * 2D would have set up with `setTransform(k, 0, 0, k, tx, ty)` on a canvas `w` by `h` pixels.
 * (Clip space runs -1 to 1 and upwards; a canvas runs 0 to its size and downwards.)
 */
export function clipTransform(k: number, tx: number, ty: number, w: number, h: number): [number, number, number, number] {
  return [(2 * k) / w, (-2 * k) / h, (2 * tx) / w - 1, 1 - (2 * ty) / h];
}

/**
 * Write one quad into `out` at float `at`: corners in order top left, top right, bottom right,
 * bottom left, the texture's `u0,v0` at the first and `u1,v1` at the third. Returns where the
 * next one goes.
 */
export function writeQuad(
  out: Float32Array,
  at: number,
  x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
  u0: number, v0: number, u1: number, v1: number,
  r: number, g: number, b: number, a: number,
): number {
  // written out by hand: this runs for every quad of every frame, and must make no garbage
  at = corner(out, at, x0, y0, u0, v0, r, g, b, a);
  at = corner(out, at, x1, y1, u1, v0, r, g, b, a);
  at = corner(out, at, x2, y2, u1, v1, r, g, b, a);
  return corner(out, at, x3, y3, u0, v1, r, g, b, a);
}

function corner(out: Float32Array, at: number, x: number, y: number, u: number, v: number, r: number, g: number, b: number, a: number): number {
  out[at] = x;
  out[at + 1] = y;
  out[at + 2] = u;
  out[at + 3] = v;
  out[at + 4] = r;
  out[at + 5] = g;
  out[at + 6] = b;
  out[at + 7] = a;
  return at + VERTEX_FLOATS;
}

export type Batch = {
  /** Start drawing through `view` (see `clipTransform`). Whatever was waiting is drawn first. */
  begin: (view: [number, number, number, number]) => void;
  /** Draw from this texture from now on. */
  texture: (tex: WebGLTexture) => void;
  /** A quad by its four corners (top left, top right, bottom right, bottom left). The colour is premultiplied. */
  quad4: (
    x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
    u0: number, v0: number, u1: number, v1: number,
    r: number, g: number, b: number, a: number,
  ) => void;
  /**
   * One corner of a quad, for a shape whose corners do not share a colour or sit square in the
   * texture: call it four times, in the order `quad4` takes its corners. (A triangle is a quad
   * with its last corner on its first.)
   */
  corner: (x: number, y: number, u: number, v: number, r: number, g: number, b: number, a: number) => void;
  /** A sprite upright in the box `x, y, w, h`, faded to `alpha`. */
  sprite: (s: Region, x: number, y: number, w: number, h: number, alpha?: number) => void;
  /**
   * Blend what is drawn from now on with what is there (the usual, and what `begin` sets), or
   * write straight over it: for a picture with no holes in it, which is most of a frame's pixels
   * and half the GPU's work on them.
   */
  blend: (on: boolean) => void;
  /**
   * Multiply what is there by what is drawn from now on (2D's `multiply`, for a picture with no
   * holes over one with none: a lightmap over a scene), or go back to the usual blend.
   */
  multiply: (on: boolean) => void;
  /** Draw whatever is waiting. */
  flush: () => void;
  /** Draw calls made since the last time this was asked: for the net graph. */
  calls: () => number;
};

/** A batch on `gl`, holding up to `maxQuads` before it draws of its own accord. */
export function createBatch(gl: Gl, maxQuads = 2048): Batch {
  // sixteen-bit indices reach 65536 corners and no further
  const cap = Math.min(maxQuads, 16384);
  const program = createProgram(gl, VERTEX, FRAGMENT, ['a_pos', 'a_uv', 'a_color']);
  const uView = gl.getUniformLocation(program, 'u_view');
  const uTex = gl.getUniformLocation(program, 'u_tex');
  const data = new Float32Array(cap * QUAD_FLOATS);
  const vbo = gl.createBuffer();
  const indices = new Uint16Array(cap * 6);
  for (let q = 0; q < cap; q++) indices.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  let at = 0;
  let tex: WebGLTexture | null = null;
  let calls = 0;
  let blending = true;
  let multiplying = false;

  const flush = (): void => {
    if (!at || !tex) {
      at = 0;
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    // A new store for the corners every time, never the last one written over. A phone's GPU, or a
    // TV's, draws nothing until the frame is over: the corners of every draw call so far are still
    // wanted, and writing over them makes it stop and copy them (or draw what it has) first.
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, at), gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, (at / QUAD_FLOATS) * 6, gl.UNSIGNED_SHORT, 0);
    calls += 1;
    at = 0;
  };

  const quad4: Batch['quad4'] = (x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, r, g, b, a) => {
    if (at >= data.length) flush();
    at = writeQuad(data, at, x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, r, g, b, a);
  };

  return {
    corner(x, y, u, v, r, g, b, a) {
      // (only ever at the start of a quad: one is never split over two draw calls)
      if (at >= data.length) flush();
      data[at] = x;
      data[at + 1] = y;
      data[at + 2] = u;
      data[at + 3] = v;
      data[at + 4] = r;
      data[at + 5] = g;
      data[at + 6] = b;
      data[at + 7] = a;
      at += VERTEX_FLOATS;
    },
    multiply(on) {
      if (on === multiplying) return;
      flush();
      multiplying = on;
      if (on) gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    begin(view) {
      flush();
      const stride = VERTEX_FLOATS * 4;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.enableVertexAttribArray(0);
      gl.enableVertexAttribArray(1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
      gl.uniform4f(uView, view[0], view[1], view[2], view[3]);
      gl.uniform1i(uTex, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      blending = true;
      multiplying = false;
    },
    blend(on) {
      if (on === blending) return;
      flush();
      blending = on;
      if (on) gl.enable(gl.BLEND);
      else gl.disable(gl.BLEND);
    },
    texture(next) {
      if (next === tex) return;
      flush();
      tex = next;
    },
    quad4,
    sprite(s, x, y, w, h, alpha = 1) {
      quad4(x, y, x + w, y, x + w, y + h, x, y + h, s.u0, s.v0, s.u1, s.v1, alpha, alpha, alpha, alpha);
    },
    flush,
    calls() {
      const n = calls;
      calls = 0;
      return n;
    },
  };
}
