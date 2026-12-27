/**
 * One hand plate with a paint layer over it. The plate is a generated picture; the
 * painting is a list of brush strokes replayed onto a transparent canvas clipped
 * to the nail ellipses, so a stroke can never land on skin or cloth.
 */
import { downloadBlob } from '@tggame/base/client/download';
import { h } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { PALETTE, type Op, type Pt, type StrokeTool } from '../../shared/src/ops';
import { nailAt, type Nail, type Plate } from '../../shared/src/surfaces';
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

function pathOf(nail: Nail): Path2D {
  const path = new Path2D();
  path.moveTo(nail.points[0][0], nail.points[0][1]);
  for (const [x, y] of nail.points.slice(1)) path.lineTo(x, y);
  path.closePath();
  return path;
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
  private readonly onEdit: () => void;
  private drawing: Op | null = null;
  private pointerId = -1;
  private lastScribble = 0;
  private zoomMode: 'close' | 'whole' = 'close';
  private focus: Nail | null = null;
  /** How much a close-up magnifies the plate: the nail takes up real estate. */
  private static readonly CLOSE_SCALE = 3.2;

  constructor(plate: Plate, state: PaintState, opts: { onEdit: () => void }) {
    this.plate = plate;
    this.state = state;
    this.onEdit = opts.onEdit;
    this.base = document.createElement('canvas');
    this.paint = document.createElement('canvas');
    for (const c of [this.base, this.paint]) {
      c.width = plate.w * SCALE;
      c.height = plate.h * SCALE;
      c.className = 'paint-layer';
    }
    this.bctx = this.base.getContext('2d')!;
    this.pctx = this.paint.getContext('2d')!;
    for (const ctx of [this.bctx, this.pctx]) ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    this.el = h('div', { class: 'paint-stage', style: `aspect-ratio: ${plate.w} / ${plate.h}` },
      this.base, this.paint);
    this.paint.addEventListener('pointerdown', this.onDown);
    this.paint.addEventListener('pointermove', this.onMove);
    this.paint.addEventListener('pointerup', this.onUp);
    this.paint.addEventListener('pointercancel', this.onUp);
    this.ops.push(...loadOps(plate.id));
    this.drawPlate();
    this.replay();
    this.focus = plate.nails.find((n) => n.id === 'middle') ?? plate.nails[0];
    this.applyZoom();
  }

  /** Zoomed onto the focused nail, or the whole hand. */
  setZoom(mode: 'close' | 'whole'): void {
    this.zoomMode = mode;
    this.applyZoom();
  }

  private applyZoom(): void {
    const stage = this.el as HTMLElement;
    if (this.zoomMode === 'whole' || !this.focus) {
      stage.style.transform = '';
      stage.style.transformOrigin = '';
      return;
    }
    const cx = this.focus.points.reduce((a, p) => a + p[0], 0) / this.focus.points.length;
    const cy = this.focus.points.reduce((a, p) => a + p[1], 0) / this.focus.points.length;
    stage.style.transformOrigin = `${(cx / this.plate.w) * 100}% ${(cy / this.plate.h) * 100}%`;
    stage.style.transform = `scale(${PlateCanvas.CLOSE_SCALE})`;
  }

  get canUndo(): boolean { return this.ops.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  private drawPlate(): void {
    const img = new Image();
    img.onload = () => {
      this.bctx.drawImage(img, 0, 0, this.plate.w, this.plate.h);
    };
    img.src = this.plate.image;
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
    const nail = nailAt(this.plate, p.x, p.y);
    if (!nail) { sfx.nope(); return; }
    // Painting a nail zooms to it: the nail is the whole point of the game.
    this.focus = nail;
    this.zoomMode = 'close';
    this.applyZoom();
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
    this.clipNails(() => drawStroke(this.pctx, op));
  }

  private drawSegment(from: Pt, to: Pt): void {
    if (!this.drawing) return;
    const { tool, colour, size } = this.drawing;
    this.clipNails(() => drawStroke(this.pctx, { kind: 'stroke', tool, colour, size, points: [from, to] }));
  }

  /** Paint only inside the nails: the union of every nail ellipse. */
  private clipNails(draw: () => void): void {
    const union = new Path2D();
    for (const nail of this.plate.nails) union.addPath(pathOf(nail), new DOMMatrix());
    this.pctx.save();
    this.pctx.clip(union, 'evenodd');
    draw();
    this.pctx.restore();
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
