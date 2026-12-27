/**
 * Macro: every surface from so close that you see it give way. WebGL lights a field of heights the
 * finger presses into (`Relief`), so sand keeps its furrows, foil its creases and fog its wiped
 * patch until they slowly mend. Without WebGL 2 the Original's drawing stands in.
 */
import { createDynRes } from '@tggame/base/client/canvas';
import type { SceneId } from '../../../shared/src/scenes';
import { continuousHue, SCALE } from '../../../shared/src/scenes';
import { Relief } from '../../../shared/src/looks/relief';
import { softLimit, stepSpring, type Spring } from '../../../shared/src/looks/spring';
import { makeCanvas, Surface } from '../render';
import { lineArt, type ArtName } from './art';
import { FRAGMENTS, VERTEX } from './macroShaders';

type Uniform = number | number[] | Float32Array;

/** The one WebGL canvas, drawn off screen and copied onto the stage. Kept for good: browsers allow only a few. */
class Lamp {
  readonly canvas = makeCanvas(1, 1);
  private gl: WebGL2RenderingContext | null;
  private programs = new Map<SceneId, { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }>();
  private fieldTex: WebGLTexture | null = null;
  private picTex: WebGLTexture | null = null;
  /** Goes up when the context was lost and came back, and every texture with it. */
  life = 0;

