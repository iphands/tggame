/**
 * One hand plate with a paint layer over it. The plate is a generated picture; the
 * painting is a list of brush strokes replayed onto a transparent canvas. Every
 * stroke is masked by the plate's pixel mask (the exact drawn nail beds), so paint
 * can never land on skin or cloth, and a tap only counts on an actual nail.
 */
import { downloadBlob } from '@tggame/base/client/download';
import { h } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { PALETTE, type Op, type Pt, type StrokeTool } from '../../shared/src/ops';
import type { Nail, Plate } from '../../shared/src/surfaces';
import { sfx } from './audio';
import { loadOps, saveOps } from './store';

export interface PaintState {
  tool: StrokeTool;
  colour: string;
  size: number;
}

export const defaultState = (): PaintState => ({ tool: 'brush', colour: PALETTE[0], size: 16 });

/** The backing store is twice the plate size: sharp on phones, fixed once, never resized. */
const SCALE = 2;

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
  private maskReady = false;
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
    this.drawPlate();
    this.drawMask();
    this.replay();
    this.focus = plate.nails.find((n) => n.id === 'middle') ?? plate.nails[0];
    this.applyZoom();
    // the canvas is mounted right after construction: once a frame has layout, centre properly
    requestAnimationFrame(this.onResize);
    window.addEventListener('resize', this.onResize);
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
  }

  private onResize = (): void => this.applyZoom();

  get zoom(): 'close' | 'whole' { return this.zoomMode; }

  get canUndo(): boolean { return this.ops.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  private drawPlate(): void {
    const img = new Image();
    img.onload = () => {
      this.bctx.drawImage(img, 0, 0, this.plate.w, this.plate.h);
    };
    img.src = this.plate.image;
  }

  private drawMask(): void {
    const img = new Image();
    img.onload = () => {
      this.mctx.drawImage(img, 0, 0, this.plate.w, this.plate.h);
      this.maskReady = true;
      // strokes drawn before the mask arrived are put right
      this.replay();
    };
    img.src = this.plate.mask;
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

  /**
   * Scale about the point of interest (the focused nail, or the plate centre for the
   * whole hand) and translate it to the viewport's centre, so the nail is centred
   * rather than staying where it happened to sit on the plate.
   */
  private applyZoom(): void {
    const stage = this.el as HTMLElement;
    const viewport = stage.parentElement as HTMLElement | null;
    if (!viewport) return;
    const whole = this.zoomMode === 'whole';
    const target = whole || !this.focus
      ? ([this.plate.w / 2, this.plate.h / 2] as const)
      : this.focus.centre;
    const scale = whole ? PlateCanvas.WHOLE_SCALE : PlateCanvas.CLOSE_SCALE;
    const [cx, cy] = target;
    stage.style.transformOrigin = `${(cx / this.plate.w) * 100}% ${(cy / this.plate.h) * 100}%`;
    const nx = (cx / this.plate.w) * stage.offsetWidth;
    const ny = (cy / this.plate.h) * stage.offsetHeight;
    const dx = viewport.clientWidth / 2 - (stage.offsetLeft + nx);
    const dy = viewport.clientHeight / 2 - (stage.offsetTop + ny);
    stage.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  }

  /** True when the point is inside a drawn nail, per the pixel mask. */
  private onNail(p: Pt): boolean {
    if (!this.maskReady) return false;
    const x = Math.max(0, Math.min(this.plate.w - 1, Math.round(p.x)));
    const y = Math.max(0, Math.min(this.plate.h - 1, Math.round(p.y)));
    return this.mctx.getImageData(x, y, 1, 1).data[3] > 40;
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
    if (!this.onNail(p)) { sfx.nope(); return; }
    const nail = this.plate.nails.find((n) => Math.hypot(n.centre[0] - p.x, n.centre[1] - p.y) < 90);
    // Painting a nail zooms to it: the nail is the whole point of the game.
    if (nail) {
      this.focus = nail;
      this.zoomMode = 'close';
      this.applyZoom();
    }
    this.pointerId = e.pointerId;
    try { this.paint.setPointerCapture(e.pointerId); } catch { /* a pointer that cannot be captured still paints */ }
    this.drawing = { kind: 'stroke', tool: this.state.tool, colour: this.state.colour, size: this.state.size, points: [p] };
    this.drawSegment(p, p);
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.drawing || e.pointerId !== this.pointerId) return;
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
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, this.plate.w, this.plate.h);
    ctx.restore();
    for (const op of this.ops) this.applyOp(op);
  }

  private applyOp(op: Op): void {
    drawStroke(this.pctx, op);
    this.applyMask();
  }

  private drawSegment(from: Pt, to: Pt): void {
    if (!this.drawing) return;
    const { tool, colour, size } = this.drawing;
    drawStroke(this.pctx, { kind: 'stroke', tool, colour, size, points: [from, to] });
    this.applyMask();
  }

  /**
   * Keep the paint only where the mask is white: `destination-in` multiplies the
   * paint's alpha by the mask's, erasing anything off the drawn nails.
   */
  private applyMask(): void {
    if (!this.maskReady) return;
    const ctx = this.pctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(this.maskCanvas, 0, 0, this.paint.width, this.paint.height);
    ctx.restore();
  }
}

function drawStroke(ctx: CanvasRenderingContext2D, op: Op): void {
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
