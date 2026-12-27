/**
 * One hand plate with a paint layer over it. The approved hand picture stays
 * fixed; selectable nail beds are drawn over it and their masks are generated
 * from the same paths. Paintings remain stroke/stencil lists replayed from scratch.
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
import { drawNailCover, drawStencilPattern, drawVectorMask, drawVectorNail } from './nailRenderer';
import { sfx } from './audio';
import { loadLength, loadOps, loadShape, saveLength, saveOps, saveShape } from './store';

export interface PaintState {
  tool: StrokeTool | 'stencil';
  colour: string;
  size: number;
  stencil: StencilId;
}

export const defaultState = (): PaintState => ({
  tool: 'brush', colour: PALETTE[0], size: 16, stencil: STENCILS[0].id,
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
  private readonly bctx: CanvasRenderingContext2D;
  private readonly pctx: CanvasRenderingContext2D;
  private readonly maskCanvas: HTMLCanvasElement;
  private readonly mctx: CanvasRenderingContext2D;
  private readonly nailMasks = new Map<string, HTMLCanvasElement>();
  private readonly originalNailImages = new Map<string, HTMLImageElement>();
  private plateImage: HTMLImageElement | null = null;
  private maskImage: HTMLImageElement | null = null;
  private artReady = false;
  private maskReady = false;
  private nailsReady = false;
  private loadToken = 0;
  private shape: ShapeId;
  private length: LengthId;
  private readonly onEdit: () => void;
  private drawing: Op | null = null;
  private pointerId = -1;
  private lastScribble = 0;
  private zoomMode: 'close' | 'whole' = 'close';
  private focus: Nail | null = null;
  /** Close-up magnification: big enough for painting, small enough to back out a little. */
  private static readonly CLOSE_SCALE = 2.6;
  /** Whole-hand view sits slightly back, so the whole hand shows with a margin. */
  private static readonly WHOLE_SCALE = 0.82;

  constructor(plate: Plate, state: PaintState, opts: { onEdit: () => void }) {
    this.plate = plate;
    this.state = state;
    this.onEdit = opts.onEdit;
    this.shape = loadShape(plate.id) ?? DEFAULT_SHAPE;
    this.length = loadLength(plate.id) ?? DEFAULT_LENGTH;
    this.base = document.createElement('canvas');
    this.paint = document.createElement('canvas');
    this.maskCanvas = document.createElement('canvas');
    for (const c of [this.base, this.paint]) {
      c.width = plate.w * SCALE;
      c.height = plate.h * SCALE;
      c.className = 'paint-layer';
    }
    this.maskCanvas.width = plate.w;
    this.maskCanvas.height = plate.h;
    this.bctx = this.base.getContext('2d')!;
    this.pctx = this.paint.getContext('2d')!;
    this.mctx = this.maskCanvas.getContext('2d')!;
    for (const ctx of [this.bctx, this.pctx]) ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    this.el = h('div', { class: 'paint-stage', style: `aspect-ratio: ${plate.w} / ${plate.h}` },
      this.base, this.paint);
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

  get zoom(): 'close' | 'whole' { return this.zoomMode; }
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

  private loadArt(): void {
    const token = ++this.loadToken;
    const nailLoads = this.plate.nails.map((n) =>
      loadImage(this.plate.maskTemplate.replace('{nail}', n.id)));
    Promise.all([loadImage(this.plate.image), loadImage(this.plate.mask), ...nailLoads])
      .then((images) => {
        if (token !== this.loadToken) return;
        this.plateImage = images[0];
        this.maskImage = images[1];
        this.plate.nails.forEach((n, i) => this.originalNailImages.set(n.id, images[i + 2]));
        this.artReady = true;
        this.renderArt();
      })
      .catch(() => {
        if (token === this.loadToken) toast('The hand picture could not load.');
      });
  }

  /** Draw the current style and make its visible paths and masks agree exactly. */
  private renderArt(): void {
    if (!this.artReady || !this.plateImage || !this.maskImage) return;
    this.maskReady = false;
    this.nailsReady = false;
    this.nailMasks.clear();

    this.bctx.save();
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.clearRect(0, 0, this.base.width, this.base.height);
    this.bctx.restore();
    this.bctx.drawImage(this.plateImage, 0, 0, this.plate.w, this.plate.h);

    this.mctx.save();
    this.mctx.setTransform(1, 0, 0, 1, 0, 0);
    this.mctx.clearRect(0, 0, this.plate.w, this.plate.h);
    this.mctx.restore();

    if (this.originalStyle) {
      this.mctx.drawImage(this.maskImage, 0, 0, this.plate.w, this.plate.h);
      for (const nail of this.plate.nails) {
        const image = this.originalNailImages.get(nail.id);
        if (!image) continue;
        const c = document.createElement('canvas');
        c.width = this.plate.w;
        c.height = this.plate.h;
        c.getContext('2d')!.drawImage(image, 0, 0);
        this.nailMasks.set(nail.id, c);
      }
    } else {
      for (const nail of this.plate.nails) {
        const image = this.originalNailImages.get(nail.id);
        if (!image) continue;
        drawNailCover(this.bctx, nail, image, this.plateImage, this.plate.w, this.plate.h);
        drawVectorNail(this.bctx, nail, this.shape, this.length);
      }
      for (const nail of this.plate.nails) {
        const c = document.createElement('canvas');
        c.width = this.plate.w;
        c.height = this.plate.h;
        drawVectorMask(c.getContext('2d')!, nail, this.shape, this.length);
        this.nailMasks.set(nail.id, c);
        drawVectorMask(this.mctx, nail, this.shape, this.length);
      }
    }

    this.maskReady = true;
    this.nailsReady = true;
    this.replay();
    this.applyZoom();
  }

  /** Zoomed onto the focused nail, or the whole hand. */
  setZoom(mode: 'close' | 'whole'): void {
    this.zoomMode = mode;
    this.applyZoom();
  }

  /** Move to the previous or next nail, zooming to it (wraps around). */
  stepNail(dir: 1 | -1): void {
    const nails = this.plate.nails;
    const i = this.focus ? nails.indexOf(this.focus) : 0;
    this.focus = nails[(i + dir + nails.length) % nails.length];
    this.zoomMode = 'close';
    this.applyZoom();
  }

  private focusCentre(): readonly [number, number] {
    if (!this.focus) return [this.plate.w / 2, this.plate.h / 2] as const;
    if (this.originalStyle) return this.focus.centre;
    const [x0, y0, x1, y1] = nailBounds(this.focus.geometry, this.shape, this.length);
    return [(x0 + x1) / 2, (y0 + y1) / 2] as const;
  }

  /** Scale about the focused nail, or the plate centre for the whole hand. */
  private applyZoom(): void {
    const stage = this.el as HTMLElement;
    const viewport = stage.parentElement as HTMLElement | null;
    if (!viewport) return;
    const whole = this.zoomMode === 'whole';
    const target = whole || !this.focus
      ? ([this.plate.w / 2, this.plate.h / 2] as const)
      : this.focusCentre();
    const scale = whole ? PlateCanvas.WHOLE_SCALE : PlateCanvas.CLOSE_SCALE;
    const [cx, cy] = target;
    stage.style.transformOrigin = `${(cx / this.plate.w) * 100}% ${(cy / this.plate.h) * 100}%`;
    const nx = (cx / this.plate.w) * stage.offsetWidth;
    const ny = (cy / this.plate.h) * stage.offsetHeight;
    const dx = viewport.clientWidth / 2 - (stage.offsetLeft + nx);
    const dy = viewport.clientHeight / 2 - (stage.offsetTop + ny);
    stage.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  }

  /** The nail under the point, per the current per-nail pixel masks. */
  private nailAtPoint(p: Pt): Nail | null {
    if (!this.nailsReady) return null;
    const x = Math.max(0, Math.min(this.plate.w - 1, Math.round(p.x)));
    const y = Math.max(0, Math.min(this.plate.h - 1, Math.round(p.y)));
    for (const nail of this.plate.nails) {
      const mask = this.nailMasks.get(nail.id);
      if (mask && mask.getContext('2d')!.getImageData(x, y, 1, 1).data[3] > 40) return nail;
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
    // Painting a nail zooms to it: the nail is the whole point of the game.
    this.focus = nail;
    this.zoomMode = 'close';
    this.applyZoom();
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
    out.toBlob((blob) => { if (blob) downloadBlob(blob, `${this.plate.id}.png`); }, 'image/png');
  }

  // ---- drawing

  private replay(): void {
    const ctx = this.pctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.paint.width, this.paint.height);
    ctx.restore();
    if (!this.maskReady || !this.nailsReady) return;
    for (const op of this.ops) this.applyOp(op);
  }

  private applyOp(op: Op): void {
    if (op.kind === 'stroke') {
      drawStroke(this.pctx, op);
      this.applyMask();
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
    drawStroke(this.pctx, { kind: 'stroke', tool, colour, size, points });
    this.applyMask();
  }

  /** Keep paint only where the current nail mask is white. */
  private applyMask(): void {
    if (!this.maskReady) return;
    const ctx = this.pctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(this.maskCanvas, 0, 0, this.paint.width, this.paint.height);
    ctx.restore();
  }

  /** Draw a stencil in nail-local coordinates, then clip it to that nail's mask. */
  private applyStencil(op: Extract<Op, { kind: 'stencil' }>): void {
    const nail = this.plate.nails.find((n) => n.id === op.nail);
    const mask = this.nailMasks.get(op.nail);
    if (!nail || !mask) return;
    const tmp = document.createElement('canvas');
    tmp.width = this.plate.w * SCALE;
    tmp.height = this.plate.h * SCALE;
    const ctx = tmp.getContext('2d')!;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.transform(...nailMatrix(nail.geometry));
    drawStencilPattern(ctx, op, nail.geometry, this.length);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0, tmp.width, tmp.height);
    const pctx = this.pctx;
    pctx.save();
    pctx.setTransform(1, 0, 0, 1, 0, 0);
    pctx.drawImage(tmp, 0, 0);
    pctx.restore();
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
