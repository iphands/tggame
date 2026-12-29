/**
 * One hand plate with layered paint, French tips and specular shine.
 * The approved hand picture stays fixed. Each shape and length is a painted
 * picture of the nails laid over it, and every nail has an exact clip path
 * traced from that picture, so paint reaches the drawn line at the canvas's
 * full backing resolution with no pale fringe.
 * Paintings remain stroke/stencil lists replayed from scratch on undo or load.
 */
import { downloadBlob } from '@tggame/base/client/download';
import { h } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { PALETTE, STENCILS, type Op, type Pt, type StencilId, type StrokeTool } from '../../shared/src/ops';
import { DEFAULT_LENGTH, DEFAULT_SHAPE, nailMatrix, type LengthId, type ShapeId } from '../../shared/src/nails';
import { nailArt, pathCentre, STYLE_PATCH, stylePictures, type NailArt } from '../../shared/src/nailArt';
import type { Nail, Plate } from '../../shared/src/surfaces';
import { drawFrenchTip, drawStencilPattern } from './nailRenderer';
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

/** Pictures already fetched, shared by both hands so that switching is instant. */
const pictures = new Map<string, Promise<HTMLImageElement>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  let p = pictures.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        pictures.delete(src); // so that choosing it again tries again
        reject(new Error(`Could not load ${src}`));
      };
      img.src = src;
    });
    pictures.set(src, p);
  }
  return p;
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
  /** The nails as they are on screen now: never a style whose picture is still loading. */
  private nailPaths: { nail: Nail; art: NailArt; path: Path2D }[] = [];
  private clipPath = new Path2D();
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

  /** Change shape without replacing the hand picture or discarding the stroke list. */
  setShape(shape: ShapeId): void {
    if (shape === this.shape) return;
    this.shape = shape;
    saveShape(this.plate.id, shape);
    this.loadArt();
    this.onEdit();
  }

  /** Change length while keeping each cuticle anchored and the painting saved. */
  setLength(length: LengthId): void {
    if (length === this.length) return;
    this.length = length;
    saveLength(this.plate.id, length);
    this.loadArt();
    this.onEdit();
  }

  /** Turn the white French tips on or off for this hand without touching the strokes. */
  setFrench(on: boolean): void {
    if (on === this.french) return;
    this.french = on;
    this.renderTips();
  }

  /** Fetch the chosen style's pictures, then show them. The old style stays up until then. */
  private loadArt(): void {
    const token = ++this.loadToken;
    const { shape, length } = this;
    const style = stylePictures(shape, length);
    Promise.all([
      loadImage(this.plate.image),
      loadImage(style ? style.gloss : this.plate.glossImage),
      style ? loadImage(style.nails) : null,
    ]).then(([hand, gloss, nails]) => {
      if (token !== this.loadToken) return;
      this.artReady = true;
      this.renderArt(shape, length, hand, gloss, nails);
    }).catch(() => {
      if (token === this.loadToken) toast('The hand picture could not load.');
    });
  }

  /** Draw a picture made for the left hand, flipped when this is the right one. */
  private drawShared(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number): void {
    ctx.save();
    if (this.plate.mirrored) {
      ctx.translate(this.plate.w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, x, y, w, h);
    ctx.restore();
  }

  private clearCanvas(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    ctx.restore();
  }

  /** Show one style: its nails, shine, tips and paint clips always change together. */
  private renderArt(
    shape: ShapeId, length: LengthId,
    hand: HTMLImageElement, gloss: HTMLImageElement, nails: HTMLImageElement | null,
  ): void {
    this.clipPath = new Path2D();
    this.nailPaths = this.plate.nails.map((nail) => {
      const art = nailArt(this.plate, nail, shape, length);
      const path = new Path2D(art.contour);
      this.clipPath.addPath(path);
      return { nail, art, path };
    });

    const { x, y, side } = STYLE_PATCH;
    this.clearCanvas(this.bctx);
    this.bctx.drawImage(hand, 0, 0, this.plate.w, this.plate.h);
    if (nails) this.drawShared(this.bctx, nails, x, y, side, side);
    this.clearCanvas(this.gctx);
    if (nails) this.drawShared(this.gctx, gloss, x, y, side, side);
    else this.drawShared(this.gctx, gloss, 0, 0, this.plate.w, this.plate.h);

    this.renderTips();
    this.replay();
    this.applyZoom();
  }

  private renderTips(): void {
    this.clearCanvas(this.tctx);
    if (!this.artReady || !this.french) return;
    for (const { nail, art, path } of this.nailPaths) {
      this.tctx.save();
      this.tctx.clip(path);
      drawFrenchTip(this.tctx, nail.geometry, art);
      this.tctx.restore();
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
    const shown = this.nailPaths.find((e) => e.nail === this.focus);
    // The original keeps its hand-set centre; the others look at the middle of the painted nail.
    return shown && shown.art.contour !== this.focus.contour ? pathCentre(shown.art.contour) : this.focus.centre;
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
    drawStencilPattern(ctx, op, entry.nail.geometry.width, entry.art.tip);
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
