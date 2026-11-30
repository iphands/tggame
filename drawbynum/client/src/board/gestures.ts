/**
 * Fingers on the board. One finger that starts on a cell it may colour paints, and goes on
 * painting as it drags; one finger anywhere else moves the picture; two fingers move and zoom
 * it, keeping the point between them under them. A wheel zooms about the cursor.
 */
import { zoomAbout, type View } from '../../../shared/src/camera';

export interface GestureHost {
  view(): View;
  /** The host clamps what it is given. */
  setView(v: View): void;
  /** May a stroke starting at this screen point paint? If so it has begun, and this cell is done. */
  startPaint(sx: number, sy: number): boolean;
  /** The stroke has reached this screen point. */
  paintAt(sx: number, sy: number): void;
  endPaint(): void;
  /** A finger went down and came up without moving, and it was not painting. */
  tap(sx: number, sy: number): void;
}

/** A finger may wander this far (screen pixels) and still be a tap. */
const TAP_SLOP = 8;

/** Returns the function that takes the listeners off again. */
export function attachGestures(el: HTMLElement, host: GestureHost): () => void {
  const fingers = new Map<number, { x: number; y: number }>();
  let mode: 'idle' | 'paint' | 'pan' | 'pinch' = 'idle';
  /** Pan: where the finger went down, and whether it has left the tap slop. */
  let downX = 0;
  let downY = 0;
  let moved = false;
  /** Paint: the last point painted, so a fast drag skips no cell. */
  let lastX = 0;
  let lastY = 0;
  /** Pinch: the fingers' distance and midpoint at the last event. */
  let span = 0;
  let midX = 0;
  let midY = 0;

  const at = (e: PointerEvent | WheelEvent): { x: number; y: number } => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function readPinch(): void {
    const [a, b] = [...fingers.values()];
    span = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    midX = (a.x + b.x) / 2;
    midY = (a.y + b.y) / 2;
  }

  /** Paints every cell between the last point and this one. */
  function stroke(x: number, y: number): void {
    const step = Math.max(2, host.view().k / 2);
    const n = Math.ceil(Math.hypot(x - lastX, y - lastY) / step);
    for (let i = 1; i <= n; i++) host.paintAt(lastX + ((x - lastX) * i) / n, lastY + ((y - lastY) * i) / n);
    lastX = x;
    lastY = y;
  }

  function down(e: PointerEvent): void {
    if (fingers.size >= 2) return;
    el.setPointerCapture(e.pointerId);
    const p = at(e);
    fingers.set(e.pointerId, p);
    if (fingers.size === 2) {
      // a second finger ends a stroke; what it painted stays
      if (mode === 'paint') host.endPaint();
      mode = 'pinch';
      readPinch();
      return;
    }
    if (e.button === 0 && host.startPaint(p.x, p.y)) {
      mode = 'paint';
      lastX = p.x;
      lastY = p.y;
      return;
    }
    mode = 'pan';
    downX = p.x;
    downY = p.y;
    moved = false;
  }

  function move(e: PointerEvent): void {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (mode === 'paint') {
      // a phone reports several positions per frame; use them all
      for (const c of e.getCoalescedEvents?.() ?? []) {
        const q = at(c);
        stroke(q.x, q.y);
      }
      const p = at(e);
      stroke(p.x, p.y);
      f.x = p.x;
      f.y = p.y;
      return;
    }
    const p = at(e);
    if (mode === 'pan') {
      if (!moved && Math.hypot(p.x - downX, p.y - downY) > TAP_SLOP) moved = true;
      if (moved) {
        const v = host.view();
        host.setView({ k: v.k, x: v.x - (p.x - f.x) / v.k, y: v.y - (p.y - f.y) / v.k });
      }
      f.x = p.x;
      f.y = p.y;
      return;
    }
    if (mode !== 'pinch') return;
    f.x = p.x;
    f.y = p.y;
    const oldSpan = span;
    const oldX = midX;
    const oldY = midY;
    readPinch();
    const v = host.view();
    // the picture point that was between the fingers stays between them
    const z = zoomAbout(v, oldX, oldY, (v.k * span) / oldSpan);
    host.setView({ k: z.k, x: z.x - (midX - oldX) / z.k, y: z.y - (midY - oldY) / z.k });
  }

  function up(e: PointerEvent): void {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    fingers.delete(e.pointerId);
    if (mode === 'paint') host.endPaint();
    else if (mode === 'pan' && !moved && e.type === 'pointerup') host.tap(f.x, f.y);
    if (mode === 'pinch' && fingers.size === 1) {
      // one finger left: it carries on moving the picture, and lifting it is not a tap
      mode = 'pan';
      moved = true;
      return;
    }
    mode = 'idle';
  }

  function wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = at(e);
    const v = host.view();
    // a trackpad pinch arrives as a wheel with ctrl held, in much smaller steps
    const k = v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018));
    host.setView(zoomAbout(v, p.x, p.y, k));
  }

  const noMenu = (e: Event): void => e.preventDefault();
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', wheel, { passive: false });
  el.addEventListener('contextmenu', noMenu);
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    el.removeEventListener('wheel', wheel);
    el.removeEventListener('contextmenu', noMenu);
  };
}
