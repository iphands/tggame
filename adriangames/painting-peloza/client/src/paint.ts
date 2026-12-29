/**
 * One hand plate with layered paint, French tips and specular shine.
 * The approved hand picture stays fixed; every nail has an exact clip path
 * traced from its outline (or the chosen vector shape), so paint reaches the
 * edge at the canvas's full backing resolution with no pale fringe.
 * Paintings remain stroke/stencil lists replayed from scratch on undo or load.
 */
import { downloadBlob } from '@tggame/base/client/download';
import { h } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { PALETTE, STENCILS, type Op, type Pt, type StencilId, type StrokeTool } from '../../shared/src/ops';
import {
  DEFAULT_LENGTH, DEFAULT_SHAPE, nailBounds, nailMatrix,
  type LengthId, type ShapeId,
} from '../../shared/src/nails';
import type { Nail, Plate } from '../../shared/src/surfaces';
import {
  drawFrenchTip, drawNailCover, drawStencilPattern, drawVectorGloss,
  drawVectorNail, nailClipPath,
} from './nailRenderer';
import { sfx } from './audio';
import { loadFrench, loadLength, loadOps, loadShape, saveLength, saveOps, saveShape } from './store';

export interface PaintState {
  tool: StrokeTool | 'stencil';
  colour: string;
  size: number;
  stencil: StencilId;
  /** French tips are one look for all ten nails. */
  french: boolean;
}

export const defaultState = (): PaintState => ({
  tool: 'brush', colour: PALETTE[0], size: 16, stencil: STENCILS[0].id, french: loadFrench(),
});

/** The backing store is twice the plate size: sharp on phones, fixed once, never resized. */
const SCALE = 2;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

export class PlateCanvas {
  readonly el: HTMLElement;
  readonly plate: Plate;
  readonly ops: Op[] = [];
  private readonly redoStack: Op[] = [];
  private readonly state: PaintState;
  private readonly base: HTMLCanvasElement;
  private readonly paint: HTMLCanvasElement;
  private readonly tips: HTMLCanvasElement;
  private readonly gloss: HTMLCanvasElement;
  private readonly bctx: CanvasRenderingContext2D;
  private readonly pctx: CanvasRenderingContext2D;
  private readonly tctx: CanvasRenderingContext2D;
  private readonly gctx: CanvasRenderingContext2D;
  private readonly hitCtx: CanvasRenderingContext2D;
  private readonly originalNailImages = new Map<string, HTMLImageElement>();
  private nailPaths: { nail: Nail; path: Path2D }[] = [];
  private clipPath = new Path2D();
  private plateImage: HTMLImageElement | null = null;
  private cleanPlate: HTMLCanvasElement | null = null;
  private glossImage: HTMLImageElement | null = null;
  private artReady = false;
  private loadToken = 0;
  private shape: ShapeId;
  private length: LengthId;
  private french: boolean;
  private readonly onEdit: () => void;
  private drawing: Op | null = null;
  private pointerId = -1;
  private lastScribble = 0;
  /** Seven discrete zoom levels, from the whole plate (0) to a close-up nail (6). */
  private static readonly ZOOM_STEPS = 7;
  private zoomStep = PlateCanvas.ZOOM_STEPS - 1;
  private focus: Nail | null = null;
  /** Close-up magnification: big enough for painting, small enough to back out a little. */
  private static readonly CLOSE_SCALE = 2.6;
  /** Widest step fills the viewport, cropping a little background rather than leaving margins. */
  private static readonly WHOLE_FILL = 1.25;

  constructor(plate: Plate, state: PaintState, opts: { onEdit: () => void }) {
    this.plate = plate;
    this.state = state;
    this.onEdit = opts.onEdit;
    this.shape = loadShape(plate.id) ?? DEFAULT_SHAPE;
    this.length = loadLength(plate.id) ?? DEFAULT_LENGTH;
    this.french = state.french;
    this.base = document.createElement('canvas');
    this.paint = document.createElement('canvas');
    this.tips = document.createElement('canvas');
    this.gloss = document.createElement('canvas');
    for (const c of [this.base, this.paint, this.tips, this.gloss]) {
      c.width = plate.w * SCALE;
      c.height = plate.h * SCALE;
      c.className = 'paint-layer';
    }
    this.tips.classList.add('overlay');
    this.gloss.classList.add('overlay');
    this.bctx = this.base.getContext('2d')!;
    this.pctx = this.paint.getContext('2d')!;
    this.tctx = this.tips.getContext('2d')!;
    this.gctx = this.gloss.getContext('2d')!;
    for (const ctx of [this.bctx, this.pctx, this.tctx, this.gctx]) {
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    }
    // Identity-transform context for exact hit-testing in plate coordinates.
    this.hitCtx = document.createElement('canvas').getContext('2d')!;
    this.el = h('div', { class: 'paint-stage', style: `aspect-ratio: ${plate.w} / ${plate.h}` },
      this.base, this.paint, this.tips, this.gloss);
    this.paint.addEventListener('pointerdown', this.onDown);
    this.paint.addEventListener('pointermove', this.onMove);
    this.paint.addEventListener('pointerup', this.onUp);
    this.paint.addEventListener('pointercancel', this.onUp);
    this.ops.push(...loadOps(plate.id));
    this.focus = plate.nails.find((n) => n.id === 'middle') ?? plate.nails[0];
    this.loadArt();
    this.replay();
    this.applyZoom();
    // the canvas is mounted right after construction: once a frame has layout, centre properly
    requestAnimationFrame(this.onResize);
    window.addEventListener('resize', this.onResize);
  }

