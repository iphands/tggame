/**
 * The Original look, and what every look shares: the wrap, the charms, the particles and the
 * touch rules. The other looks (`looks/`) extend `Surface` and redraw it.
 *
 * The pictures under the finger. Canvas 2D only — no image files, no `shadowBlur`,
 * no `ctx.filter` (both are frame-killers on WebKit). Richness comes from cached
 * static layers, pre-rendered sprites, gradients and layered light, never from
 * per-particle allocation.
 *
 * The main screen owns the requestAnimationFrame loop; the surface only knows
 * scenes, particles and where the touch last was. `main.ts` decides what a touch
 * sounds like, this decides what it looks like.
 */
import { fitDpr, PIXEL_BUDGET } from '@tggame/base/client/canvas';
import { reducedMotion } from '@tggame/base/client/dom';
import {
  BOW_PATCH_COUNT,
  CHARMS,
  DEFAULT_CHARM_COUNT,
  DEFAULT_SLIME_STEP,
  advanceSlimeStep,
  charmHome,
  charmPlacement,
  clampCharmCount,
  SHELL_PATCH_COUNT,
  bowPeelProgress,
  continuousHue,
  easeOutCubic,
  patchIndexAt,
  slimeBlobGeometry,
  splashCount,
  wobbleRadius,
  type SceneId,
} from '../../shared/src/scenes';

export type Ripple = { x: number; y: number; born: number; level: number };
export type Drop = { x: number; y: number; vx: number; vy: number; born: number; life: number };
type Bead = { x: number; y: number; r: number; seed: number };
type Streak = { x: number; y: number; v: number; seed: number };
export type Bubble = { x: number; y: number; r: number; phase: number; poppedAt: number };
export type Floater = { x: number; y: number; r: number; phase: number; seed: number };
export type PopBurst = { x: number; y: number; born: number; r: number; seed: number };
type Fibre = { x: number; y: number; a: number; len: number; shade: number };
type Grain = { x: number; y: number; vx: number; vy: number; born: number; life: number; shade: number };
type Dimple = { x: number; y: number; born: number };
/** One wrapping patch: a wedge of the slime. Bow patches peel by drag; shell patches break by poke. */
export type WrapPatch = {
  gone: boolean;
  progress: number; // bow only: 0 intact, 1 peeled
  seed: number;
  dots: { ang: number; rad: number }[]; // texture speckles, fixed per patch
};
export type Shard = { x: number; y: number; vx: number; vy: number; a: number; va: number; born: number; life: number; kind: 'fabric' | 'shell' };
type SlimeBubble = { x: number; y: number; r: number; born: number; seed: number };
type Strand = { x1: number; y1: number; x2: number; y2: number; born: number };
/** A charm suspended in the goo: an orbit home, plus a springy displacement from it. */
export type CharmInstance = {
  charmId: string;
  angle: number;
  radiusFrac: number;
  phase: number;
  sizeFrac: number; // radius as a fraction of the blob's x-radius
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  orbitSpeed: number; // rad/s around the blob centre, slightly different per charm
  orbitAngle: number; // accumulated orbit offset, advanced by dt while spinning
  spin: number; // rad/s on its own axis, slightly different per charm
  spinAngle: number; // accumulated own-axis rotation, advanced by dt while spinning
};

/** Twice base's usual budget: an iPad keeps its full sharpness, and only a 4K screen is held back. */
const PIXELS = PIXEL_BUDGET * 2;
const POP_LIFETIME = 1200; // ms before a popped bubble drifts back in
const BUBBLE_SPRITE = 128;
const CHARM_SPRITE = 96; // one baked emoji per charm type, drawn scaled per instance

