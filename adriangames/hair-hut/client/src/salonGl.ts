/**
 * The whole picture, back to front: salon, chair, the hair behind the head, the customer, the
 * hair over them, and whatever is in the air. Hair is painted into a picture of its own first,
 * which is what gives it one ink line round the outside, a bright rim towards the window, and a
 * soft shadow on the face and shoulders.
 */
import { createProgram, watchContext } from '@tggame/base/client/gl/context';
import { createTarget, drawInto, sizeTarget, type Target } from '@tggame/base/client/gl/target';
import { textureFrom, type Picture } from '@tggame/base/client/gl/texture';
import { SCENE_H, SCENE_W } from '../../shared/src/groom';
import type { Hair } from '../../shared/src/hair';
import { accessoryById, expressionKey, FACE_RECT, type AccessoryId, type FaceId } from '../../shared/src/looks';
import { HairGl, type Gl2, type View } from './hairGl';
import { FLOATS as BIT_FLOATS, MAX_BITS, type Bits } from './bits';

export interface Shot {
  hair: Hair;
  /** Keys of the pictures given to `picture`. */
  body: string;
  eyes: string;
  accessory: AccessoryId;
  face: FaceId;
  /** 0 eyes open … 1 shut. */
  blink: number;
  /** The backdrop, the one being left, and how far between them (1 = there). */
  room: string;
  from: string | null;
  slide: number;
  /** +1 when the new room is to the right. */
  way: number;
}

/** Where the closed eyes go over the open ones, in scene pixels. */
const EYES = [360, 385, 664, 520] as const;
const CHAIR = [-70, 640, 1094, 1595] as const;

const QUAD = `#version 300 es
precision highp float;
uniform vec4 u_rect;
uniform vec4 u_uv;
out vec2 v_uv;
out vec2 v_at;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  v_at = c;
  v_uv = mix(u_uv.xy, u_uv.zw, c);
  gl_Position = vec4(mix(u_rect.xy, u_rect.zw, c), 0.0, 1.0);
}`;

const PICTURE = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform float u_alpha;
in vec2 v_uv;
out vec4 o;
void main() { o = texture(u_tex, v_uv) * u_alpha; }`;

/** The customer, with the hair's shadow on them. */
const BODY = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform sampler2D u_hair;
uniform vec4 u_size; // target size, pixels to a scene pixel, alpha
uniform float u_soft;
in vec2 v_uv;
in vec2 v_at;
out vec4 o;
void main() {
  vec4 c = texture(u_tex, v_uv);
  float k = u_size.z;
  vec2 at = gl_FragCoord.xy;
  float near = textureLod(u_hair, (at + vec2(3.0, 7.0) * k) / u_size.xy, log2(max(1.0, 7.0 * k))).a;
  float far = textureLod(u_hair, (at + vec2(10.0, 24.0) * k) / u_size.xy, log2(max(1.0, 26.0 * k))).a;
  float shade = clamp(near * 0.38 + far * 0.34, 0.0, 0.62);
  c.rgb *= mix(vec3(1.0), vec3(0.42, 0.24, 0.3), shade);
  vec2 e = min(v_at, 1.0 - v_at);
  float edge = u_soft > 0.0 ? smoothstep(0.0, u_soft, min(e.x, e.y)) : 1.0;
  o = c * u_size.w * edge;
}`;

const HAIR = `#version 300 es
precision highp float;
uniform sampler2D u_hair;
uniform vec4 u_size; // target size, pixels to a scene pixel, rim strength
out vec4 o;
void main() {
  vec2 px = 1.0 / u_size.xy;
  vec2 at = gl_FragCoord.xy * px;
  float k = u_size.z;
  vec4 c = textureLod(u_hair, at, 0.0);
  float r = max(1.0, 2.1 * k);
  vec4 grown = c;
  for (int i = 0; i < 8; i++) {
    float t = float(i) * 0.7854;
    vec4 s = textureLod(u_hair, at + vec2(cos(t), sin(t)) * r * px, 0.0);
    grown = s.a > grown.a ? s : grown;
  }
  // Ink goes round the shape of the hair, not round every stray end of it.
  float body = smoothstep(0.1, 0.42, textureLod(u_hair, at, log2(max(1.0, 7.0 * k))).a);
  float open = textureLod(u_hair, at + vec2(6.0, 5.0) * k * px, 1.0).a;
  float wide = textureLod(u_hair, at + vec2(15.0, 12.0) * k * px, 2.0).a;
  float rim = ((1.0 - open) * 0.55 + (1.0 - wide) * 0.3) * body * body;
  vec3 col = c.rgb + c.a * rim * u_size.w * (vec3(0.42, 0.27, 0.14) + 0.5 * c.rgb);
  vec3 ink = grown.a > 0.0 ? grown.rgb / grown.a * 0.3 : vec3(0.0);
  float line = clamp(grown.a * 1.2 - 0.1, 0.0, 1.0) * (1.0 - c.a) * 0.82 * body;
  o = vec4(min(col, vec3(c.a)) + ink * line, c.a + line);
}`;