  destroy(): void {
    this.loadToken += 1;
    window.removeEventListener('resize', this.onResize);
  }

  private onResize = (): void => this.applyZoom();

  get zoomStepNow(): number { return this.zoomStep; }
  get canZoomIn(): boolean { return this.zoomStep < PlateCanvas.ZOOM_STEPS - 1; }
  get canZoomOut(): boolean { return this.zoomStep > 0; }
  get currentShape(): ShapeId { return this.shape; }
  get currentLength(): LengthId { return this.length; }
  get canUndo(): boolean { return this.ops.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  private get originalStyle(): boolean {
    return this.shape === DEFAULT_SHAPE && this.length === DEFAULT_LENGTH;
  }

  /** Change shape without replacing the hand picture or discarding the stroke list. */
  setShape(shape: ShapeId): void {
    if (shape === this.shape) return;
    this.shape = shape;
    saveShape(this.plate.id, shape);
    this.renderArt();
    this.onEdit();
  }

  /** Change length while keeping each cuticle anchored and the painting saved. */
  setLength(length: LengthId): void {
    if (length === this.length) return;
    this.length = length;
    saveLength(this.plate.id, length);
    this.renderArt();
    this.onEdit();
  }

  /** Turn the white French tips on or off for this hand without touching the strokes. */
  setFrench(on: boolean): void {
    if (on === this.french) return;
    this.french = on;
    this.renderTips();
  }

  private loadArt(): void {
    const token = ++this.loadToken;
    const nailLoads = this.plate.nails.map((n) =>
      loadImage(this.plate.maskTemplate.replace('{nail}', n.id)));
    Promise.all([
      loadImage(this.plate.image), loadImage(this.plate.cleanImage),
      loadImage(this.plate.glossImage), ...nailLoads,
    ]).then((images) => {
      if (token !== this.loadToken) return;
      this.plateImage = images[0];
      this.glossImage = images[2];
      // The clean plate is shared with the left hand; mirror it once for the right
      // so nail removal and vector art line up with the right-hand plate pixels.
      this.cleanPlate = document.createElement('canvas');
      this.cleanPlate.width = this.plate.w;
      this.cleanPlate.height = this.plate.h;
      const cctx = this.cleanPlate.getContext('2d')!;
      if (this.plate.id === 'nails-right') {
        cctx.translate(this.plate.w, 0);
        cctx.scale(-1, 1);
      }
      cctx.drawImage(images[1], 0, 0, this.plate.w, this.plate.h);
      this.plate.nails.forEach((n, i) => this.originalNailImages.set(n.id, images[i + 3]));
      this.artReady = true;
      this.renderArt();
    }).catch(() => {
      if (token === this.loadToken) toast('The hand picture could not load.');
    });
  }

  /** The right plate mirrors the left, so the shared clean and gloss pictures are mirrored. */
  private drawShared(ctx: CanvasRenderingContext2D, img: HTMLImageElement): void {
    ctx.save();
    if (this.plate.id === 'nails-right') {
      ctx.translate(this.plate.w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, 0, 0, this.plate.w, this.plate.h);
    ctx.restore();
  }

  private clearCanvas(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    ctx.restore();
  }

  /** Build one clip path per nail and their union, in plate coordinates. */
  private rebuildPaths(): void {
    const original = this.originalStyle;
    this.clipPath = new Path2D();
    this.nailPaths = this.plate.nails.map((nail) => {
      const path = nailClipPath(nail, this.shape, this.length, original);
      this.clipPath.addPath(path);
      return { nail, path };
    });
  }

  /** Draw the current style with visible nail, tips, shine and paint clips in exact agreement. */
  private renderArt(): void {
    if (!this.artReady || !this.plateImage || !this.cleanPlate || !this.glossImage) return;
    this.rebuildPaths();

    this.clearCanvas(this.bctx);
    this.bctx.drawImage(this.originalStyle ? this.plateImage : this.cleanPlate,
      0, 0, this.plate.w, this.plate.h);

    if (!this.originalStyle) {
      for (const nail of this.plate.nails) {
        const mask = this.originalNailImages.get(nail.id);
        if (mask) drawNailCover(this.bctx, nail, mask, this.cleanPlate, this.plate.w, this.plate.h);
        drawVectorNail(this.bctx, nail, this.shape, this.length);
      }
    }

    this.renderTips();
    this.renderGloss();
    this.replay();
    this.applyZoom();
  }

  private renderTips(): void {
    this.clearCanvas(this.tctx);
    if (!this.artReady || !this.french) return;
    for (const { nail, path } of this.nailPaths) {
      this.tctx.save();
      this.tctx.clip(path);
      drawFrenchTip(this.tctx, nail, this.length);
      this.tctx.restore();
    }
  }

  private renderGloss(): void {
    this.clearCanvas(this.gctx);
    if (!this.artReady || !this.glossImage) return;
    if (this.originalStyle) {
      this.drawShared(this.gctx, this.glossImage);
    } else {
      for (const nail of this.plate.nails) {
        drawVectorGloss(this.gctx, nail, this.shape, this.length);
      }
    }
  }

  /** Jump to one of the seven zoom steps (0 = whole plate, 6 = close-up nail). */
  setZoomStep(step: number): void {
    this.zoomStep = Math.max(0, Math.min(PlateCanvas.ZOOM_STEPS - 1, step));
    this.applyZoom();
  }

  /** Step in or out by one level, stopping at the two extremes. */
  stepZoom(dir: 1 | -1): void {
    this.setZoomStep(this.zoomStep + dir);
  }

  /** Move to the previous or next nail at the current zoom level (wraps around). */
  stepNail(dir: 1 | -1): void {
    const nails = this.plate.nails;
    const i = this.focus ? nails.indexOf(this.focus) : 0;
    this.focus = nails[(i + dir + nails.length) % nails.length];
    this.applyZoom();
  }

  private focusCentre(): readonly [number, number] {
    if (!this.focus) return [this.plate.w / 2, this.plate.h / 2] as const;
    if (this.originalStyle) return this.focus.centre;
    const [x0, y0, x1, y1] = nailBounds(this.focus.geometry, this.shape, this.length);
    return [(x0 + x1) / 2, (y0 + y1) / 2] as const;
  }

  /**
   * One of seven discrete steps between the whole plate and a close-up nail.
   * Scale jumps geometrically (so each step feels the same size) and the centre
   * slides from the plate centre toward the focused nail as you zoom in.
   */
  private applyZoom(): void {
    const stage = this.el as HTMLElement;
    const viewport = stage.parentElement as HTMLElement | null;
    if (!viewport || !stage.offsetWidth || !stage.offsetHeight || !viewport.clientWidth || !viewport.clientHeight) return;
    const t = this.zoomStep / (PlateCanvas.ZOOM_STEPS - 1);
    const fitW = viewport.clientWidth / stage.offsetWidth;
    const fitH = viewport.clientHeight / stage.offsetHeight;
    const whole = Math.min(Math.max(fitW, fitH), Math.min(fitW, fitH) * PlateCanvas.WHOLE_FILL);
    const scale = whole * Math.pow(PlateCanvas.CLOSE_SCALE / whole, t);
    const focus = this.focusCentre();
    const cx = this.plate.w / 2 + (focus[0] - this.plate.w / 2) * t;
    const cy = this.plate.h / 2 + (focus[1] - this.plate.h / 2) * t;
    stage.style.transformOrigin = `${(cx / this.plate.w) * 100}% ${(cy / this.plate.h) * 100}%`;
    const nx = (cx / this.plate.w) * stage.offsetWidth;
    const ny = (cy / this.plate.h) * stage.offsetHeight;
    const dx = viewport.clientWidth / 2 - (stage.offsetLeft + nx);
    const dy = viewport.clientHeight / 2 - (stage.offsetTop + ny);
    stage.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  }

  /** The nail under the point, per the exact clip paths. */
  private nailAtPoint(p: Pt): Nail | null {
    if (!this.artReady) return null;
    for (const { nail, path } of this.nailPaths) {
      if (this.hitCtx.isPointInPath(path, p.x, p.y)) return nail;
    }
    return null;
  }

  // ---- gestures: one finger means one thing

  private toLogical(e: PointerEvent): Pt {
    const r = this.paint.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * this.plate.w,
      y: ((e.clientY - r.top) / r.height) * this.plate.h,
    };
  }

  private onDown = (e: PointerEvent): void => {
    e.preventDefault();
    const p = this.toLogical(e);
    const nail = this.nailAtPoint(p);
    if (!nail) { sfx.nope(); return; }
    // The focused nail only changes with Prev / Next; painting never moves the view.
    if (this.state.tool === 'stencil') {
      const op: Op = { kind: 'stencil', stencil: this.state.stencil, nail: nail.id, colour: this.state.colour };
      this.ops.push(op);
      this.redoStack.length = 0;
      this.applyOp(op);
      this.persist();
      this.onEdit();
      sfx.place();
      return;
    }
    this.pointerId = e.pointerId;
    try { this.paint.setPointerCapture(e.pointerId); } catch { /* a pointer that cannot be captured still paints */ }
    this.drawing = { kind: 'stroke', tool: this.state.tool, colour: this.state.colour, size: this.state.size, points: [p] };
    this.drawSegment(p, p);
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.drawing || this.drawing.kind !== 'stroke' || e.pointerId !== this.pointerId) return;
    e.preventDefault();
    const p = this.toLogical(e);
    const prev = this.drawing.points[this.drawing.points.length - 1];
    if (Math.hypot(p.x - prev.x, p.y - prev.y) < 1.5) return;
    this.drawing.points.push(p);
    this.drawSegment(prev, p);
    const now = Date.now();
    if (this.drawing.tool === 'brush' && now - this.lastScribble > 140) {
      this.lastScribble = now;
      sfx.scribble();
    }
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.drawing || e.pointerId !== this.pointerId) return;
    const done = this.drawing;
    this.drawing = null;
    this.ops.push(done);
    this.redoStack.length = 0;
    this.persist();
    this.onEdit();
  };

  private persist(): void {
    if (!saveOps(this.plate.id, this.ops)) toast('That painting would not keep — the browser is full.');
  }

  undo(): boolean {
    const op = this.ops.pop();
    if (!op) return false;
    this.redoStack.push(op);
    this.replay();
    this.persist();
    this.onEdit();
    return true;
  }

  redo(): boolean {
    const op = this.redoStack.pop();
    if (!op) return false;
    this.ops.push(op);
    this.replay();
    this.persist();
    this.onEdit();
    return true;
  }

  clear(): void {
    if (this.ops.length === 0) return;
    this.ops.length = 0;
    this.redoStack.length = 0;
    this.replay();
    this.persist();
    this.onEdit();
  }

  download(): void {
    const out = document.createElement('canvas');
    out.width = this.plate.w * SCALE;
    out.height = this.plate.h * SCALE;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(this.base, 0, 0);
    ctx.drawImage(this.paint, 0, 0);
    ctx.drawImage(this.tips, 0, 0);
    ctx.drawImage(this.gloss, 0, 0);
    out.toBlob((blob) => { if (blob) downloadBlob(blob, `${this.plate.id}.png`); }, 'image/png');
  }

  // ---- drawing

  /** Replay the whole painting inside one exact clip, with no repeated alpha masking. */
  private replay(): void {
    this.clearCanvas(this.pctx);
    if (!this.artReady) return;
    this.pctx.save();
    this.pctx.clip(this.clipPath);
    for (const op of this.ops) this.applyOp(op);
    this.pctx.restore();
  }

  private applyOp(op: Op): void {
    if (op.kind === 'stroke') {
      drawStroke(this.pctx, op);
    } else {
      this.applyStencil(op);
    }
  }

  private drawSegment(from: Pt, to: Pt): void {
    if (!this.drawing || this.drawing.kind !== 'stroke') return;
    const { tool, colour, size } = this.drawing;
    // A zero-length stroke has no visible canvas stroke; use the dot path so a
    // simple tap paints as well as a drag.
    const points = from.x === to.x && from.y === to.y ? [from] : [from, to];
    this.pctx.save();
    this.pctx.clip(this.clipPath);
    drawStroke(this.pctx, { kind: 'stroke', tool, colour, size, points });
    this.pctx.restore();
  }

  /** Draw a stencil in nail-local coordinates, clipped to that nail's exact path. */
  private applyStencil(op: Extract<Op, { kind: 'stencil' }>): void {
    const entry = this.nailPaths.find((e) => e.nail.id === op.nail);
    if (!entry) return;
    const ctx = this.pctx;
    ctx.save();
    ctx.clip(entry.path);
    ctx.transform(...nailMatrix(entry.nail.geometry));
    drawStencilPattern(ctx, op, entry.nail.geometry, this.length);
    ctx.restore();
  }
}

function drawStroke(ctx: CanvasRenderingContext2D, op: Extract<Op, { kind: 'stroke' }>): void {
  const { tool, colour, size, points } = op;
  ctx.save();
  if (tool === 'eraser') ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = tool === 'eraser' ? '#000000' : colour;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.restore();
}
