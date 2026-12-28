/**
 * Paints a head of hair. Each strand is a ribbon whose points the GPU reads from a texture, so a
 * frame costs one small upload however thick the hair is. The painted look (brush grain, frayed
 * ends, the ring of light round the crown) is all in the fragment shader.
 *
 * WebGL 2: the ribbons need instancing and textures of floats, which base's own WebGL 1 pieces
 * have no use for. Programs and the like still come from base.
 */
import { createProgram } from '@tggame/base/client/gl/context';
import { MIN_LEN, POINTS, SEG } from '../../shared/src/groom';
import { OFFCUTS, STRANDS, type Hair } from '../../shared/src/hair';

export type Gl2 = WebGL2RenderingContext;

/** Scene pixels to clip space: x·sx + ox, y·sy + oy. */
export type View = readonly [number, number, number, number];

const ROWS = STRANDS + OFFCUTS;
/** Slices along a ribbon: enough for the tightest curl on the longest strand. */
const STEPS = 116;
const PER = 12;

const VERTEX = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec4 a_a; // row, length in segments, width, seed
in vec4 a_b; // curl turns, blunt end, shade, shine
in vec4 a_c; // frizz, where the wave starts
uniform sampler2D u_pts;
uniform sampler2D u_col;
uniform vec4 u_view;
out vec2 v_uv;
out vec4 v_col;
out vec4 v_mix; // tone, shine, blunt, wet
out vec4 v_at;  // scene x, y, pixels left to the tip, curl crest
out float v_seed;

float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float wobble(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f) - 0.5; }

