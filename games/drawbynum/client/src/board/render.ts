/**
 * The board: the picture as numbered cells, drawn where the camera says. A hidden sheet with
 * one pixel per cell holds every cell's look; colouring a cell rewrites one pixel of it, and
 * each frame stretches it onto the screen and adds lines and numbers for the cells in view.
 */
import { fitDpr } from '@tggame/base/client/canvas';
import { reducedMotion } from '@tggame/base/client/dom';
import { cellAt, clampView, fit, type View } from '../../../shared/src/camera';
import { isFilled, type Progress } from '../../../shared/src/progress';
import type { Puzzle } from '../../../shared/src/puzzle';
import { lightness, rgbOf } from '../png';

/** Cells smaller than this (screen pixels) show no number, only the tint. */
const NUMBER_MIN = 13;
/** Cells smaller than this show no grid lines. */
const GRID_MIN = 5;
/** An uncoloured cell, and one that asks for the colour in hand. */
const BLANK = [255, 250, 240];
const WANTED = [176, 190, 232];
const INK = '31, 36, 64';
/** How long the colour takes to sweep over a picture just finished. */
const SWEEP_MS = 1300;

/** The paper the picture is printed on: a small tile of fibres and specks, laid over the cells. */
function paperTile(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  for (let i = 0; i < 110; i++) {
    const x = 6 + Math.random() * 104;
    const y = 8 + Math.random() * 112;
    const long = i < 45 ? 4 + Math.random() * 9 : 0.1;
    ctx.strokeStyle = i % 3 ? 'rgba(90, 66, 30, 0.09)' : 'rgba(255, 255, 255, 0.17)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + long / 2, y + (Math.random() - 0.5) * 6, x + long, y + (Math.random() - 0.5) * 5);
    ctx.stroke();
  }
  return c;
}

export class Board {
  view: View = { x: 0, y: 0, k: 1 };
  /** The colour number in hand; its cells are tinted. */
  colour = 0;
  /** A finished picture shows no lines and no numbers. */
  finished = false;

