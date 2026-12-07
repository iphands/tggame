/**
 * A WebGL context for a game's picture, and the two things every user of one needs: a program
 * built from source, and to be told when the context is taken away and given back.
 *
 * WebGL 1 only, with no extension asked for: the point of drawing this way is the old engines
 * (a TV's browser) that present a WebGL canvas straight from the GPU but software-paint a 2D one,
 * and those have nothing newer.
 */

export type Gl = WebGLRenderingContext;

/**
 * The context of `canvas`, or null where there is none to be had (the screen then cannot show the
 * game, and says so).
 *
 * Opaque, so the browser has nothing to blend the page through; no multisampling, which a weak GPU
 * pays for on every pixel (edges are softened in the textures instead); no depth or stencil, which
 * a flat picture has no use for; and nothing kept between frames, so presenting is a swap and
 * never a copy. WebGL drawn in software is taken too: the games have no other drawing.
 */
export function createGl(canvas: HTMLCanvasElement): Gl | null {
  const attrs: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  };
  try {
    return (canvas.getContext('webgl', attrs) ?? canvas.getContext('experimental-webgl', attrs)) as Gl | null;
  } catch {
    return null;
  }
}

/** Fragment shaders start with this: the best precision the GPU has (some have no `highp` there). */
export const PRECISION = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';

function shader(gl: Gl, type: number, source: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(s) ?? '?'}`);
  return s;
}

/** A program from its two sources, with `attribs` bound to locations 0, 1, 2… in that order. */
export function createProgram(gl: Gl, vertex: string, fragment: string, attribs: string[]): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fragment));
  attribs.forEach((name, i) => gl.bindAttribLocation(p, i, name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`program: ${gl.getProgramInfoLog(p) ?? '?'}`);
  return p;
}

/**
 * Call `lost` when the context is taken away (the GPU was wanted elsewhere, or the tab slept) and
 * `restored` when it comes back: everything made with it is gone by then and must be made again.
 * Returns the way to stop listening.
 */
export function watchContext(canvas: HTMLCanvasElement, lost: () => void, restored: () => void): () => void {
  const onLost = (e: Event): void => {
    // without this the browser never gives it back
    e.preventDefault();
    lost();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', restored);
  return () => {
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', restored);
  };
}

/** Give the context up now instead of when the collector gets round to it: a browser allows only a handful at once. */
export function releaseGl(gl: Gl): void {
  gl.getExtension('WEBGL_lose_context')?.loseContext();
}