  constructor() {
    this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.programs.clear();
      this.fieldTex = this.picTex = null;
      this.life++;
    });
  }

  ready(): boolean {
    return !!this.gl && !this.gl.isContextLost();
  }

  private program(scene: SceneId): { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null> } | null {
    const gl = this.gl!;
    const had = this.programs.get(scene);
    if (had) return had;
    const program = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENTS[scene]],
    ] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(program, sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(scene, gl.getShaderInfoLog(sh));
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const made = { program, at: new Map<string, WebGLUniformLocation | null>() };
    this.programs.set(scene, made);
    return made;
  }

  private texture(unit: number, had: WebGLTexture | null, mips: boolean): WebGLTexture {
    const gl = this.gl!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    const tex = had ?? gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (!had) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    }
    return tex;
  }

  setPicture(pic: HTMLCanvasElement): void {
    const gl = this.gl!;
    this.picTex = this.texture(1, this.picTex, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Light one frame. Returns false when it could not, and somebody else must draw. */
  draw(scene: SceneId, w: number, h: number, scale: number, field: Relief, values: Record<string, Uniform>): boolean {
    if (!this.ready()) return false;
    const made = this.program(scene);
    if (!made) return false;
    const gl = this.gl!;
    const bw = Math.max(1, Math.round(w * scale));
    const bh = Math.max(1, Math.round(h * scale));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    gl.viewport(0, 0, bw, bh);
    gl.useProgram(made.program);
    this.fieldTex = this.texture(0, this.fieldTex, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.w, field.h, 0, gl.RED, gl.FLOAT, field.data);
    this.picTex = this.texture(1, this.picTex, true);
    const at = (name: string): WebGLUniformLocation | null => {
      if (!made.at.has(name)) made.at.set(name, gl.getUniformLocation(made.program, name));
      return made.at.get(name) ?? null;
    };
    gl.uniform1i(at('uField'), 0);
    gl.uniform1i(at('uPic'), 1);
    gl.uniform2f(at('uRes'), w, h);
    gl.uniform2f(at('uGrid'), field.w, field.h);
    gl.uniform1f(at('uScale'), bh / h);
    // A name says its shape: `x[2]` is an array of pairs, and a bare list is one vector.
    for (const [key, v] of Object.entries(values)) {
      const [name, size] = key.split(':');
      const loc = at(name);
      if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (size === '1') gl.uniform1fv(loc, v);
      else if (size === '4') gl.uniform4fv(loc, v);
      else gl.uniform3fv(loc, v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
}

let lamp: Lamp | null = null;

/** A colour as the shaders want it. */
function hsl(hue: number, s: number, l: number): [number, number, number] {
  const f = (n: number): number => {
    const k = (n + hue / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** Where the goo is held: the point taken hold of, and how far it has come from there. */
type Pull = { gx: number; gy: number; x: Spring; y: Spring; held: boolean };
type Runner = { x: number; y: number; r: number; v: number; rest: number };

const DEFLATED = 8200; // ms a popped bubble stays flat before it fills again
const REFILL = 900;
/** How far from its middle, in radii, the goo may carry a charm. */
const CHARM_REACH = 1.5;

export class MacroSurface extends Surface {
  private relief = new Relief(8, 8);
  /** What the relief goes back to: flat, or the raked garden. */
  private rested: Float32Array | null = null;
  private cell = 4;
  private pulls: Pull[] = [];
  private runners: Runner[] = [];
  private ringing = new Float32Array(SCALE.length);
  private gap = 64;
  private stones: number[] = [];
  private rakeX = 1;
  private rakeY = 0;
  private window: HTMLCanvasElement | null = null;
  private windowUp = -1;
  private charmLayer: HTMLCanvasElement | null = null;
  private res = createDynRes();
  private lamp = (lamp ??= new Lamp());

  override resize(): void {
    super.resize();
    this.lay();
  }

  override setScene(scene: SceneId): void {
    super.setScene(scene);
    this.pulls = [];
    this.ringing.fill(0);
    this.lay();
  }

  /** A fresh surface for the scene and size. */
  private lay(): void {
    if (this.w <= 0) return;
    this.cell = this.scene === 'sand' ? 2.8 : 4;
    const longest = this.scene === 'sand' ? 480 : 320;
    this.cell = Math.max(this.cell, Math.max(this.w, this.h) / longest);
    this.relief = new Relief(Math.max(8, Math.ceil(this.w / this.cell)), Math.max(8, Math.ceil(this.h / this.cell)));
    this.rested = null;
    if (this.scene === 'sand') this.rakeGarden();
    if (this.scene === 'rain') {
      this.window = null;
      this.runners = Array.from({ length: 9 }, () => ({ x: Math.random() * this.w, y: Math.random() * this.h, r: 4 + Math.random() * 5, v: 0, rest: Math.random() * 6 }));
    }
  }

  /** Straight raked lines, with rings round three pebbles. */
  private rakeGarden(): void {
    const { w, h } = this;
    const m = Math.min(w, h);
    this.stones = [w * 0.7, h * 0.36, m * 0.15, m * 0.115, w * 0.7 + m * 0.2, h * 0.36 + m * 0.13, m * 0.07, m * 0.055, w * 0.22, h * 0.7, m * 0.095, m * 0.075];
    const pitch = Math.max(15, m * 0.03);
    const { data, w: gw, h: gh } = this.relief;
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const x = (i + 0.5) * (w / gw);
        const y = (j + 0.5) * (h / gh);
        const big = Math.hypot((x - this.stones[0]) / 1.25, y - this.stones[1]) - this.stones[2];
        const small = Math.hypot((x - this.stones[8]) / 1.2, y - this.stones[9]) - this.stones[10];
        const reach = Math.min(big, small);
        const along = reach < pitch * 4 ? reach : y + Math.sin(x / w * 5) * 10;
        data[j * gw + i] = Math.sin((along / pitch) * Math.PI * 2) * 0.36;
      }
    }
    this.rested = data.slice();
  }

  protected override makeBubbles(): void {
    if (this.scene !== 'bubbles') return;
    const gap = Math.max(58, Math.min(92, Math.min(this.w, this.h) * 0.13));
    this.gap = gap;
    this.bubbles = [];
    const row = gap * 0.866;
    for (let r = 0; (r + 0.5) * row < this.h + gap / 2; r++) {
      const off = (r % 2) * 0.5;
      for (let c = -1; (c + off + 0.5) * gap < this.w + gap / 2; c++) {
        this.bubbles.push({ x: (c + off + 0.5) * gap, y: (r + 0.5) * row, r: gap * 0.45 - 6, phase: 0, poppedAt: 0 });
      }
    }
  }

  // ---- the finger

  /** Goo that is being held is still goo, however far out it has been pulled. */
  protected override zoneAt(x: number, y: number): 'bow' | 'shell' | 'slime' | 'none' {
    const zone = super.zoneAt(x, y);
    return zone === 'none' && this.pulls.some((p) => p.held) ? 'slime' : zone;
  }

  protected override touched(x: number, y: number, dx: number, dy: number, poke: boolean): void {
    const c = this.cell;
    const rub = (r: number, depth: number, ridge = 0): void => {
      if (poke) this.relief.press(x / c, y / c, r / c, depth, ridge);
      else this.relief.stroke((x - dx) / c, (y - dy) / c, x / c, y / c, r / c, depth, ridge);
    };
    if (this.scene === 'slime') {
      if (this.slimeAction !== 'slime') return;
      const { r } = this.blob();
      const grip = this.pulls.find((p) => p.held);
      if (!grip) {
        this.pulls.unshift({ gx: x, gy: y, x: { pos: 0, v: 0 }, y: { pos: 0, v: 0 }, held: true });
        this.pulls.length = Math.min(3, this.pulls.length);
      }
      rub(r * 0.24, poke ? -1 : -0.75, 0.5);
    } else if (this.scene === 'rain') {
      rub(poke ? 26 : 22, 1);
    } else if (this.scene === 'paper') {
      rub(Math.max(70, Math.min(this.w, this.h) * 0.14), 1);
    } else if (this.scene === 'sand') {
      if (poke) {
        rub(20, -1, 0.6);
        return;
      }
      const d = Math.hypot(dx, dy);
      if (d < 0.5) return;
      // The rake turns after the hand, not with every tremble of it.
      const turn = Math.min(1, d / 24);
      this.rakeX += (dx / d - this.rakeX) * turn;
      this.rakeY += (dy / d - this.rakeY) * turn;
      const n = Math.hypot(this.rakeX, this.rakeY) || 1;
      const sx = -this.rakeY / n;
      const sy = this.rakeX / n;
      const pitch = Math.max(14, Math.min(this.w, this.h) * 0.027);
      // The bar smooths what was there, only where it lies: a round press would rub out the furrows behind it.
      for (let q = -5; q <= 5; q++) this.relief.press((x + (sx * q * pitch) / 2) / c, (y + (sy * q * pitch) / 2) / c, (pitch * 0.6) / c, 0);
      for (let t = -2; t <= 2; t++) {
        const ox = sx * t * pitch;
        const oy = sy * t * pitch;
        this.relief.stroke((x - dx + ox) / c, (y - dy + oy) / c, (x + ox) / c, (y + oy) / c, (pitch * 0.44) / c, -0.7, 0.42);
      }
    }
  }

  override release(): void {
    super.release();
    for (const p of this.pulls) p.held = false;
    // Water gathers where the wiping stopped, and runs.
    if (this.scene === 'rain') {
      this.runners.unshift({ x: this.lastX, y: this.lastY + 14, r: 8, v: 0, rest: 0.2 });
      this.runners.length = Math.min(16, this.runners.length);
    }
  }

  override pressKey(index: number): void {
    super.pressKey(index);
    this.ringing[index] = 1;
  }

  // ---- the frame

  override frame(now: number): void {
    const before = this.lastNow;
    if (before) this.res.sample(now - before);
    super.frame(now);
  }

  /** One lit picture on the stage, or false when there is no light to be had. */
  private light(now: number, values: Record<string, Uniform>): boolean {
    const scale = Math.min(this.dpr, this.res.dpr(this.w, this.h, 2));
    const t = (now / 1000) * this.ambient();
    if (!this.lamp.draw(this.scene, this.w, this.h, scale, this.relief, { uT: t % 4000, ...values })) return false;
    this.ctx.drawImage(this.lamp.canvas, 0, 0, this.w, this.h);
    return true;
  }

  protected override drawSlime(now: number, dt: number): void {
    const { cx, cy, r } = this.blob();
    for (const p of this.pulls) {
      const want = p.held ? softLimit(this.lastX - p.gx, this.lastY - p.gy, r * 0.62) : { x: 0, y: 0 };
      // Held, the goo follows the finger; let go, it swings back past its place a few times.
      stepSpring(p.x, want.x, p.held ? 420 : 110, p.held ? 30 : 5.5, dt);
      stepSpring(p.y, want.y, p.held ? 420 : 110, p.held ? 30 : 5.5, dt);
      if (p.held) {
        // It slips, slowly, so a long pull lets go of where it began.
        p.gx += (this.lastX - p.gx - p.x.pos) * Math.min(1, dt * 1.6);
        p.gy += (this.lastY - p.gy - p.y.pos) * Math.min(1, dt * 1.6);
      }
    }
    this.relief.slump(0.22);
    this.relief.relax(dt, 1.9);
    if (this.charms.length && this.lamp.ready()) this.drawCharmLayer(cx, cy, r, dt);
    const hue = continuousHue(this.slimeStep);
    const pull = new Float32Array(12);
    this.pulls.forEach((p, i) => pull.set([p.gx + p.x.pos, p.gy + p.y.pos, p.x.pos, p.y.pos], i * 4));
    const lit = this.light(now, {
      uBlob: [cx, cy, r],
      'uPull:4': pull,
      'uShell:1': this.shellPatches.map((p) => (p.gone ? 0 : 1)),
      'uBow:1': this.bowPatches.map((p) => (p.gone ? 2 : p.progress)),
      uBowOn: this.bowRemaining() > 0 ? 1 : 0,
      uLight: hsl(hue, 0.92, 0.88),
      uMid: hsl(hue, 0.78, 0.7),
      uDark: hsl(hue + 14, 0.66, 0.5),
      uCharms: this.charms.length ? 1 : 0,
      uCharmBox: [cx - r * CHARM_REACH, cy - r * CHARM_REACH, r * CHARM_REACH * 2],
    });
    if (!lit) {
      super.drawSlime(now, dt);
      return;
    }
    const { ctx } = this;
    this.stepShards(now, dt);
    for (const s of this.shards) {
      const age = (now - s.born) / s.life;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.a);
      ctx.globalAlpha = 1 - age * age;
      const g = ctx.createLinearGradient(-9, -9, 9, 9);
      const cloth = s.kind === 'fabric';
      g.addColorStop(0, cloth ? '#ffd9e6' : '#a9683f');
      g.addColorStop(0.45, cloth ? '#ee90b0' : '#6e3a1e');
      g.addColorStop(1, cloth ? '#b85a7e' : '#33170a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-10, -5);
      ctx.lineTo(3, -9);
      ctx.lineTo(11, 1);
      ctx.lineTo(1, 9);
      ctx.lineTo(-8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** The charms go on a picture of their own, which the goo then bends and tints. */
  private drawCharmLayer(cx: number, cy: number, r: number, dt: number): void {
    // Only the square the goo can reach, not the stage: this goes to the GPU every frame.
    const cw = 640;
    const ch = 640;
    const k = cw / (r * CHARM_REACH * 2);
    const x0 = cx - r * CHARM_REACH;
    const y0 = cy - r * CHARM_REACH;
    this.charmLayer ??= makeCanvas(cw, ch);
    const g = this.charmLayer.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const density = this.charmDensity();
    for (const c of this.charms) {
      const at = this.stepCharm(c, dt, cx, cy, r * 0.96, r * 0.84);
      const sprite = this.charmSprite(c.charmId);
      if (!sprite) continue;
      // Charms are in the goo: where it is pulled, they come along.
      for (const p of this.pulls) {
        const f = Math.exp(-((at.x - p.gx) ** 2 + (at.y - p.gy) ** 2) / (r * r * 0.3));
        at.x += p.x.pos * f;
        at.y += p.y.pos * f;
      }
      const size = r * c.sizeFrac * 2.2 * density;
      const cos = Math.cos(c.spinAngle) * k;
      const sin = Math.sin(c.spinAngle) * k;
      g.setTransform(cos, sin, -sin, cos, (at.x - x0) * k, (at.y - y0) * k);
      g.drawImage(sprite, -size / 2, -size / 2, size, size);
    }
    this.lamp.setPicture(this.charmLayer);
    this.windowUp = -1;
  }

  protected override drawRain(now: number, dt: number): void {
    if (this.lamp.ready() && (!this.window || this.windowUp !== this.lamp.life)) {
      this.window ??= paintNight(this.w, this.h);
      this.lamp.setPicture(this.window);
      this.windowUp = this.lamp.life;
    }
    this.relief.relax(dt, 16);
    const amb = this.ambient();
    const run = new Float32Array(48);
    this.runners.forEach((d, i) => {
      if (d.rest > 0) d.rest -= dt * amb;
      else {
        // A drop runs, sticks, and runs again.
        d.v += (60 + d.r * 14 - d.v) * Math.min(1, dt * 2);
        const y = d.y + d.v * dt * amb;
        const x = d.x + Math.sin(d.y / 17) * 14 * dt * amb;
        this.relief.stroke(d.x / this.cell, d.y / this.cell, x / this.cell, y / this.cell, Math.max(1.3, (d.r * 0.9) / this.cell), 0.75);
        d.x = x;
        d.y = y;
        d.r = Math.max(3, d.r - dt * 0.5);
        if (Math.random() < dt * 0.5) {
          d.rest = 0.5 + Math.random() * 3;
          d.v = 0;
        }
        if (d.y > this.h + 20) Object.assign(d, { x: Math.random() * this.w, y: -10 + Math.random() * this.h * 0.4, r: 5 + Math.random() * 5, v: 0, rest: Math.random() * 7 });
      }
      run.set([d.x, d.y, d.r], i * 3);
    });
    if (!this.light(now, { 'uRun:3': run })) super.drawRain(now, dt);
  }

  protected override drawBubbles(now: number, dt: number): void {
    this.relief.clear();
    for (const b of this.bubbles) {
      if (!b.poppedAt) continue;
      const age = now - b.poppedAt;
      if (age > DEFLATED + REFILL) b.poppedAt = 0;
      else {
        const flat = age < DEFLATED ? Math.min(1, 0.3 + age / 90) : 1 - (age - DEFLATED) / REFILL;
        this.relief.press(b.x / this.cell - 0.5, b.y / this.cell - 0.5, (this.gap * 0.5) / this.cell, flat);
      }
    }
    if (!this.light(now, { uGap: this.gap })) super.drawBubbles(now, dt);
  }

  protected override drawPaper(now: number): void {
    this.relief.relax(this.dt, 11);
    if (!this.light(now, {})) super.drawPaper(now);
  }

  protected override drawKeys(now: number): void {
    const keep = Math.pow(0.5, this.dt / 0.25);
    for (let i = 0; i < this.ringing.length; i++) this.ringing[i] *= keep;
    if (!this.light(now, { 'uPress:1': this.ringing })) super.drawKeys(now);
  }

  protected override drawSand(now: number, dt: number): void {
    // The garden rakes itself again, over a couple of minutes.
    if (this.rested && !this.held) {
      const back = 1 - Math.pow(0.5, dt / 45);
      const { data } = this.relief;
      for (let i = 0; i < data.length; i++) data[i] += (this.rested[i] - data[i]) * back;
    }
    if (!this.light(now, { 'uStone:4': this.stones })) super.drawSand(now, dt);
  }
}

/** A town at night, out of focus: what the fogged window looks out on. */
function paintNight(w: number, h: number): HTMLCanvasElement {
  const k = 1024 / Math.max(w, h);
  const c = makeCanvas(w * k, h * k);
  const g = c.getContext('2d')!;
  const cw = c.width;
  const ch = c.height;
  const sky = g.createLinearGradient(0, 0, 0, ch);
  sky.addColorStop(0, '#0c1c33');
  sky.addColorStop(0.5, '#1f3d5c');
  sky.addColorStop(0.68, '#6a5a6d');
  sky.addColorStop(0.75, '#25334a');
  sky.addColorStop(1, '#0a1424');
  g.fillStyle = sky;
  g.fillRect(0, 0, cw, ch);
  for (let x = -20; x < cw; ) {
    const bw = 50 + Math.random() * 90;
    const bh = ch * (0.16 + Math.random() * 0.26);
    g.fillStyle = `rgba(12, 22, 40, ${0.55 + Math.random() * 0.4})`;
    g.fillRect(x, ch * 0.76 - bh, bw, bh);
    x += bw * 0.86;
  }
  const lights = ['255,190,96', '255,214,150', '255,120,92', '120,200,255', '255,240,214', '116,232,190'];
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 150; i++) {
    const y = ch * (0.22 + Math.random() * 0.4 + Math.random() * 0.25);
    const x = Math.random() * cw;
    const r = 5 + Math.random() * 18 * (y / ch);
    const col = lights[Math.floor(Math.random() * lights.length)];
    const a = 0.25 + Math.random() * 0.5;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = `rgba(${col}, ${a})`;
    g.fill();
    g.strokeStyle = `rgba(${col}, ${a * 0.7})`;
    g.lineWidth = 1.5;
    g.stroke();
    // and again, smeared, in the wet street
    const wet = g.createLinearGradient(0, ch * 0.8, 0, ch);
    wet.addColorStop(0, `rgba(${col}, ${a * 0.35})`);
    wet.addColorStop(1, `rgba(${col}, 0)`);
    g.fillStyle = wet;
    g.fillRect(x - r * 0.6, ch * 0.8, r * 1.2, ch * 0.2);
  }
  return c;
}

// ---- the buttons: one lit ball of each stuff, worked out a pixel at a time ----------------------

type Stuff = (nx: number, ny: number, nz: number, lit: number, shine: number) => [number, number, number];

function ball(stuff: Stuff, rough = 0, bumps: (x: number, y: number) => [number, number] = () => [0, 0]): HTMLCanvasElement {
  const S = 112;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S) * 2 - 1;
      const y = ((j + 0.5) / S) * 2 - 1;
      const r = Math.hypot(x, y) / 0.96;
      if (r >= 1.03) continue;
      const [bx, by] = bumps(x, y);
      let nx = x + bx + (Math.random() - 0.5) * rough;
      let ny = y + by + (Math.random() - 0.5) * rough;
      let nz = Math.sqrt(Math.max(0.02, 1 - Math.min(1, r) ** 2));
      const n = Math.hypot(nx, ny, nz);
      nx /= n;
      ny /= n;
      nz /= n;
      const lit = Math.max(0, nx * -0.52 + ny * -0.62 + nz * 0.59);
      // the studio window, reflected
      const wx = (2 * nz * nx) / 1 + 0.72;
      const wy = (2 * nz * ny) / 1 + 0.8;
      const shine = Math.abs(wx) < 0.3 && Math.abs(wy) < 0.26 && Math.abs(wx) > 0.02 ? 1 : 0;
      const rgb = stuff(nx, ny, nz, lit, shine);
      const k = (j * S + i) * 4;
      for (let q = 0; q < 3; q++) img.data[k + q] = Math.max(0, Math.min(255, rgb[q] * 255));
      img.data[k + 3] = 255 * Math.max(0, Math.min(1, (1.0 - r) * 40 + 0.5));
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

const BALLS: Record<SceneId, () => HTMLCanvasElement> = {
  slime: () => ball((nx, ny, nz, lit, sh) => [1 * (0.7 + 0.35 * lit) + sh * 0.5, 0.52 + 0.3 * lit + 0.22 * Math.max(0, nx * 0.6 + ny * 0.6) + sh * 0.5, 0.7 + 0.22 * lit + sh * 0.4]),
  rain: () =>
    ball(
      (nx, ny, nz, lit, sh) => [0.2 + 0.34 * lit + (1 - nz) * 0.2 + sh * 0.7, 0.36 + 0.36 * lit + (1 - nz) * 0.22 + sh * 0.7, 0.55 + 0.36 * lit + (1 - nz) * 0.2 + sh * 0.6],
      0,
      (x, y) => (Math.hypot(x - 0.3, y - 0.25) < 0.26 ? [(x - 0.3) * 3, (y - 0.25) * 3] : Math.hypot(x + 0.35, y - 0.45) < 0.15 ? [(x + 0.35) * 5, (y - 0.45) * 5] : [0, 0]),
    ),
  bubbles: () =>
    ball(
      (nx, ny, nz, lit, sh) => [0.98 * (0.62 + 0.42 * lit) + sh * 0.4, 0.62 * (0.7 + 0.45 * lit) + sh * 0.5, 0.52 * (0.72 + 0.5 * lit) + sh * 0.5],
      0,
      (x, y) => {
        const s = 0.42;
        const row = Math.round(y / (s * 0.866));
        const off = (Math.abs(row) % 2) * 0.5;
        const cx = (Math.round(x / s - off) + off) * s;
        const dx = (x - cx) / (s * 0.46);
        const dy = (y - row * s * 0.866) / (s * 0.46);
        return Math.hypot(dx, dy) < 1 ? [dx * 0.8, dy * 0.8] : [0, 0];
      },
    ),
  paper: () =>
    ball(
      (nx, ny, nz, lit, sh) => {
        const v = 0.42 + 0.55 * lit + 0.22 * Math.sin(nx * 9 + ny * 7) + sh * 0.4;
        return [v * 1.05, v * 0.78, v * 0.7];
      },
      0,
      (x, y) => {
        const f = (a: number): number => Math.sin(Math.floor(x * 3.4 + y * 1.3 + a) * 12.9 + Math.floor(y * 3.7 - x * 1.6 + a) * 78.2) * 0.55;
        return [f(0), f(7.3)];
      },
    ),
  keys: () =>
    ball((nx, ny, nz, lit, sh) => {
      const ring = 0.5 + 0.5 * Math.sin(nx * 26 + Math.sin(ny * 5) * 2.4);
      return [(0.5 + 0.2 * ring) * (0.45 + 0.75 * lit) + sh * 0.5, (0.2 + 0.12 * ring) * (0.45 + 0.75 * lit) + sh * 0.5, (0.1 + 0.07 * ring) * (0.45 + 0.75 * lit) + sh * 0.5];
    }),
  sand: () => ball((_nx, _ny, _nz, lit) => [0.4 + 0.62 * lit, 0.36 + 0.52 * lit, 0.36 + 0.4 * lit], 0.42, (x, y) => [Math.cos((x + y * 0.5) * 22) * 0.3, Math.cos((x + y * 0.5) * 22) * 0.15]),
};

export const macroKit = {
  make: (canvas: HTMLCanvasElement): Surface => new MacroSurface(canvas),
  art: (name: ArtName): Element => (name in BALLS ? BALLS[name as SceneId]() : lineArt(name)),
};
