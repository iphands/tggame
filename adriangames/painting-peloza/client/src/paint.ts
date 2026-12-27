/**
 * One hand plate with a paint layer over it. The plate is a generated picture; the
 * painting is a list of brush strokes and stencils replayed onto a transparent canvas.
 * Every stroke is masked by the plate's pixel mask (the exact drawn nail beds), and
 * every stencil by the mask of the single nail it belongs to, so paint can never land
 * on skin or cloth.
 */
import { downloadBlob } from '@tggame/base/client/download';
import { h } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { PALETTE, STENCILS, type Op, type Pt, type StencilId, type StrokeTool } from '../../shared/src/ops';
import type { Nail, Plate } from '../../shared/src/surfaces';
import { sfx } from './audio';
import { loadOps, saveOps } from './store';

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
  private maskReady = false;
  private nailsReady = false;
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
    this.drawNailMasks();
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

  private drawNailMasks(): void {
    let left = this.plate.nails.length;
    for (const nail of this.plate.nails) {
      const c = document.createElement('canvas');
      c.width = this.plate.w;
      c.height = this.plate.h;
      const ctx = c.getContext('2d')!;
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0);
        this.nailMasks.set(nail.id, c);
        left -= 1;
        if (left === 0) {
          this.nailsReady = true;
          this.replay();
        }
      };
      img.src = this.plate.maskTemplate.replace('{nail}', nail.id);
    }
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

  /** The nail under the point, per the per-nail pixel masks. */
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
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, this.plate.w, this.plate.h);
    ctx.restore();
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

  /** Draw a stencil pattern, clip it to its one nail's mask, and lay it on the paint. */
  private applyStencil(op: Extract<Op, { kind: 'stencil' }>): void {
    const nail = this.plate.nails.find((n) => n.id === op.nail);
    const mask = this.nailMasks.get(op.nail);
    if (!nail || !mask) return;
    const tmp = document.createElement('canvas');
    tmp.width = this.plate.w * SCALE;
    tmp.height = this.plate.h * SCALE;
    const ctx = tmp.getContext('2d')!;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawStencilPattern(ctx, op, nail.bbox);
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

// ---- stencil patterns, drawn in plate coordinates inside the nail's bounding box

function drawStencilPattern(
  ctx: CanvasRenderingContext2D,
  op: Extract<Op, { kind: 'stencil' }>,
  bbox: [number, number, number, number],
): void {
  const [x0, y0, x1, y1] = bbox;
  const w = x1 - x0, h = y1 - y0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const s = Math.min(w, h);
  ctx.save();
  ctx.fillStyle = op.colour;
  ctx.strokeStyle = op.colour;
  switch (op.stencil) {
    case 'french': {
      // A band along the free edge; the nail's mask shapes it to the nail.
      ctx.fillRect(x0 - 2, y1 - h * 0.32, w + 4, h * 0.32 + 4);
      break;
    }
    case 'dots': {
      const gap = Math.max(10, s / 3);
      const r = gap * 0.24;
      for (let y = y0 + gap / 2; y < y1 + gap; y += gap) {
        for (let x = x0 + gap / 2; x < x1 + gap; x += gap) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'stripes': {
      ctx.lineWidth = Math.max(4, s * 0.14);
      const gap = Math.max(10, s / 3);
      for (let d = -h; d < w + h; d += gap) {
        ctx.beginPath();
        ctx.moveTo(x0 + d, y0 - 2);
        ctx.lineTo(x0 + d - h, y1 + 2);
        ctx.stroke();
      }
      break;
    }
    case 'butterfly': {
      const k = s / 48;
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 13, -8, 12, 9, side * -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(side * 12, 9, 10, 8, side * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, 4, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'heart': {
      const k = s / 48;
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.moveTo(0, 20);
      ctx.bezierCurveTo(-26, -2, -16, -22, 0, -10);
      ctx.bezierCurveTo(16, -22, 26, -2, 0, 20);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'star': {
      const k = s / 48;
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 24 : 10.5;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = r * Math.cos(a), y = r * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}
