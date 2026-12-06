/**
 * Keys and a thumb stick, read as one set of controls that answer an aim point.
 *
 * The thumb stick is the one from Hilderbeast: it appears under the thumb wherever it lands and
 * pushes the body the way it points. Letting go stops the body. Arrow keys / WASD push it too, and
 * a mouse still points at where it should go on a desktop. What the stick is *of* — a body that
 * shoves — is Sumo's word; the stick maths is Hilderbeast's.
 */
import { h } from '@tggame/base/client/dom';

/** The camera the mouse is read through: where the view centres, its scale, its size in pixels. */
export type AimView = { x: number; y: number; scale: number; cw: number; ch: number };

/** How far the thumb travels for a full push, in CSS pixels. */
const STICK_R = 46;
/** A stick this close to rest counts as let go. */
const DEAD = 0.18;

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(el: HTMLElement, opts: { leash: number }) {
  const { leash } = opts;
  const keys = new Set<string>();
  const knob = h('i');
  const base = h('div', { class: 'stick', hidden: true }, knob);
  el.append(base);
  let stickId = -1;
  let ox = 0;
  let oy = 0;
  let sx = 0;
  let sy = 0;
  /** Last mouse position, in pixels from the element's corner, or null with none. */
  let mouse: { x: number; y: number } | null = null;

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target instanceof HTMLInputElement) return;
    if (!MOVE[ev.code]) return;
    ev.preventDefault();
    keys.add(ev.code);
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    keys.delete(ev.code);
  };
  /** Let go of everything: keys, the stick and the mouse. */
  const letGo = (): void => {
    keys.clear();
    stickId = -1;
    sx = sy = 0;
    mouse = null;
    base.hidden = true;
  };

  const onDown = (ev: PointerEvent): void => {
    if (stickId !== -1 || ev.pointerType === 'mouse') return;
    stickId = ev.pointerId;
    const box = el.getBoundingClientRect();
    ox = ev.clientX - box.left;
    oy = ev.clientY - box.top;
    sx = sy = 0;
    mouse = null;
    base.hidden = false;
    base.style.left = `${ox}px`;
    base.style.top = `${oy}px`;
    knob.style.translate = '0 0';
    el.setPointerCapture?.(ev.pointerId);
  };
  const onMove = (ev: PointerEvent): void => {
    if (ev.pointerType === 'mouse') {
      const box = el.getBoundingClientRect();
      mouse = { x: ev.clientX - box.left, y: ev.clientY - box.top };
      return;
    }
    if (ev.pointerId !== stickId) return;
    const box = el.getBoundingClientRect();
    const dx = (ev.clientX - box.left - ox) / STICK_R;
    const dy = (ev.clientY - box.top - oy) / STICK_R;
    const d = Math.hypot(dx, dy) || 1;
    const k = d > 1 ? 1 / d : 1; // cut to length one, the way the stick means it
    sx = dx * k;
    sy = dy * k;
    knob.style.translate = `${sx * STICK_R}px ${sy * STICK_R}px`;
  };
  const onUp = (ev: PointerEvent): void => {
    if (ev.pointerId !== stickId) return;
    stickId = -1;
    sx = sy = 0;
    base.hidden = true;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', letGo);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);

  return {
    /** Where the body at `pos` should head, given what the player is doing. Call once a frame. */
    aim(pos: { x: number; y: number }, view: AimView): { x: number; y: number } {
      let x = 0;
      let y = 0;
      for (const code of keys) {
        const m = MOVE[code];
        if (m) {
          x += m[0];
          y += m[1];
        }
      }
      if (x === 0 && y === 0 && Math.hypot(sx, sy) > DEAD) {
        x = sx;
        y = sy;
      }
      if (x !== 0 || y !== 0) {
        const d = Math.hypot(x, y) || 1;
        return { x: pos.x + (x / d) * leash, y: pos.y + (y / d) * leash };
      }
      if (mouse) {
        // a mouse points at a place; never let it run far ahead of the body
        const ax = view.x + (mouse.x - view.cw / 2) / view.scale;
        const ay = view.y + (mouse.y - view.ch / 2) / view.scale;
        const dx = ax - pos.x;
        const dy = ay - pos.y;
        const d = Math.hypot(dx, dy);
        if (d > leash) return { x: pos.x + (dx / d) * leash, y: pos.y + (dy / d) * leash };
        return { x: ax, y: ay };
      }
      // let go: head nowhere, so the body coasts to a stop
      return { x: pos.x, y: pos.y };
    },
    /** Start again from the current position (after it was moved for us). */
    reset(): void {
      stickId = -1;
      sx = sy = 0;
      base.hidden = true;
    },
    /** Let go of whatever is held (a hidden tab, a lost focus). */
    release(): void {
      letGo();
    },
    destroy(): void {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    },
  };
}