const BITS_V = `#version 300 es
precision highp float;
in vec4 a_a; // x, y, size, kind
in vec4 a_b; // r, g, b, alpha
in vec2 a_c; // turn, spare
uniform vec4 u_view;
out vec2 v_p;
out vec4 v_col;
flat out int v_kind;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  v_p = c; v_col = a_b; v_kind = int(a_a.w);
  float s = sin(a_c.x), k = cos(a_c.x);
  vec2 at = a_a.xy + mat2(k, s, -s, k) * c * a_a.z;
  gl_Position = vec4(at * u_view.xy + u_view.zw, 0.0, 1.0);
}`;

const BITS_F = `#version 300 es
precision highp float;
in vec2 v_p;
in vec4 v_col;
flat in int v_kind;
out vec4 o;
void main() {
  float d = length(v_p), a = 0.0;
  vec3 c = v_col.rgb;
  if (v_kind == 0) { // bubble
    float ring = smoothstep(0.98, 0.9, d) * smoothstep(0.62, 0.92, d);
    float glint = smoothstep(0.24, 0.1, length(v_p - vec2(-0.36, -0.4)));
    a = max(ring * 0.75, glint) + 0.16 * smoothstep(0.98, 0.9, d);
    c = mix(c, vec3(1.0), glint);
  } else if (v_kind == 1) { // drop
    vec2 q = vec2(v_p.x * (1.5 + 0.9 * -v_p.y), v_p.y);
    a = smoothstep(0.95, 0.7, length(q)) * 0.8;
    c = mix(c, vec3(1.0), smoothstep(0.35, 0.1, length(v_p - vec2(-0.12, 0.25))));
  } else if (v_kind == 2) { // sparkle
    vec2 q = abs(v_p);
    a = smoothstep(0.16, 0.0, q.x * q.y * 6.0 + d * 0.14 - 0.02) * smoothstep(1.0, 0.5, d);
  } else if (v_kind == 3) { // puff of warm air
    // Light, not smoke: it only adds.
    o = vec4(c * smoothstep(1.0, 0.0, d) * 0.16 * v_col.a, 0.0);
    return;
  } else { // heart
    vec2 q = vec2(abs(v_p.x) * 1.15, -v_p.y * 1.15 + 0.2);
    float h = length(q - vec2(0.38, 0.42)) - 0.42;
    float t = max(q.x * 0.76 + -q.y * 0.65 - 0.62, q.y - 0.42);
    a = smoothstep(0.05, -0.05, min(h, t));
  }
  o = vec4(c, 1.0) * a * v_col.a;
}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;
type Layers = { back: Target; front: Target };

export class SalonGl {
  private readonly gl: Gl2;
  private hairGl!: HairGl;
  private picture_!: WebGLProgram;
  private body_!: WebGLProgram;
  private comp!: WebGLProgram;
  private bits_!: WebGLProgram;
  private readonly at = new Map<WebGLProgram, Uniforms>();
  private bitsVao!: WebGLVertexArrayObject;
  private bitsBuffer!: WebGLBuffer;
  private readonly pictures = new Map<string, { pic: Picture; w: number; h: number; tex: WebGLTexture }>();
  private main: Layers | null = null;
  private thumb: Layers | null = null;
  private lost = false;

  /** Null where the browser has no WebGL 2. */
  static create(canvas: HTMLCanvasElement, redraw: () => void): SalonGl | null {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    return gl ? new SalonGl(canvas, gl, redraw) : null;
  }

  private constructor(readonly canvas: HTMLCanvasElement, gl: Gl2, redraw: () => void) {
    this.gl = gl;
    this.build();
    watchContext(canvas, () => { this.lost = true; }, () => {
      this.lost = false;
      this.main = this.thumb = null;
      this.build();
      for (const p of this.pictures.values()) p.tex = this.upload(p.pic);
      redraw();
    });
  }

  private build(): void {
    const { gl } = this;
    this.at.clear();
    this.hairGl = new HairGl(gl);
    const make = (v: string, f: string, names: string[], attribs: string[] = []): WebGLProgram => {
      const p = createProgram(gl, v, f, attribs);
      this.at.set(p, Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, `u_${n}`)])));
      return p;
    };
    this.picture_ = make(QUAD, PICTURE, ['rect', 'uv', 'tex', 'alpha']);
    this.body_ = make(QUAD, BODY, ['rect', 'uv', 'tex', 'hair', 'size', 'soft']);
    this.comp = make(QUAD, HAIR, ['rect', 'uv', 'hair', 'size']);
    this.bits_ = make(BITS_V, BITS_F, ['view'], ['a_a', 'a_b', 'a_c']);
    this.bitsVao = gl.createVertexArray()!;
    this.bitsBuffer = gl.createBuffer()!;
    gl.bindVertexArray(this.bitsVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bitsBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_BITS * BIT_FLOATS * 4, gl.DYNAMIC_DRAW);
    [4, 4, 2].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, BIT_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    });
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private upload(pic: Picture): WebGLTexture {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    const tex = textureFrom(gl, pic);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return tex;
  }

  /** Give the painter a picture to use under `key`. */
  picture(key: string, pic: HTMLImageElement): void {
    if (this.pictures.has(key)) return;
    this.pictures.set(key, { pic, w: pic.naturalWidth, h: pic.naturalHeight, tex: this.upload(pic) });
  }

  has(key: string): boolean {
    return this.pictures.has(key);
  }

  private layers(kind: 'main' | 'thumb', w: number, h: number): Layers | null {
    const { gl } = this;
    let l = this[kind];
    if (!l) {
      const back = createTarget(gl, w, h), front = createTarget(gl, w, h);
      if (!back || !front) return null;
      l = this[kind] = { back, front };
      for (const t of [back, front]) {
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    sizeTarget(gl, l.back, w, h);
    sizeTarget(gl, l.front, w, h);
    return l;
  }

  // ---- drawing

  /** One frame on the page's canvas. `scale` is canvas pixels to a scene pixel, at `(x, y)`. */
  draw(shot: Shot, bits: Bits, scale: number, x: number, y: number): void {
    if (this.lost) return;
    const { gl, canvas } = this;
    const w = canvas.width, h = canvas.height;
    const layers = this.layers('main', w, h);
    if (!layers) return;
    const view: View = [(2 * scale) / w, (-2 * scale) / h, (2 * x) / w - 1, 1 - (2 * y) / h];
    this.hairLayers(shot.hair, layers, view);
    drawInto(gl, null);
    this.room(shot.room, shot.from, shot.slide, shot.way, w, h);
    this.person(shot, layers, view, scale, w, h);
    this.drawBits(bits, view);
  }

  /** A small portrait on its own canvas: the style cards and the customer cards. */
  portrait(shot: Shot, w: number, h: number, scale: number, x: number, y: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const { gl } = this;
    const layers = this.lost ? null : this.layers('thumb', w, h);
    const into = layers && createTarget(gl, w, h);
    if (!layers || !into) return out;
    const view: View = [(2 * scale) / w, (-2 * scale) / h, (2 * x) / w - 1, 1 - (2 * y) / h];
    this.hairLayers(shot.hair, layers, view);
    drawInto(gl, into);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.person(shot, layers, view, scale, w, h, false);
    const px = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    drawInto(gl, null);
    gl.deleteFramebuffer(into.fbo);
    gl.deleteTexture(into.tex);
    // The GPU counts rows from the bottom and keeps colours multiplied by their alpha.
    const image = new ImageData(w, h);
    for (let row = 0; row < h; row++) {
      for (let k = 0; k < w; k++) {
        const s = ((h - 1 - row) * w + k) * 4, t = (row * w + k) * 4;
        const a = px[s + 3];
        image.data[t + 3] = a;
        for (let c = 0; c < 3; c++) image.data[t + c] = a ? (px[s + c] * 255) / a : 0;
      }
    }
    out.getContext('2d')!.putImageData(image, 0, 0);
    return out;
  }

  private hairLayers(hair: Hair, layers: Layers, view: View): void {
    const { gl } = this;
    this.hairGl.load(hair);
    gl.clearColor(0, 0, 0, 0);
    for (const which of ['back', 'front'] as const) {
      drawInto(gl, layers[which]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.hairGl.draw(which, view, hair.skull);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, layers[which].tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }

  private person(shot: Shot, layers: Layers, view: View, scale: number, w: number, h: number, chair = true): void {
    if (chair) this.scenePicture('chair', CHAIR, view);
    this.composite(layers.back, scale, w, h, 0.5);
    this.customer(shot.body, [0, 0, SCENE_W, SCENE_H], layers.front, view, scale, w, h, 1, 0);
    if (shot.face !== 'neutral') {
      this.customer(expressionKey(shot.body, shot.face), FACE_RECT, layers.front, view, scale, w, h, 1, 0);
    }
    if (shot.blink > 0.01) this.customer(shot.eyes, EYES, layers.front, view, scale, w, h, shot.blink, 0.16);
    this.composite(layers.front, scale, w, h, 0.85);
    if (shot.accessory !== 'none') {
      const accessory = accessoryById(shot.accessory);
      if (accessory.art) this.scenePicture(accessory.art, accessory.rect, view);
    }
  }

  private use(p: WebGLProgram): Uniforms {
    this.gl.useProgram(p);
    return this.at.get(p)!;
  }

  private bind(unit: number, tex: WebGLTexture, to: WebGLUniformLocation | null): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(to, unit);
  }

  private quad(u: Uniforms, x0: number, y0: number, x1: number, y1: number, uv: readonly number[] = [0, 0, 1, 1]): void {
    const { gl } = this;
    gl.uniform4f(u.rect, x0, y0, x1, y1);
    gl.uniform4f(u.uv, uv[0], uv[1], uv[2], uv[3]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private sceneQuad(u: Uniforms, r: readonly number[], v: View): void {
    this.quad(u, r[0] * v[0] + v[2], r[1] * v[1] + v[3], r[2] * v[0] + v[2], r[3] * v[1] + v[3]);
  }

  private scenePicture(key: string, rect: readonly number[], view: View): void {
    const p = this.pictures.get(key);
    if (!p) return;
    const u = this.use(this.picture_);
    this.gl.uniform1f(u.alpha, 1);
    this.bind(0, p.tex, u.tex);
    this.sceneQuad(u, rect, view);
  }

  /** The backdrop fills the canvas; going to another station slides the salon past. */
  private room(key: string, from: string | null, slide: number, way: number, w: number, h: number): void {
    const { gl } = this;
    gl.clearColor(0.96, 0.75, 0.7, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const t = slide * slide * (3 - 2 * slide);
    const show = (name: string, shift: number): void => {
      const p = this.pictures.get(name);
      if (!p) return;
      const u = this.use(this.picture_);
      gl.uniform1f(u.alpha, 1);
      this.bind(0, p.tex, u.tex);
      const fit = Math.max(w / p.w, h / p.h);
      const cw = w / (p.w * fit) / 2, ch = h / (p.h * fit) / 2;
      this.quad(u, -1 + shift * 2, 1, 1 + shift * 2, -1, [0.5 - cw, 0.5 - ch, 0.5 + cw, 0.5 + ch]);
    };
    if (from && slide < 1) show(from, -t * way);
    show(key, from ? (1 - t) * way : 0);
  }

  private customer(key: string, rect: readonly number[], front: Target, view: View, scale: number, w: number, h: number, alpha: number, soft: number): void {
    const p = this.pictures.get(key);
    if (!p) return;
    const { gl } = this;
    const u = this.use(this.body_);
    this.bind(1, front.tex, u.hair);
    this.bind(0, p.tex, u.tex);
    gl.uniform4f(u.size, w, h, scale, alpha);
    gl.uniform1f(u.soft, soft);
    this.sceneQuad(u, rect, view);
  }

  private composite(layer: Target, scale: number, w: number, h: number, rim: number): void {
    const u = this.use(this.comp);
    this.bind(0, layer.tex, u.hair);
    this.gl.uniform4f(u.size, w, h, scale, rim);
    this.quad(u, -1, -1, 1, 1);
  }

  private drawBits(bits: Bits, view: View): void {
    const count = bits.count;
    if (!count) return;
    const { gl } = this;
    const u = this.use(this.bits_);
    gl.uniform4f(u.view, view[0], view[1], view[2], view[3]);
    gl.bindVertexArray(this.bitsVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bitsBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, bits.data, 0, count * BIT_FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.bindVertexArray(null);
  }
}
