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
 * The context of `canvas`, or null where there is none to be had (the caller then draws in 2D, on
 * another canvas: one that has been asked for WebGL can never give a 2D context after).
 *
 * Opaque, so the browser has nothing to blend the page through; no multisampling, which a weak GPU
 * pays for on every pixel (edges are softened in the textures instead); no depth or stencil, which
 * a flat picture has no use for; and nothing kept between frames, so presenting is a swap and
 * never a copy.
 *
 * WebGL drawn in software is refused, unless `anyGpu`: it is slower than the 2D canvas it would
 * replace. The browser is asked to say no itself, and where it hands one over all the same (some
 * do) the renderer's own name gives it away. (A headless test browser has nothing else, and asks for it.)
 */
export function createGl(canvas: HTMLCanvasElement, anyGpu = false): Gl | null {
  const attrs: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    failIfMajorPerformanceCaveat: !anyGpu,
  };
  try {
    const gl = (canvas.getContext('webgl', attrs) ?? canvas.getContext('experimental-webgl', attrs)) as Gl | null;
    if (gl && !anyGpu && softwareRenderer(rendererOf(gl))) {
      releaseGl(gl);
      return null;
    }
    return gl;
  } catch {
    return null;
  }
}

/** What the context says draws for it: the real name where the browser will tell, the polite one otherwise. */
function rendererOf(gl: Gl): string {
  const told = gl.getExtension('WEBGL_debug_renderer_info');
  return `${told ? String(gl.getParameter(told.UNMASKED_RENDERER_WEBGL)) : ''} ${String(gl.getParameter(gl.RENDERER))}`;
}

/** Is a renderer of this name the CPU pretending to be a GPU? (SwiftShader, Mesa's llvmpipe and softpipe, Windows' basic one.) */
export function softwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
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