/** Rounded-rect path, with a fallback for iPadOS before 16.4, where `roundRect` does not exist. */
export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** A soft white glow sprite, drawn scaled with `globalAlpha` for every highlight. */
function makeGlowSprite(): HTMLCanvasElement {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** One iridescent soap-film bubble, baked once and drawn scaled per bubble. */
function makeBubbleSprite(hue: number): HTMLCanvasElement {
  const c = makeCanvas(BUBBLE_SPRITE, BUBBLE_SPRITE);
  const g = c.getContext('2d')!;
  const cx = BUBBLE_SPRITE / 2;
  const grad = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0, 'rgba(255,255,255,0.10)');
  grad.addColorStop(0.55, `hsla(${hue}, 80%, 80%, 0.12)`);
  grad.addColorStop(0.82, `hsla(${hue}, 90%, 70%, 0.26)`);
  grad.addColorStop(0.96, `hsla(${hue}, 95%, 85%, 0.55)`);
  grad.addColorStop(1, `hsla(${hue}, 95%, 90%, 0.9)`);
  g.beginPath();
  g.arc(cx, cx, cx - 2, 0, Math.PI * 2);
  g.fillStyle = grad;
  g.fill();
  // A second film colour, sweeping the rim — soap, not glass.
  g.beginPath();
  g.arc(cx, cx, cx - 3, Math.PI * 0.15, Math.PI * 0.85);
  g.strokeStyle = `hsla(${(hue + 70) % 360}, 90%, 80%, 0.4)`;
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.arc(cx, cx, cx - 2, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 2;
  g.stroke();
  // Key light, upper left, and a small secondary glint.
  g.beginPath();
  g.ellipse(cx * 0.72, cx * 0.62, 15, 10, -0.6, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.beginPath();
  g.arc(cx * 1.24, cx * 1.16, 5, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.fill();
  return c;
}

/** One emoji, baked once at a fixed size and drawn scaled — 100 fillText calls a frame is too much. */
function makeCharmSprite(emoji: string): HTMLCanvasElement {
  const c = makeCanvas(CHARM_SPRITE, CHARM_SPRITE);
  const g = c.getContext('2d')!;
  g.font = `72px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(emoji, CHARM_SPRITE / 2, CHARM_SPRITE / 2 + 3);
  return c;
}

export class Surface {
  protected canvas: HTMLCanvasElement;
  protected ctx: CanvasRenderingContext2D;
  scene: SceneId = 'rain';
  protected w = 0;
  protected h = 0;
  protected dpr = 1;
  protected bg: HTMLCanvasElement | null = null;
  protected bgDirty = true;
  protected lastNow = 0;
  /** Seconds since the last frame, for a picture that is handed only the time. */
  protected dt = 0;
  protected lastTouchAt = 0;
  protected ripples: Ripple[] = [];
  protected drops: Drop[] = [];
  protected streaks: Streak[] = [];
  protected beads: Bead[] = [];
  protected bubbles: Bubble[] = [];
  protected floaters: Floater[] = [];
  protected popBursts: PopBurst[] = [];
  protected fibres: Fibre[] = [];
  protected grains: Grain[] = [];
  protected dimples: Dimple[] = [];
  protected bowPatches: WrapPatch[] = [];
  protected shellPatches: WrapPatch[] = [];
  protected shards: Shard[] = [];
  protected ribbonFlutter = 0; // performance.now() when the last bow patch peeled
  protected slimeBubbles: SlimeBubble[] = [];
  /** What the finger is on in slime mode, set by the latest `touch` — `main.ts` routes sound from it. */
  slimeAction: 'bow' | 'shell' | 'slime' | 'none' = 'none';
  protected slimeStep = DEFAULT_SLIME_STEP; // pink by default; a poke steps it, a drag flows it
  protected slimeLocked = false; // when locked, touches keep the colour where it is
  protected charmIds: string[] = []; // picked emoji types; all off until the player picks
  protected charmCount = DEFAULT_CHARM_COUNT; // total charms, dragged 1..100 in the panel
  protected charmSpinning = true; // on by default: charms orbit and spin, slowly and soothingly
  protected charms: CharmInstance[] = [];
  protected charmSprites = new Map<string, HTMLCanvasElement>();

  /** Lock or unlock the slime's colour. Unlocking resumes from the current hue. */
  setSlimeLocked(locked: boolean): void {
    this.slimeLocked = locked;
  }

  /** Pick which emoji types float in the slime. Unknown ids are dropped. */
  setCharms(ids: string[]): void {
    const known = new Set(CHARMS.map((c) => c.id));
    this.charmIds = [...new Set(ids.filter((id) => known.has(id)))];
    this.rebuildCharms();
  }

  /** Drag the count bar: charms appear or vanish live, existing ones keep their orbits. */
  setCharmCount(n: number): void {
    this.charmCount = clampCharmCount(n);
    this.rebuildCharms();
  }

  /** Turn the slow orbit-and-spin on or off. Off freezes each charm where it is. */
  setCharmSpinning(on: boolean): void {
    this.charmSpinning = on;
  }

  /** Resize the charm list to the wanted total, appending new orbits or popping the last. */
  protected rebuildCharms(): void {
    if (this.charmIds.length === 0) {
      this.charms = [];
      return;
    }
    const want = clampCharmCount(this.charmCount);
    while (this.charms.length > want) this.charms.pop();
    for (let i = this.charms.length; i < want; i++) {
      const p = charmPlacement(i, want);
      this.charms.push({
        charmId: this.charmIds[i % this.charmIds.length],
        angle: p.angle,
        radiusFrac: p.radiusFrac,
        phase: Math.random() * Math.PI * 2,
        sizeFrac: 0.085 + Math.random() * 0.055, // tight range: some a little smaller, some a little larger
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
        orbitSpeed: 0.05 + Math.random() * 0.07, // slow: a full circuit takes ~1.5 minutes
        orbitAngle: 0,
        // Half clockwise, half counter-clockwise, each in a tight speed band
        // like the sizes — gentle and soothing, never a whirl.
        spin: (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.3),
        spinAngle: Math.random() * Math.PI * 2, // start at a different angle, not all upright
      });
    }
    // A changed pick re-deals the types round-robin without moving anyone.
    this.charms.forEach((c, i) => (c.charmId = this.charmIds[i % this.charmIds.length]));
  }

  /** The more charms, the smaller each one is drawn. */
  protected charmDensity(): number {
    return Math.max(0.6, Math.sqrt(24 / Math.max(1, this.charms.length)));
  }

  /** Move one charm on by `dt` seconds and say where it is. */
  protected stepCharm(c: CharmInstance, dt: number, cx: number, cy: number, rx: number, ry: number): { x: number; y: number } {
    // Spring back to the orbit home; ambient() slows the whole drift.
    const k = this.ambient();
    c.vx += (-c.dx * 8 - c.vx * 4) * dt * k;
    c.vy += (-c.dy * 8 - c.vy * 4) * dt * k;
    c.dx += c.vx * dt * k;
    c.dy += c.vy * dt * k;
    // Slow orbit and own-axis spin, each charm at its own pace, advanced by
    // dt so a hidden tab never jumps. Off freezes both where they are.
    if (this.charmSpinning) {
      c.orbitAngle += c.orbitSpeed * dt * k;
      c.spinAngle += c.spin * dt * k;
    }
    const home = charmHome(cx, cy, rx, ry, c.angle + c.orbitAngle, c.radiusFrac);
    return { x: home.x + c.dx, y: home.y + c.dy };
  }

  protected charmSprite(id: string): HTMLCanvasElement | null {
    const sprite = this.charmSprites.get(id);
    if (sprite) return sprite;
    const charm = CHARMS.find((c) => c.id === id);
    if (!charm) return null;
    const baked = makeCharmSprite(charm.emoji);
    this.charmSprites.set(id, baked);
    return baked;
  }
  protected strand: Strand | null = null;
  protected scrollX = 0;
  protected scrollY = 0;
  protected crease: { x: number; y: number; born: number } | null = null;
  protected pressedKey = -1;
  protected pressedAt = 0;
  protected keyGrains: number[][] = [];
  protected lastX = 0;
  protected lastY = 0;
  protected glow: HTMLCanvasElement | null = null;
  protected bubbleSprites: HTMLCanvasElement[] | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    // Nothing more here: `resize` and `setScene` are overridden by the looks, whose own fields
    // do not exist yet while this constructor runs. `main.ts` calls both.
  }

  /** Ambient motion slows to a crawl under reduced motion; touch feedback stays full speed. */
  protected ambient(): number {
    return reducedMotion() ? 0.15 : 1;
  }

  resize(): void {
    const cw = this.canvas.clientWidth;
    const ch = this.canvas.clientHeight;
    if (cw <= 0 || ch <= 0) return; // not laid out yet: the next frame will measure again
    this.w = cw;
    this.h = ch;
    this.dpr = fitDpr(this.w, this.h, 2, PIXELS);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.bgDirty = true; // rebuild lazily on the next frame, never per resize event
    this.makeStreaks();
    this.makeBeads();
    this.makeBubbles();
    this.makeFloaters();
    this.makeFibres();
    this.makeKeyGrains();
  }

  setScene(scene: SceneId): void {
    this.scene = scene;
    this.bg = null; // evict the old scene's background; only one lives at a time
    this.bgDirty = true;
    this.ripples = [];
    this.drops = [];
    this.popBursts = [];
    this.grains = [];
    this.dimples = [];
    this.crinkleReset();
    this.pressedKey = -1;
    this.scrollX = 0;
    this.scrollY = 0;
    this.slimeBubbles = [];
    this.strand = null;
    this.makeBubbles();
    this.makeFloaters();
    this.makeFibres();
    this.rewrap();
  }

  /** Wrap the slime fresh: every bow and shell patch back on. The Done button calls this. */
  rewrap(): void {
    const make = (n: number): WrapPatch[] =>
      Array.from({ length: n }, () => ({
        gone: false,
        progress: 0,
        seed: Math.random() * 10,
        dots: Array.from({ length: 3 }, () => ({ ang: Math.random() * Math.PI * 2, rad: 0.35 + Math.random() * 0.5 })),
      }));
    this.bowPatches = make(BOW_PATCH_COUNT);
    this.shellPatches = make(SHELL_PATCH_COUNT);
    this.shards = [];
    this.ribbonFlutter = 0;
    this.slimeAction = 'none';
    this.slimeStep = DEFAULT_SLIME_STEP; // a fresh wrap starts on pink again
    this.rebuildCharms(); // a fresh wrap re-seeds the charms too, under the new bow
  }

  /**
   * Take every layer off at once, straight to free slime. Returns false when
   * the slime was already free, so the caller can stay silent. The Unwrap all
   * button calls this.
   */
  unwrapAll(): boolean {
    if (this.bowPatches.every((p) => p.gone) && this.shellPatches.every((p) => p.gone)) return false;
    for (const p of this.bowPatches) p.gone = true;
    for (const p of this.shellPatches) p.gone = true;
    const { cx, cy } = this.blob();
    this.spawnShards(cx, cy, 'fabric', 4);
    this.spawnShards(cx, cy, 'shell', 6);
    this.ribbonFlutter = performance.now();
    this.slimeAction = 'none';
    return true;
  }

  /** Where the slime sits. A look that moves its slime overrides this, so touches follow it. */
  protected blob(): { cx: number; cy: number; r: number } {
    return slimeBlobGeometry(this.w, this.h);
  }

  protected bowRemaining(): number {
    return this.bowPatches.filter((p) => !p.gone).length;
  }

  /**
   * Which layer is under a point, topmost first. The specific bow/shell patch
   * under the finger decides — not whether any patch remains — so a tap on a
   * peeled wedge reaches the shell or slime beneath instead of rustling fabric
   * that is no longer there. The ribbon itself still counts as bow while any
   * fabric remains.
   */
  protected zoneAt(x: number, y: number): 'bow' | 'shell' | 'slime' | 'none' {
    const { cx, cy, r } = this.blob();
    const inBlob = Math.hypot((x - cx) / (r * 1.05), (y - cy) / (r * 0.92)) < 1.15;
    const inRibbon = Math.abs(x - cx) < r * 0.85 && y > cy - r * 1.3 && y < cy - r * 0.4;
    if (!inBlob && !inRibbon) return 'none';
    if (inBlob) {
      const bow = this.bowPatches[patchIndexAt(x, y, cx, cy, BOW_PATCH_COUNT)];
      if (bow && !bow.gone) return 'bow';
      if (inRibbon && this.bowRemaining() > 0) return 'bow';
      const shell = this.shellPatches[patchIndexAt(x, y, cx, cy, SHELL_PATCH_COUNT)];
      if (shell && !shell.gone) return 'shell';
      return 'slime';
    }
    return this.bowRemaining() > 0 ? 'bow' : 'none';
  }

  protected spawnShards(x: number, y: number, kind: 'fabric' | 'shell', count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 50 + Math.random() * 130;
      this.shards.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 70,
        a: Math.random() * Math.PI,
        va: (Math.random() - 0.5) * 10,
        born: performance.now(),
        life: 550 + Math.random() * 250,
        kind,
      });
    }
    if (this.shards.length > 80) this.shards.splice(0, this.shards.length - 80);
  }

  protected stepShards(now: number, dt: number): void {
    this.shards = this.shards.filter((s) => now - s.born < s.life);
    for (const s of this.shards) {
      s.vy += 700 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.a += s.va * dt;
    }
  }

  protected crinkleReset(): void {
    this.crease = null;
  }

  /** Whether a finger is on the surface now. */
  protected held = false;
  /** Keys that sound when a finger slides onto them, like harp strings. Off: only a tap plays. */
  readonly strums: boolean = false;

  /** The finger lifted, or was taken away. */
  release(): void {
    this.held = false;
  }

  /** What a look adds to a touch of its own; called after the shared rules have run. */
  protected touched(_x: number, _y: number, _dx: number, _dy: number, _poke: boolean): void {}

  /** The wrap and colour as they stand, so changing the look does not wrap the slime up again. */
  wrapState(): { bow: number[]; shell: boolean[]; step: number } {
    return { bow: this.bowPatches.map((p) => (p.gone ? 2 : p.progress)), shell: this.shellPatches.map((p) => p.gone), step: this.slimeStep };
  }

  restoreWrap(s: { bow: number[]; shell: boolean[]; step: number }): void {
    s.bow.forEach((v, i) => {
      const p = this.bowPatches[i];
      if (p) {
        p.gone = v >= 2;
        p.progress = Math.min(1, v);
      }
    });
    s.shell.forEach((gone, i) => {
      const p = this.shellPatches[i];
      if (p) p.gone = gone;
    });
    this.slimeStep = s.step;
  }

  /** Let go of anything the browser will not collect by itself. */
  dispose(): void {}

  /** A finger landed or moved to (x, y) in canvas-local CSS pixels. Returns true when a bubble popped. */
  touch(x: number, y: number, poke = false): boolean {
    // A finger that lands comes from nowhere: a drag measured from the last lift would fling things.
    const dx = poke ? 0 : x - this.lastX;
    const dy = poke ? 0 : y - this.lastY;
    this.held = true;
    const popped = this.touchRules(x, y, poke);
    this.touched(x, y, dx, dy, poke);
    return popped;
  }

  /** The rules every look shares: what a touch peels, breaks, pops and throws up. */
  protected touchRules(x: number, y: number, poke = false): boolean {
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.lastX = x;
    this.lastY = y;
    this.lastTouchAt = performance.now();
    switch (this.scene) {
      case 'rain': {
        this.ripples.push({ x, y, born: performance.now(), level: poke ? 0.8 : 0.5 });
        if (this.ripples.length > 60) this.ripples.shift();
        for (let i = 0; i < splashCount(poke ? 0.8 : 0.4); i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 40 + Math.random() * 130;
          this.drops.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 60,
            born: performance.now(),
            life: 420 + Math.random() * 160,
          });
        }
        if (this.drops.length > 140) this.drops.splice(0, this.drops.length - 140);
        break;
      }
      case 'bubbles': {
        const b = this.bubbles.find((b) => b.poppedAt === 0 && Math.hypot(b.x - x, b.y - y) < b.r + 6);
        if (b) {
          b.poppedAt = performance.now();
          this.popBursts.push({ x: b.x, y: b.y, born: performance.now(), r: b.r, seed: Math.random() * 10 });
          if (this.popBursts.length > 24) this.popBursts.shift();
          return true;
        }
        break;
      }
      case 'paper':
        this.scrollX = Math.max(-40, Math.min(40, this.scrollX + dx * 0.3));
        this.scrollY = Math.max(-40, Math.min(40, this.scrollY + dy * 0.3));
        this.crease = { x, y, born: performance.now() };
        break;
      case 'slime': {
        const zone = this.zoneAt(x, y);
        this.slimeAction = zone;
        if (zone === 'bow') {
          // Dragging peels a fabric patch; a poke is only a tug.
          if (!poke && Math.hypot(dx, dy) > 0) {
            const { cx, cy } = this.blob();
            const patch = this.bowPatches[patchIndexAt(x, y, cx, cy, BOW_PATCH_COUNT)];
            if (patch && !patch.gone) {
              patch.progress = bowPeelProgress(patch.progress, Math.hypot(dx, dy));
              if (patch.progress >= 1) {
                patch.gone = true;
                this.spawnShards(x, y, 'fabric', 3);
                if (this.bowRemaining() === 0) this.ribbonFlutter = performance.now();
              }
            }
          }
        } else if (zone === 'shell' && poke) {
          // One poke breaks a shell patch away outright.
          const { cx, cy } = this.blob();
          const patch = this.shellPatches[patchIndexAt(x, y, cx, cy, SHELL_PATCH_COUNT)];
          if (patch && !patch.gone) {
            patch.gone = true;
            this.spawnShards(x, y, 'shell', 6);
          }
        } else if (zone === 'slime') {
          // Poke: next rainbow colour; drag: flow onward. Locked: the hue stays put.
          this.slimeStep = advanceSlimeStep(this.slimeStep, poke ? 1 : 0.06, this.slimeLocked);
          if (poke && this.charms.length > 0) {
            // A poke swirls nearby charms away from the finger; the spring settles them back.
            const { cx, cy, r } = this.blob();
            for (const c of this.charms) {
              const home = charmHome(cx, cy, r * 1.05, r * 0.92, c.angle + c.orbitAngle, c.radiusFrac);
              const px = home.x + c.dx;
              const py = home.y + c.dy;
              const d = Math.hypot(px - x, py - y);
              if (d < 90 && d > 0.01) {
                const push = 160 * (1 - d / 90);
                c.vx += ((px - x) / d) * push;
                c.vy += ((py - y) / d) * push;
              }
            }
          }
          if (Math.hypot(dx, dy) > 4) {
            this.strand = { x1: x - dx, y1: y - dy, x2: x, y2: y, born: performance.now() };
          }
          if (this.slimeBubbles.length < 60) {
            for (let i = 0; i < 2; i++) {
              this.slimeBubbles.push({
                x: x + (Math.random() - 0.5) * 40,
                y: y + (Math.random() - 0.5) * 20,
                r: 3 + Math.random() * 7,
                born: performance.now(),
                seed: Math.random() * 10,
              });
            }
          }
        }
        break;
      }
      case 'sand':
        this.dimples.push({ x, y, born: performance.now() });
        if (this.dimples.length > 12) this.dimples.shift();
        for (let i = 0; i < 6; i++) {
          this.grains.push({
            x: x + (Math.random() - 0.5) * 14,
            y: y + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 90,
            vy: (Math.random() - 0.5) * 90,
            born: performance.now(),
            life: 1400 + Math.random() * 1200,
            shade: Math.random(),
          });
        }
        if (this.grains.length > 500) this.grains.splice(0, this.grains.length - 500);
        break;
      case 'keys':
        break; // keys are handled by pressKey, so a drag does not re-strike them
    }
    return false;
  }

  /** A key was struck. */
  pressKey(index: number): void {
    this.pressedKey = index;
    this.pressedAt = performance.now();
  }

  // ---- generated scenery -------------------------------------------------------

  protected makeStreaks(): void {
    this.streaks = Array.from({ length: 44 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      v: 180 + Math.random() * 260,
      seed: Math.random(),
    }));
  }

  protected makeBeads(): void {
    this.beads = Array.from({ length: 26 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      r: 2 + Math.random() * 4.5,
      seed: Math.random(),
    }));
  }

  protected makeBubbles(): void {
    const cols = Math.min(14, Math.max(4, Math.floor(this.w / 92)));
    const rows = Math.min(10, Math.max(4, Math.floor(this.h / 110)));
    this.bubbles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.bubbles.push({
          x: ((c + 0.5) * this.w) / cols + (Math.random() - 0.5) * 14,
          y: ((r + 0.5) * this.h) / rows + (Math.random() - 0.5) * 14,
          r: 26 + Math.random() * 10,
          phase: Math.random() * Math.PI * 2,
          poppedAt: 0,
        });
      }
    }
  }

  protected makeFloaters(): void {
    this.floaters = Array.from({ length: 10 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      r: 5 + Math.random() * 9,
      phase: Math.random() * Math.PI * 2,
      seed: Math.random(),
    }));
  }

  protected makeFibres(): void {
    this.fibres = Array.from({ length: 170 }, () => ({
      x: Math.random() * Math.max(1, this.w),
      y: Math.random() * Math.max(1, this.h),
      a: Math.random() * Math.PI,
      len: 8 + Math.random() * 24,
      shade: Math.random(),
    }));
  }

  protected makeKeyGrains(): void {
    this.keyGrains = Array.from({ length: 12 }, () =>
      Array.from({ length: 4 }, () => 0.15 + Math.random() * 0.7),
    );
  }

  // ---- cached background -------------------------------------------------------

  protected ensureBackground(): void {
    if (!this.bgDirty && this.bg && this.bg.width === this.canvas.width && this.bg.height === this.canvas.height) return;
    const bg = makeCanvas(this.canvas.width, this.canvas.height);
    const g = bg.getContext('2d')!;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.paintBackground(g);
    this.bg = bg;
    this.bgDirty = false;
  }

  /** The still picture behind the scene, painted once per size. */
  protected paintBackground(g: CanvasRenderingContext2D): void {
    const { w, h } = this;
    switch (this.scene) {
      case 'rain': {
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#0a1830');
        sky.addColorStop(0.55, '#22395c');
        sky.addColorStop(0.78, '#3d5a84');
        sky.addColorStop(1, '#2a425f');
        g.fillStyle = sky;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
          g.globalAlpha = 0.15 + Math.random() * 0.4;
          g.fillStyle = '#dfeaff';
          g.fillRect(Math.random() * w, Math.random() * h * 0.4, 1.4, 1.4);
        }
        g.globalAlpha = 1;
        // Moon and its halo, top right.
        const halo = g.createRadialGradient(w * 0.78, h * 0.17, 8, w * 0.78, h * 0.17, 130);
        halo.addColorStop(0, 'rgba(230, 238, 255, 0.5)');
        halo.addColorStop(1, 'rgba(230, 238, 255, 0)');
        g.fillStyle = halo;
        g.fillRect(w * 0.78 - 130, h * 0.17 - 130, 260, 260);
        g.beginPath();
        g.arc(w * 0.78, h * 0.17, 30, 0, Math.PI * 2);
        g.fillStyle = '#eef2ff';
        g.fill();
        g.beginPath();
        g.arc(w * 0.78 + 10, h * 0.17 - 8, 27, 0, Math.PI * 2);
        g.fillStyle = 'rgba(34, 57, 92, 0.85)';
        g.fill();
        // Distant hills, two sine layers.
        for (const [baseY, amp, col] of [
          [h * 0.68, 22, '#1b2f4e'],
          [h * 0.76, 16, '#14263f'],
        ] as const) {
          g.beginPath();
          g.moveTo(0, h);
          for (let x = 0; x <= w; x += 24) {
            g.lineTo(x, baseY + Math.sin(x * 0.008 + amp) * amp * 0.6 + Math.sin(x * 0.02) * 6);
          }
          g.lineTo(w, h);
          g.closePath();
          g.fillStyle = col;
          g.fill();
        }
        const mist = g.createLinearGradient(0, h * 0.7, 0, h);
        mist.addColorStop(0, 'rgba(190, 220, 255, 0)');
        mist.addColorStop(1, 'rgba(190, 220, 255, 0.22)');
        g.fillStyle = mist;
        g.fillRect(0, h * 0.7, w, h * 0.3);
        break;
      }
      case 'bubbles': {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#1e1636');
        grad.addColorStop(0.55, '#342554');
        grad.addColorStop(1, '#221a40');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        // Bokeh behind the bubbles.
        for (let i = 0; i < 26; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const r = 18 + Math.random() * 44;
          const bg2 = g.createRadialGradient(x, y, 0, x, y, r);
          bg2.addColorStop(0, `hsla(${Math.random() * 360}, 70%, 70%, 0.10)`);
          bg2.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = bg2;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        break;
      }
      case 'paper': {
        const grad = g.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#f6eedd');
        grad.addColorStop(0.5, '#f1e5cd');
        grad.addColorStop(1, '#e9dcc0');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        // Fibre texture, baked once — this is also the dithering.
        for (const f of this.fibres) {
          g.strokeStyle = f.shade > 0.5 ? 'rgba(170, 145, 105, 0.28)' : 'rgba(120, 98, 66, 0.22)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(f.x, f.y);
          g.lineTo(f.x + Math.cos(f.a) * f.len, f.y + Math.sin(f.a) * f.len);
          g.stroke();
        }
        for (let i = 0; i < 5; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const r = 40 + Math.random() * 70;
          const stain = g.createRadialGradient(x, y, 0, x, y, r);
          stain.addColorStop(0, 'rgba(190, 165, 120, 0.07)');
          stain.addColorStop(1, 'rgba(190, 165, 120, 0)');
          g.fillStyle = stain;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        g.strokeStyle = 'rgba(160, 135, 95, 0.35)';
        g.lineWidth = 2;
        g.strokeRect(1, 1, w - 2, h - 2);
        break;
      }
      case 'keys': {
        const felt = g.createLinearGradient(0, 0, 0, h);
        felt.addColorStop(0, '#191430');
        felt.addColorStop(1, '#100c22');
        g.fillStyle = felt;
        g.fillRect(0, 0, w, h);
        const top = h * 0.34;
        const rail = g.createLinearGradient(0, 0, 0, top);
        rail.addColorStop(0, '#7a552f');
        rail.addColorStop(0.6, '#5d3f22');
        rail.addColorStop(1, '#3e2a15');
        g.fillStyle = rail;
        g.fillRect(0, 0, w, top);
        g.strokeStyle = 'rgba(30, 18, 8, 0.5)';
        for (let y = 8; y < top; y += 14) {
          g.beginPath();
          g.moveTo(0, y + Math.sin(y * 0.3) * 2);
          g.lineTo(w, y);
          g.stroke();
        }
        const spot = g.createRadialGradient(w / 2, top + 20, 10, w / 2, top + 20, w * 0.65);
        spot.addColorStop(0, 'rgba(255, 225, 160, 0.22)');
        spot.addColorStop(1, 'rgba(255, 225, 160, 0)');
        g.fillStyle = spot;
        g.fillRect(0, 0, w, h);
        break;
      }
      case 'sand': {
        const layers: [number, string][] = [
          [h * 0.42, '#8a6b4a'],
          [h * 0.58, '#a9825c'],
          [h * 0.74, '#c9a06e'],
        ];
        for (const [baseY, col] of layers) {
          g.beginPath();
          g.moveTo(0, h);
          for (let x = 0; x <= w; x += 20) {
            g.lineTo(x, baseY + Math.sin(x * 0.006 + baseY) * 22 + Math.sin(x * 0.017 + 2) * 8);
          }
          g.lineTo(w, h);
          g.closePath();
          const grad = g.createLinearGradient(0, baseY - 30, 0, h);
          grad.addColorStop(0, col);
          grad.addColorStop(1, '#6e5236');
          g.fillStyle = grad;
          g.fill();
          g.strokeStyle = 'rgba(255, 230, 190, 0.35)';
          g.lineWidth = 1.5;
          g.stroke();
        }
        for (let i = 0; i < 1400; i++) {
          g.fillStyle = Math.random() > 0.5 ? 'rgba(255, 235, 200, 0.35)' : 'rgba(90, 64, 38, 0.3)';
          g.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
        }
        break;
      }
      case 'slime': {
        // Warm chocolate brown, so the pink bow and rainbow slime read against it.
        const grad = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.7);
        grad.addColorStop(0, '#5a3418');
        grad.addColorStop(0.55, '#3d2210');
        grad.addColorStop(1, '#221006');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        // Pink polka dots in staggered rows. Index-hashed jitter, not Math.random(),
        // so a re-bake on resize keeps the same pattern instead of reshuffling it.
        const hash = (n: number): number => {
          const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
          return s - Math.floor(s);
        };
        const spacing = Math.max(48, Math.min(w, h) * 0.12);
        const pinks = ['#f48fb1', '#f8a5c2', '#ffc2d4'];
        let row = 0;
        for (let y = spacing / 2; y <= h + spacing / 2; y += spacing, row++) {
          const offset = row % 2 === 0 ? 0 : spacing / 2;
          let col = 0;
          for (let x = offset - spacing / 2; x <= w + spacing / 2; x += spacing, col++) {
            const r = spacing * (0.16 + hash(row * 31 + col) * 0.07);
            const cx = x + (hash(row * 17 + col * 3) - 0.5) * spacing * 0.12;
            const cy = y + (hash(row * 23 + col * 5) - 0.5) * spacing * 0.12;
            g.beginPath();
            g.arc(cx, cy, r, 0, Math.PI * 2);
            g.fillStyle = pinks[(row + col) % pinks.length];
            g.fill();
            g.strokeStyle = 'rgba(120, 40, 70, 0.25)';
            g.lineWidth = 1;
            g.stroke();
            // A small catch-light, so the dots look printed on cloth, not flat.
            g.beginPath();
            g.ellipse(cx - r * 0.3, cy - r * 0.35, r * 0.32, r * 0.2, -0.6, 0, Math.PI * 2);
            g.fillStyle = 'rgba(255, 255, 255, 0.35)';
            g.fill();
          }
        }
        break;
      }
    }
    // Vignette, baked into the cache: corners only, zero per-frame cost.
    const vig = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.38)');
    g.fillStyle = vig;
    g.fillRect(0, 0, w, h);
  }

  protected glowSprite(): HTMLCanvasElement {
    return (this.glow ??= makeGlowSprite());
  }

  protected bubbleSpriteSet(): HTMLCanvasElement[] {
    return (this.bubbleSprites ??= [0, 110, 200, 300].map((hue) => makeBubbleSprite(hue)));
  }

  // ---- frame -------------------------------------------------------------------

  /**
   * The stage is `flex: 1`, so its size changes whenever the hint wraps, the chips
   * appear, or the Done button shows — none of which fires a `resize` event. Re-measure
   * every frame and resize if it moved; otherwise drawing uses a stale height and
   * every touch effect lands above the finger.
   */
  protected syncSize(): void {
    const cw = this.canvas.clientWidth;
    const ch = this.canvas.clientHeight;
    if (cw > 0 && ch > 0 && (Math.abs(cw - this.w) > 1 || Math.abs(ch - this.h) > 1)) {
      this.resize();
    }
  }

  frame(now: number): void {
    this.syncSize();
    this.ensureBackground();
    const dtMs = this.lastNow ? Math.min(50, Math.max(0, now - this.lastNow)) : 0;
    this.lastNow = now;
    const dt = (this.dt = dtMs / 1000);
    switch (this.scene) {
      case 'rain':
        this.drawRain(now, dt);
        break;
      case 'bubbles':
        this.drawBubbles(now, dt);
        break;
      case 'paper':
        this.drawPaper(now);
        break;
      case 'keys':
        this.drawKeys(now);
        break;
      case 'sand':
        this.drawSand(now, dt);
        break;
      case 'slime':
        this.drawSlime(now, dt);
        break;
    }
  }

  protected drawBackground(): void {
    if (this.bg) this.ctx.drawImage(this.bg, 0, 0, this.w, this.h);
  }

  protected drawRain(now: number, dt: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    const amb = this.ambient();
    // Glass beads creep down the pane, very slowly.
    for (const b of this.beads) {
      b.y += dt * amb * (3 + b.seed * 7);
      if (b.y > h + 8) {
        b.y = -8;
        b.x = Math.random() * w;
      }
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(180, 215, 255, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(210, 235, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fill();
    }
    // Falling rain, time-based so a 120 Hz screen does not fall twice as fast.
    for (const s of this.streaks) {
      s.y += s.v * dt * amb;
      if (s.y > h + 20) {
        s.y = -16;
        s.x = Math.random() * w;
      }
      const len = 13 + s.v * 0.05;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - 2, s.y + len);
      ctx.strokeStyle = `rgba(180, 215, 255, ${0.18 + s.seed * 0.25})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    // Splash droplets thrown up by the finger.
    this.drops = this.drops.filter((d) => now - d.born < d.life);
    for (const d of this.drops) {
      d.vy += 900 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220, 240, 255, 0.8)';
      ctx.fill();
    }
    // Double-ring ripples from the finger.
    this.ripples = this.ripples.filter((r) => now - r.born < 900);
    for (const r of this.ripples) {
      const age = (now - r.born) / 900;
      const e = easeOutCubic(age);
      const rad = 8 + e * 52 * (0.7 + r.level * 0.5);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, rad * 0.42, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 228, 255, ${0.65 * (1 - age)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad * 0.6, rad * 0.6 * 0.42, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 228, 255, ${0.35 * (1 - age)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  protected drawBubbles(now: number, dt: number): void {
    const { ctx } = this;
    this.drawBackground();
    const amb = this.ambient();
    const sprites = this.bubbleSpriteSet();
    // Ambient bubbles drifting up behind the sheet.
    for (const f of this.floaters) {
      f.y -= dt * amb * (6 + f.seed * 8);
      if (f.y < -14) {
        f.y = this.h + 14;
        f.x = Math.random() * this.w;
      }
      ctx.globalAlpha = 0.55;
      ctx.drawImage(sprites[Math.floor(f.phase) % sprites.length], f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    ctx.globalAlpha = 1;
    for (const b of this.bubbles) {
      if (b.poppedAt && now - b.poppedAt < POP_LIFETIME) {
        const age = (now - b.poppedAt) / POP_LIFETIME;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (1 - age * 0.5), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(230, 215, 255, ${0.55 * (1 - age)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (age > 0.7) b.poppedAt = 0; // drift back in
        continue;
      }
      if (b.poppedAt) b.poppedAt = 0;
      const breathe = 1 + 0.02 * Math.sin((now / 1000) * amb * 1.1 + b.phase);
      const r = b.r * breathe;
      ctx.drawImage(sprites[Math.floor(b.phase * 3) % sprites.length], b.x - r, b.y - r, r * 2, r * 2);
    }
    // Pop bursts: a ring and a few shards, gone in half a second.
    this.popBursts = this.popBursts.filter((p) => now - p.born < 500);
    for (const p of this.popBursts) {
      const age = (now - p.born) / 500;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 + easeOutCubic(age) * 0.5), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.7 * (1 - age)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const a = p.seed + (i * Math.PI * 2) / 5;
        const len = p.r * (0.8 + easeOutCubic(age) * 0.9);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(a) * len, p.y + Math.sin(a) * len);
        ctx.strokeStyle = `rgba(230, 215, 255, ${0.5 * (1 - age)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  protected drawPaper(now: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    // A soft sheen that follows the drag, so the page feels like paper, not a picture.
    const sheen = ctx.createLinearGradient(this.scrollX * 4 - 120, 0, this.scrollX * 4 + 120, h);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
    if (this.crease && now - this.crease.born < 600) {
      const age = (now - this.crease.born) / 600;
      const e = easeOutCubic(age);
      const { x, y } = this.crease;
      ctx.beginPath();
      ctx.ellipse(x, y, 18 + e * 38, 12 + e * 24, 0.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(150, 120, 80, ${0.22 * (1 - age)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 20 + e * 44, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(160, 135, 95, ${0.55 * (1 - age)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Crease lines radiating from the touch.
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.4;
        const len = (26 + e * 30) * (0.7 + 0.3 * ((i * 37) % 10) / 10);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.strokeStyle = `rgba(150, 120, 80, ${0.4 * (1 - age)})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.globalAlpha = 0.35 * (1 - age);
      ctx.drawImage(this.glowSprite(), x - 26, y - 26, 52, 52);
      ctx.globalAlpha = 1;
    }
  }

  protected drawKeys(now: number): void {
    const { ctx, w, h } = this;
    this.drawBackground();
    const top = h * 0.34;
    const kw = w / 12;
    // Hint pill above the keys.
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const hint = 'tap a key — numbers 1–9, 0, -, = for the rest';
    const hintW = Math.min(w - 32, ctx.measureText(hint).width + 28);
    ctx.beginPath();
    roundRectPath(ctx, w / 2 - hintW / 2, top - 42, hintW, 26, 13);
    ctx.fillStyle = 'rgba(10, 8, 24, 0.45)';
    ctx.fill();
    ctx.fillStyle = 'rgba(235, 228, 255, 0.85)';
    ctx.fillText(hint, w / 2, top - 24);
    for (let i = 0; i < 12; i++) {
      const age = i === this.pressedKey ? now - this.pressedAt : 9999;
      const press = age < 320 ? Math.sin((age / 320) * Math.PI) : 0;
      const depth = 4 * press;
      const x = i * kw + 3;
      const yTop = top + depth;
      const kh = h - top - 24 - depth;
      // Glow first, so the key itself sits on top of it.
      if (press > 0) {
        ctx.globalAlpha = 0.5 * press;
        ctx.drawImage(this.glowSprite(), x + kw / 2 - kw * 0.7, yTop + kh / 2 - kw * 0.7, kw * 1.4, kw * 1.4);
        ctx.globalAlpha = 1;
      }
      const grad = ctx.createLinearGradient(0, yTop, 0, yTop + kh);
      const base = i % 2 === 0 ? '#d9b678' : '#c49e58';
      const light = i % 2 === 0 ? '#ecd09a' : '#dcb97c';
      grad.addColorStop(0, light);
      grad.addColorStop(0.55, base);
      grad.addColorStop(1, '#9c7738');
      ctx.beginPath();
      roundRectPath(ctx, x, yTop, kw - 6, kh, 10);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 22, 12, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Wood grain, clipped to the key.
      ctx.save();
      ctx.beginPath();
      roundRectPath(ctx, x, yTop, kw - 6, kh, 10);
      ctx.clip();
      ctx.strokeStyle = 'rgba(90, 60, 25, 0.35)';
      ctx.lineWidth = 1;
      for (const frac of this.keyGrains[i] ?? []) {
        const gy = yTop + kh * frac;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(x + kw * 0.3, gy + 3, x + kw * 0.6, gy - 3, x + kw, gy + 1);
        ctx.stroke();
      }
      // Top highlight and a brass inlay line.
      ctx.fillStyle = `rgba(255, 240, 200, ${0.35 + 0.3 * press})`;
      ctx.fillRect(x + 2, yTop + 2, kw - 10, 3);
      ctx.strokeStyle = 'rgba(240, 200, 120, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 6, yTop + 14);
      ctx.lineTo(x + kw - 12, yTop + 14);
      ctx.stroke();
      ctx.restore();
      if (press > 0) {
        ctx.fillStyle = `rgba(255, 245, 210, ${0.14 * press})`;
        ctx.beginPath();
        roundRectPath(ctx, x, yTop, kw - 6, kh, 10);
        ctx.fill();
      }
      // Engraved number: dark mark, light offset below it.
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 240, 200, 0.55)';
      ctx.fillText(String(i + 1), x + kw / 2 - 3, yTop + 32);
      ctx.fillStyle = 'rgba(60, 44, 20, 0.75)';
      ctx.fillText(String(i + 1), x + kw / 2 - 3, yTop + 31);
    }
  }

  protected drawSand(now: number, dt: number): void {
    const { ctx } = this;
    this.drawBackground();
    const shades = ['#e8cfa0', '#dcbf8e', '#f2ddb4', '#cfae7c'];
    this.grains = this.grains.filter((g) => now - g.born < g.life);
    for (const g of this.grains) {
      const age = (now - g.born) / g.life;
      g.x += g.vx * dt;
      g.y += g.vy * dt + 20 * dt;
      ctx.beginPath();
      ctx.arc(g.x, g.y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = shades[Math.floor(g.shade * shades.length) % shades.length];
      ctx.globalAlpha = 0.9 * (1 - age);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.dimples = this.dimples.filter((d) => now - d.born < 1600);
    for (const d of this.dimples) {
      const age = (now - d.born) / 1600;
      const r = 10 + easeOutCubic(age) * 18;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, r, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(70, 48, 26, ${0.28 * (1 - age)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(d.x, d.y - r * 0.12, r * 0.95, r * 0.45, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.strokeStyle = `rgba(255, 235, 200, ${0.5 * (1 - age)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  /** A wedge of the blob between two angles, wobbling with time and lifted outward by `lift`. */
  protected wedgePath(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, t: number, lift: number): void {
    const { ctx } = this;
    const mid = (a0 + a1) / 2;
    const ox = Math.cos(mid) * lift;
    const oy = Math.sin(mid) * lift;
    ctx.beginPath();
    ctx.moveTo(cx + ox, cy + oy);
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const wob = wobbleRadius(1, a, t, 0.045);
      ctx.lineTo(cx + ox + Math.cos(a) * rx * wob, cy + oy + Math.sin(a) * ry * wob);
    }
    ctx.closePath();
  }

  protected drawSlime(now: number, dt: number): void {
    const { ctx } = this;
    this.drawBackground();
    const hue = continuousHue(this.slimeStep);
    const t = (now / 1000) * this.ambient();
    const { cx, cy, r } = this.blob();
    const rx = r * 1.05;
    const ry = r * 0.92;
    // Soft shadow under the blob.
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.92, rx * 0.85, ry * 0.18, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
    // The slime itself: one glossy blob, pastel rainbow through the hue — every
    // stop stays light (68–88%), so pink is a pastel pink and the others match.
    const body = ctx.createRadialGradient(cx - rx * 0.35, cy - ry * 0.4, 6, cx, cy, Math.max(rx, ry));
    body.addColorStop(0, `hsla(${hue}, 72%, 88%, 0.98)`);
    body.addColorStop(0.4, `hsla(${hue}, 65%, 78%, 0.96)`);
    body.addColorStop(1, `hsla(${hue}, 58%, 68%, 0.98)`);
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const wob = wobbleRadius(1, a, t, 0.045);
      const px = cx + Math.cos(a) * rx * wob;
      const py = cy + Math.sin(a) * ry * wob;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue}, 70%, 84%, 0.6)`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Charms inside the goo, clipped to the wobbling blob and under the patches
    // that follow, so a wrapped slime hides them and peeling reveals them.
    if (this.charms.length > 0) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const wob = wobbleRadius(1, a, t, 0.045);
        const px = cx + Math.cos(a) * rx * wob;
        const py = cy + Math.sin(a) * ry * wob;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.clip();
      const density = this.charmDensity();
      for (const c of this.charms) {
        const at = this.stepCharm(c, dt, cx, cy, rx, ry);
        const sprite = this.charmSprite(c.charmId);
        if (!sprite) continue;
        const size = rx * c.sizeFrac * 2 * density;
        ctx.save();
        ctx.translate(at.x, at.y);
        ctx.rotate(c.spinAngle);
        ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.38, cy - ry * 0.42, rx * 0.22, ry * 0.13, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
    // The crunchy shell: golden wedges over the slime, broken by pokes.
    this.shellPatches.forEach((patch, i) => {
      if (patch.gone) return;
      const a0 = -Math.PI + (i / SHELL_PATCH_COUNT) * Math.PI * 2;
      const a1 = -Math.PI + ((i + 1) / SHELL_PATCH_COUNT) * Math.PI * 2;
      this.wedgePath(cx, cy, rx * 0.99, ry * 0.99, a0, a1, t, 0);
      ctx.fillStyle = i % 2 === 0 ? '#d99a4e' : '#c9863f';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 66, 22, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      for (const d of patch.dots) {
        ctx.beginPath();
        ctx.arc(cx + Math.cos(d.ang) * rx * d.rad, cy + Math.sin(d.ang) * ry * d.rad, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(120, 72, 24, 0.6)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, rx * 0.96, a0 + 0.08, a1 - 0.08);
      ctx.strokeStyle = 'rgba(255, 226, 170, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
    // The fabric bow: pink wedges, lifting as a drag peels them.
    this.bowPatches.forEach((patch, i) => {
      if (patch.gone) return;
      const a0 = -Math.PI + (i / BOW_PATCH_COUNT) * Math.PI * 2;
      const a1 = -Math.PI + ((i + 1) / BOW_PATCH_COUNT) * Math.PI * 2;
      this.wedgePath(cx, cy, rx * 1.0, ry * 1.0, a0, a1, t, patch.progress * 12);
      ctx.fillStyle = i % 2 === 0 ? '#e8a7c3' : '#dd93b2';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 70, 105, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // A fold line and a hem stitch, so it reads as cloth, not paint.
      const mid = (a0 + a1) / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(mid) * rx * 0.2, cy + Math.sin(mid) * ry * 0.2);
      ctx.lineTo(cx + Math.cos(mid) * rx * 0.88, cy + Math.sin(mid) * ry * 0.88);
      ctx.strokeStyle = 'rgba(150, 70, 105, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, rx * 0.94, a0 + 0.06, a1 - 0.06);
      ctx.strokeStyle = 'rgba(255, 235, 245, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    });
    // Ribbon cross and bow on top, while any fabric remains.
    if (this.bowRemaining() > 0) {
      const flutter = this.ribbonFlutter ? Math.min(1, (now - this.ribbonFlutter) / 600) : 0;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(214, 130, 168, 0.9)';
      ctx.fillRect(cx - 12, cy - ry, 24, ry * 2);
      ctx.fillRect(cx - rx, cy - 12, rx * 2, 24);
      ctx.restore();
      // Two loops and a knot, fluttering away when the bow is done.
      for (const side of [-1, 1]) {
        const lx = cx + side * rx * 0.52 + (flutter ? side * flutter * 30 : 0);
        const ly = cy - ry * 0.82 - flutter * 14;
        ctx.beginPath();
        ctx.ellipse(lx, ly, rx * 0.42, ry * 0.3, side * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(232, 167, 195, 0.97)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(150, 70, 105, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // Tails hanging from the knot.
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * 10, cy - ry * 0.62);
        ctx.quadraticCurveTo(cx + side * rx * 0.42, cy - ry * 0.1, cx + side * rx * 0.34, cy + ry * 0.45);
        ctx.lineTo(cx + side * rx * 0.52, cy + ry * 0.4);
        ctx.quadraticCurveTo(cx + side * rx * 0.5, cy - ry * 0.1, cx + side * 14, cy - ry * 0.6);
        ctx.closePath();
        ctx.fillStyle = '#d98fb0';
        ctx.fill();
        ctx.strokeStyle = 'rgba(150, 70, 105, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.beginPath();
      roundRectPath(ctx, cx - 16, cy - ry * 0.82 - 14, 32, 28, 8);
      ctx.fillStyle = '#e8a7c3';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 70, 105, 0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Shards from peeled fabric and broken shell.
    this.stepShards(now, dt);
    for (const s of this.shards) {
      const age = (now - s.born) / s.life;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.a);
      ctx.globalAlpha = 1 - age;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, -3);
      ctx.lineTo(6, 3);
      ctx.closePath();
      ctx.fillStyle = s.kind === 'fabric' ? '#e8a7c3' : '#d99a4e';
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Bubbles rise inside the goo and fade.
    this.slimeBubbles = this.slimeBubbles.filter((b) => now - b.born < 1600);
    for (const b of this.slimeBubbles) {
      const age = (now - b.born) / 1600;
      const y = b.y - age * 46;
      ctx.beginPath();
      ctx.arc(b.x, y, b.r * (1 + age * 0.3), 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${hue}, 75%, 84%, ${0.8 * (1 - age)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, y - b.r * 0.3, b.r * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${0.6 * (1 - age)})`;
      ctx.fill();
    }
    // The stretch: a tapered strand from where the finger was to where it is.
    if (this.strand && now - this.strand.born < 450) {
      const s = this.strand;
      const age = (now - s.born) / 450;
      const midX = (s.x1 + s.x2) / 2;
      const midY = (s.y1 + s.y2) / 2 + 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.quadraticCurveTo(midX, midY, s.x2, s.y2);
      ctx.strokeStyle = `hsla(${hue}, 72%, 74%, ${0.55 * (1 - age)})`;
      ctx.lineWidth = 12 * (1 - age) + 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.x1 - 1, s.y1 - 2);
      ctx.quadraticCurveTo(midX, midY - 2, s.x2 - 1, s.y2 - 2);
      ctx.strokeStyle = `hsla(${hue}, 80%, 86%, ${0.7 * (1 - age)})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // A soft glow exactly where the finger is, while it is down.
    if (now - this.lastTouchAt < 150) {
      ctx.globalAlpha = 0.3 * (1 - (now - this.lastTouchAt) / 150);
      ctx.drawImage(this.glowSprite(), this.lastX - 44, this.lastY - 44, 88, 88);
      ctx.globalAlpha = 1;
    }
  }
}