void main() {
  int row = int(a_a.x);
  float len = a_a.y;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float p = float(gl_VertexID >> 1) / ${STEPS}.0 * len;
  int j = int(min(floor(p), ${POINTS - 2}.0));
  float f = p - float(j);
  vec4 a = texelFetch(u_pts, ivec2(max(j - 1, 0), row), 0);
  vec4 b = texelFetch(u_pts, ivec2(j, row), 0);
  vec4 c = texelFetch(u_pts, ivec2(j + 1, row), 0);
  vec4 d = texelFetch(u_pts, ivec2(min(j + 2, ${POINTS - 1}), row), 0);
  vec2 m1 = (c.xy - a.xy) * 0.5, m2 = (d.xy - b.xy) * 0.5;
  float f2 = f * f, f3 = f2 * f;
  vec2 at = (2.0 * f3 - 3.0 * f2 + 1.0) * b.xy + (f3 - 2.0 * f2 + f) * m1 + (3.0 * f2 - 2.0 * f3) * c.xy + (f3 - f2) * m2;
  vec2 along = (6.0 * f2 - 6.0 * f) * b.xy + (3.0 * f2 - 4.0 * f + 1.0) * m1 + (6.0 * f - 6.0 * f2) * c.xy + (3.0 * f2 - 2.0 * f) * m2;
  along = normalize(along + vec2(0.0, 1e-4));
  vec2 out_ = vec2(-along.y, along.x);
  float s = p * ${SEG}.0;
  float wet = mix(b.w, c.w, f);
  float amp = mix(b.z, c.z, f) * (1.0 - 0.5 * wet);
  float turn = s * a_b.x + a_c.y;
  at += out_ * sin(turn) * amp;
  at += out_ * wobble(s / 70.0 + a_a.w * 91.0) * a_c.x * min(s, 240.0) * 0.2 * (1.0 - wet);
  vec2 dir = normalize(along + out_ * cos(turn) * amp * a_b.x);
  vec2 n = vec2(-dir.y, dir.x);

  float left = 1.0 - p / len;
  float grown = mix(0.16, 1.0, smoothstep(0.0, 0.3, left));
  float cut = mix(0.78, 1.0, smoothstep(0.0, 0.12, left));
  float curly = smoothstep(6.0, 13.0, amp) * smoothstep(0.045, 0.075, a_b.x);
  vec4 col = mix(texelFetch(u_col, ivec2(j, row), 0), texelFetch(u_col, ivec2(j + 1, row), 0), f);
  float w = a_a.z * mix(0.8, 1.0, smoothstep(0.0, 70.0, s)) * mix(grown, cut, a_b.y);
  w *= (1.0 - 0.3 * wet) * mix(1.0, 0.62 + 0.2 * abs(cos(turn)), curly);
  w += col.a * (6.0 + 16.0 * abs(wobble(s / 21.0 + a_a.w * 40.0)));
  at += n * side * max(w, 3.2) * 0.5;
  v_uv = vec2(side, s);
  v_col = col;
  v_mix = vec4(a_b.z, a_b.w, a_b.y, wet);
  v_at = vec4(at, (len - p) * ${SEG}.0, cos(turn) * curly + cos(turn) * 0.45 * smoothstep(5.0, 14.0, amp) * (1.0 - curly));
  v_seed = a_a.w;
  gl_Position = vec4(at * u_view.xy + u_view.zw, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec4 v_col;
in vec4 v_mix;
in vec4 v_at;
in float v_seed;
uniform vec4 u_skull;
out vec4 o;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  float u = v_uv.x, s = v_uv.y, wet = v_mix.w;
  float broad = noise(vec2(u * 1.7 + v_seed * 53.0, s * 0.004 + v_seed * 17.0));
  float fine = noise(vec2(u * 5.5 + v_seed * 97.0, s * 0.007 + v_seed * 31.0));

  // ---- edges and ends: strands, not a rubber band
  float a = smoothstep(0.0, 0.3, 1.0 - abs(u) - fine * 0.2 * smoothstep(0.0, 60.0, v_at.z));
  float fray = noise(vec2(u * 3.4 + v_seed * 71.0, v_seed * 9.0)) * mix(12.0, 9.0, v_mix.z);
  a *= smoothstep(-1.0, 4.0, v_at.z - fray);
  a *= smoothstep(0.0, 9.0, s - u * u * 13.0 - fine * 9.0);
  if (a < 0.01) discard;

  // ---- light, in the three or four tones a painter would use
  vec2 q = (v_at.xy - u_skull.xy) / u_skull.zw;
  float tone = 0.47 + v_mix.x + (broad - 0.5) * 0.62 + (fine - 0.5) * 0.5 - u * u * 0.2 + v_at.w * 0.3;
  tone += clamp(q.x * 0.1 - q.y * 0.05, -0.14, 0.14);
  tone -= 0.22 * (1.0 - smoothstep(0.0, 46.0, s));
  vec3 c = v_col.rgb;
  float lum = dot(c, vec3(0.3, 0.59, 0.11));
  vec3 dark = c * mix(0.42, 0.6, lum) + vec3(0.02, 0.0, 0.025);
  vec3 lit = min(c * 1.22 + vec3(0.1, 0.07, 0.045), vec3(1.0));
  vec3 bright = mix(c, vec3(1.0, 0.93, 0.83), 0.42);
  vec3 col = mix(dark, c, smoothstep(0.12, 0.5, tone));
  col = mix(col, lit, smoothstep(0.55, 0.92, tone) * 0.8);

  // the ring of light round the crown, broken up by the grain
  float ring = q.y + 0.52 + 0.2 * q.x * q.x - 0.1 * q.x + (fine - 0.5) * 0.3;
  float gleam = exp(-ring * ring * 70.0) * step(-0.2, v_mix.x);
  float low = v_at.y - (u_skull.y + u_skull.w * (1.25 + 0.3 * broad));
  gleam += 0.35 * exp(-low * low / 2600.0) * smoothstep(0.45, 0.8, fine);
  col = mix(col, bright, clamp(gleam * (0.25 + 0.75 * v_mix.y) * smoothstep(0.3, 0.62, tone), 0.0, 0.85));

  // wet: darker, with a few long glints
  col = mix(col, col * 0.58, wet * 0.85);
  col += wet * 0.26 * smoothstep(0.6, 0.9, broad) * smoothstep(0.35, 0.75, fine) * (c * 0.5 + vec3(0.42, 0.5, 0.56));

  // foam: round suds of two sizes, each lit from above
  if (v_col.a > 0.02) {
    vec3 suds = vec3(0.9, 0.94, 0.985);
    float high = 0.0;
    for (int layer = 0; layer < 2; layer++) {
      float size = layer == 0 ? 34.0 : 19.0;
      vec2 g = v_at.xy / size + float(layer) * 5.3;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 i = floor(g) + vec2(x, y);
        vec2 h = vec2(hash(i), hash(i + 7.7));
        float r = 0.42 + 0.34 * hash(i + 3.1);
        vec2 p = (g - i - 0.15 - 0.7 * h) / r;
        float d = length(p);
        float rise = hash(i + 1.9) + float(layer) * 0.35;
        if (d < 1.0 && rise > high) {
          high = rise;
          suds = mix(vec3(1.0), vec3(0.78, 0.86, 0.96), smoothstep(-0.5, 1.15, p.y * 0.75 + d * 0.45));
          suds = mix(suds, vec3(0.7, 0.8, 0.93), smoothstep(0.86, 1.0, d) * 0.6);
        }
      }
    }
    col = mix(col, suds, smoothstep(0.08, 0.34, v_col.a - high * 0.12));
  }
  o = vec4(col, 1.0) * a;
}`;

export class HairGl {
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly pts: WebGLTexture;
  private readonly cols: WebGLTexture;
  private readonly uView: WebGLUniformLocation | null;
  private readonly uSkull: WebGLUniformLocation | null;
  private readonly ptData = new Float32Array(ROWS * POINTS * 4);
  private readonly colData = new Uint8Array(ROWS * POINTS * 4);
  private readonly inst = new Float32Array(ROWS * PER);
  /** Offcuts put in the buffer by the last `load`. */
  private falling = 0;
  private firstFront = 0;

  constructor(private readonly gl: Gl2) {
    this.program = createProgram(gl, VERTEX, FRAGMENT, ['a_a', 'a_b', 'a_c']);
    this.uView = gl.getUniformLocation(this.program, 'u_view');
    this.uSkull = gl.getUniformLocation(this.program, 'u_skull');
    gl.useProgram(this.program);
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_pts'), 0);
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_col'), 1);
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.inst.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    this.pts = this.texture(gl.RGBA32F, gl.FLOAT);
    this.cols = this.texture(gl.RGBA8, gl.UNSIGNED_BYTE);
  }

  private texture(format: number, type: number): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, POINTS, ROWS, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Send this moment's hair to the GPU. */
  load(hair: Hair): void {
    const { gl, ptData, colData, inst } = this;
    this.firstFront = hair.firstFront;
    for (let k = 0, n = STRANDS * POINTS; k < n; k++) {
      ptData[k * 4] = hair.pos[k * 2];
      ptData[k * 4 + 1] = hair.pos[k * 2 + 1];
      ptData[k * 4 + 2] = hair.curl[k];
      ptData[k * 4 + 3] = hair.wet[k];
      colData[k * 4] = hair.col[k * 3];
      colData[k * 4 + 1] = hair.col[k * 3 + 1];
      colData[k * 4 + 2] = hair.col[k * 3 + 2];
      colData[k * 4 + 3] = hair.foam[k] * 255;
    }
    const front = STRANDS - hair.firstFront;
    for (let i = 0; i < STRANDS; i++) {
      const { luck, front: over } = hair.roots[i];
      // Underneath is in shadow, on top is in the light; behind the neck is darkest.
      const depth = over ? (i - hair.firstFront) / front : 0;
      const o = i * PER;
      inst[o] = i;
      inst[o + 1] = Math.max(MIN_LEN, hair.len[i]);
      // Short hair lies in finer tufts than long.
      inst[o + 2] = (luck < 0.1 ? 5 : 21 + 13 * luck) * Math.min(1, 0.62 + hair.len[i] * 0.13);
      inst[o + 3] = luck;
      inst[o + 4] = hair.freq[i];
      inst[o + 5] = hair.blunt[i];
      inst[o + 6] = over ? -0.17 + 0.22 * depth + 0.12 * (((luck * 97) % 1) - 0.5) : -0.36;
      inst[o + 7] = hair.shine[i];
      inst[o + 8] = hair.frizz[i];
      inst[o + 9] = hair.roots[i].phase;
    }
    const cut = hair.offcuts;
    this.falling = 0;
    if (cut.alive) {
      for (let i = 0; i < OFFCUTS; i++) {
        if (cut.age[i] < 0) continue;
        const row = STRANDS + this.falling;
        for (let j = 0; j < POINTS; j++) {
          const k = i * POINTS + j, t = (row * POINTS + j) * 4;
          ptData[t] = cut.pos[k * 2];
          ptData[t + 1] = cut.pos[k * 2 + 1];
          ptData[t + 2] = cut.curl[k];
          ptData[t + 3] = cut.wet[i];
          colData[t] = cut.col[k * 3];
          colData[t + 1] = cut.col[k * 3 + 1];
          colData[t + 2] = cut.col[k * 3 + 2];
          colData[t + 3] = 0;
        }
        const { luck, phase } = hair.roots[cut.from[i]];
        const o = row * PER;
        inst[o] = row;
        inst[o + 1] = cut.len[i];
        inst[o + 2] = luck < 0.1 ? 5 : 19 + 11 * luck;
        inst[o + 3] = luck;
        inst[o + 4] = cut.freq[i];
        inst[o + 5] = 0.35;
        inst[o + 6] = 0;
        inst[o + 7] = 0.4;
        inst[o + 8] = 0.2;
        inst[o + 9] = phase;
        this.falling++;
      }
    }
    const rows = STRANDS + this.falling;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pts);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, rows, gl.RGBA, gl.FLOAT, ptData);
    gl.bindTexture(gl.TEXTURE_2D, this.cols);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, rows, gl.RGBA, gl.UNSIGNED_BYTE, colData);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, rows * PER);
  }

  /** Draw the hair behind the head, or the hair over it with whatever is falling. */
  draw(which: 'back' | 'front', view: View, skull: Hair['skull']): void {
    const { gl } = this;
    const from = which === 'back' ? 0 : this.firstFront;
    const count = which === 'back' ? this.firstFront : STRANDS + this.falling - this.firstFront;
    if (!count) return;
    gl.useProgram(this.program);
    gl.uniform4f(this.uView, view[0], view[1], view[2], view[3]);
    gl.uniform4f(this.uSkull, skull.cx, skull.cy, skull.rx, skull.ry);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.cols);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pts);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    // WebGL has no first instance: move the attributes along instead.
    for (let i = 0; i < 3; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, PER * 4, (from * PER + i * 4) * 4);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STEPS + 1) * 2, count);
    gl.bindVertexArray(null);
  }
}