  private ctx: CanvasRenderingContext2D;
  private sheet = document.createElement('canvas');
  private sctx: CanvasRenderingContext2D;
  private vw = 1;
  private vh = 1;
  private dpr = 1;
  private frame = 0;
  private sized = false;
  private observer: ResizeObserver;
  /** A camera move in progress. */
  private glide: { from: View; to: View; t0: number; ms: number } | null = null;
  /** When the sweep over a finished picture began. */
  private sweep = 0;
  private paper: CanvasPattern | null;
  /** The cell the hint is pointing at, and since when. */
  private pulse: { cell: number; t0: number } | null = null;
  /** A cell that was tapped with the wrong colour in hand, and when. */
  private wrong: { cell: number; t0: number } | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    readonly p: Puzzle,
    private pr: Progress,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.paper = this.ctx.createPattern(paperTile(), 'repeat');
    this.sheet.width = p.w;
    this.sheet.height = p.h;
    this.sctx = this.sheet.getContext('2d')!;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
  }

  destroy(): void {
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
  }

  // ---- the sheet

  /** Redraws every cell's look: after the colour in hand changes, or the picture is wiped. */
  repaint(): void {
    const { p, pr } = this;
    const img = new ImageData(p.w, p.h);
    const rgb = p.palette.map(rgbOf);
    for (let i = 0; i < p.cells.length; i++) {
      const n = p.cells[i];
      if (!n) continue;
      const c = isFilled(pr, i) ? rgb[n - 1] : n === this.colour && !this.finished ? WANTED : BLANK;
      img.data.set(c, i * 4);
      img.data[i * 4 + 3] = 255;
    }
    this.sctx.putImageData(img, 0, 0);
    this.redraw();
  }

  /** Cell `i` has just been coloured. */
  ink(i: number): void {
    this.sctx.fillStyle = this.p.palette[this.p.cells[i] - 1];
    this.sctx.fillRect(i % this.p.w, Math.floor(i / this.p.w), 1, 1);
    this.redraw();
  }

  // ---- the camera

  cellAt(sx: number, sy: number): number {
    return cellAt(this.view, this.p.w, this.p.h, sx, sy);
  }

  setView(v: View): void {
    this.glide = null;
    this.view = clampView(v, this.p.w, this.p.h, this.vw, this.vh);
    this.redraw();
  }

  /** Moves the camera there over a moment (at once for people who asked for less motion). */
  glideTo(v: View): void {
    const to = clampView(v, this.p.w, this.p.h, this.vw, this.vh);
    if (reducedMotion()) return this.setView(to);
    this.glide = { from: this.view, to, t0: performance.now(), ms: 280 };
    this.redraw();
  }

  fit(): void {
    // what was just shown or hidden under the board has changed its size, and the observer has yet to say so
    this.resize();
    this.glideTo(fit(this.p.w, this.p.h, this.vw, this.vh));
  }

  /** Brings cell `i` to the middle, close enough to read its number, and rings it. */
  pointAt(i: number): void {
    const k = Math.max(this.view.k, Math.min(36, this.view.k * 3));
    const cx = (i % this.p.w) + 0.5;
    const cy = Math.floor(i / this.p.w) + 0.5;
    this.glideTo({ k, x: cx - this.vw / k / 2, y: cy - this.vh / k / 2 });
    this.pulse = { cell: i, t0: performance.now() };
  }

  /** The picture is done: its colours come up from corner to corner behind a band of light. */
  celebrate(): void {
    if (reducedMotion()) return;
    this.sweep = performance.now();
    this.redraw();
  }

  /** Marks cell `i` as "not this colour" for a moment. */
  refuse(i: number): void {
    this.wrong = { cell: i, t0: performance.now() };
    this.redraw();
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = fitDpr(r.width, r.height, 3);
    // the same size again must not stop a glide
    if (this.sized && r.width === this.vw && r.height === this.vh && dpr === this.dpr) return;
    // what was in the middle of the screen stays in the middle
    const cx = this.view.x + this.vw / this.view.k / 2;
    const cy = this.view.y + this.vh / this.view.k / 2;
    this.vw = r.width;
    this.vh = r.height;
    this.dpr = dpr;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    if (!this.sized) {
      this.sized = true;
      this.view = fit(this.p.w, this.p.h, this.vw, this.vh);
    } else {
      this.glide = null;
      this.view = clampView({ k: this.view.k, x: cx - this.vw / this.view.k / 2, y: cy - this.vh / this.view.k / 2 }, this.p.w, this.p.h, this.vw, this.vh);
    }
    this.draw(performance.now());
  }

  // ---- drawing

  redraw(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.draw(now);
    });
  }

  private draw(now: number): void {
    let again = false;
    if (this.glide) {
      const g = this.glide;
      const t = Math.min(1, (now - g.t0) / g.ms);
      const e = 1 - (1 - t) ** 3;
      // the scale eases in its logarithm, so a zoom looks even all the way
      const k = g.from.k * (g.to.k / g.from.k) ** e;
      this.view = { k, x: g.from.x + (g.to.x - g.from.x) * e, y: g.from.y + (g.to.y - g.from.y) * e };
      if (t >= 1) {
        this.view = g.to;
        this.glide = null;
      } else again = true;
    }

    const { ctx, p, pr, view: v, vw, vh } = this;
    const k = v.k;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    ctx.imageSmoothingEnabled = false;
    const ox = -v.x * k;
    const oy = -v.y * k;
    ctx.drawImage(this.sheet, ox, oy, p.w * k, p.h * k);

    // over the cells and nowhere else: an empty cell stays a hole
    ctx.globalCompositeOperation = 'source-atop';
    if (this.paper) {
      // the paper goes where the picture goes
      ctx.translate(ox, oy);
      ctx.fillStyle = this.paper;
      ctx.fillRect(-ox, -oy, vw, vh);
      ctx.translate(-ox, -oy);
    }
    if (this.sweep) {
      const t = (now - this.sweep) / SWEEP_MS;
      if (t >= 1 || !this.finished) this.sweep = 0;
      else {
        const at = Math.min(0.999, Math.max(0, t * 1.25 - 0.1));
        const pale = 0.75 * Math.min(1, t * 8);
        const g = ctx.createLinearGradient(ox, oy, ox + p.w * k, oy + p.h * k);
        g.addColorStop(Math.max(0, at - 0.16), 'rgba(255, 250, 240, 0)');
        g.addColorStop(at, `rgba(255, 255, 255, ${0.95 * (1 - Math.max(0, t - 0.88) / 0.12)})`);
        // ahead of the light the picture is still pale paper
        g.addColorStop(Math.min(1, at + 0.03), `rgba(255, 250, 240, ${at < 0.999 ? pale : 0})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, vw, vh);
        again = true;
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    // only the cells in view get lines and numbers
    const x0 = Math.max(0, Math.floor(v.x));
    const y0 = Math.max(0, Math.floor(v.y));
    const x1 = Math.min(p.w, Math.ceil(v.x + vw / k));
    const y1 = Math.min(p.h, Math.ceil(v.y + vh / k));

    if (!this.finished && k >= GRID_MIN) {
      ctx.strokeStyle = `rgba(${INK}, ${k < 10 ? 0.1 : 0.2})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      // a line is drawn only along cells that exist, so the picture keeps its outline
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (!p.cells[y * p.w + x]) continue;
          const px = Math.round(ox + x * k) + 0.5;
          const py = Math.round(oy + y * k) + 0.5;
          ctx.rect(px, py, Math.round(ox + (x + 1) * k) - Math.round(ox + x * k), Math.round(oy + (y + 1) * k) - Math.round(oy + y * k));
        }
      }
      ctx.stroke();
    }

    if (!this.finished && k >= NUMBER_MIN) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const size = Math.min(22, k * 0.52);
      for (let pass = 0; pass < 2; pass++) {
        // the colour in hand is written heavier, in one go, to change the font only twice
        ctx.font = `${pass ? 'bold ' : ''}${size}px system-ui, sans-serif`;
        ctx.fillStyle = pass ? `rgb(${INK})` : `rgba(${INK}, 0.6)`;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = y * p.w + x;
            const n = p.cells[i];
            if (!n || (n === this.colour) !== !!pass || isFilled(pr, i)) continue;
            ctx.fillText(String(n), ox + (x + 0.5) * k, oy + (y + 0.54) * k);
          }
        }
      }
    }

    if (this.wrong) {
      const t = (now - this.wrong.t0) / 320;
      if (t >= 1) this.wrong = null;
      else {
        const i = this.wrong.cell;
        ctx.fillStyle = `rgba(255, 93, 115, ${0.7 * (1 - t)})`;
        ctx.fillRect(ox + (i % p.w) * k, oy + Math.floor(i / p.w) * k, k, k);
        again = true;
      }
    }

    if (this.pulse) {
      const t = (now - this.pulse.t0) / 1800;
      if (t >= 1 || isFilled(pr, this.pulse.cell)) this.pulse = null;
      else {
        const i = this.pulse.cell;
        const cx = ox + ((i % p.w) + 0.5) * k;
        const cy = oy + (Math.floor(i / p.w) + 0.5) * k;
        const beat = reducedMotion() ? 0.5 : (t * 3) % 1;
        const hex = p.palette[p.cells[i] - 1];
        ctx.lineWidth = 4;
        ctx.strokeStyle = `rgba(${INK}, ${1 - beat})`;
        ctx.beginPath();
        ctx.arc(cx, cy, k * 0.7 + beat * Math.max(18, k), 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.strokeStyle = lightness(hex) > 0.85 ? '#ffd23f' : hex;
        ctx.strokeRect(cx - k / 2, cy - k / 2, k, k);
        again = true;
      }
    }

    if (again) this.redraw();
  }
}
