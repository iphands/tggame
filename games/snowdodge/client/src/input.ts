/**
 * The controls: a thumb stick to run, a finger (or the mouse) on the other team's court to wind up
 * and throw, and keys. Everything on the screen is turned (`play.ts` turns the court so your own
 * team is at the bottom of a phone), so this reads the screen and hands back the world.
 *
 * - A touch on your own ground is the stick: it appears under the thumb and runs the way it
 *   points; letting go stops. WASD and the arrows run too.
 * - A touch on the other team's court winds up a throw (if you hold a snowball), follows the
 *   finger, and throws where it lifts. A mouse does the same from anywhere.
 * - Space plants your feet to catch; Shift dives. The play screen has buttons for both.
 *
 * The thumb stick's maths is Hilder Beast's, by way of Shove.
 */
import { h } from '@tggame/base/client/dom';

/** How far the thumb travels for a full push, in CSS pixels. */
const STICK_R = 46;
/** A stick this close to rest counts as let go. */
const DEAD = 0.18;

/** Screen directions for the keys: right and down are positive. */
const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export type InputHooks = {
  /** A point on the screen (CSS pixels from the element's corner) in the world. */
  toWorld(sx: number, sy: number): { x: number; y: number };
  /** A direction on the screen in the world (the court may be turned). */
  turn(dx: number, dy: number): { x: number; y: number };
  /** Does a finger landing on this point of the world mean a throw? (The other team's court.) */
  throwsFrom(x: number, y: number): boolean;
  /** Can we wind up now (holding a snowball, in a round)? */
  canWind(): boolean;
  wind(): void;
  throwAt(x: number, y: number): void;
  dive(): void;
  catchNow(): void;
  /** The stick changed: push it now, from the handler, not at the next frame. */
  moved(): void;
};

export function createInput(el: HTMLElement, hooks: InputHooks) {
  const keys = new Set<string>();
  const knob = h('i');
  const base = h('div', { class: 'stick', hidden: true }, knob);
  el.append(base);
  let stickId = -1;
  let ox = 0;
  let oy = 0;
  let sx = 0;
  let sy = 0;
  /** The pointer winding up a throw, and where it is on the screen. */
  let throwId = -1;
  let tx = 0;
  let ty = 0;

  const local = (ev: PointerEvent): { x: number; y: number } => {
    const box = el.getBoundingClientRect();
    return { x: ev.clientX - box.left, y: ev.clientY - box.top };
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target instanceof HTMLInputElement) return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      if (!ev.repeat) hooks.catchNow();
      return;
    }
    if (ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') {
      ev.preventDefault();
      if (!ev.repeat) hooks.dive();
      return;
    }
    if (!MOVE[ev.code]) return;
    ev.preventDefault();
    if (keys.has(ev.code)) return;
    keys.add(ev.code);
    hooks.moved();
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    if (keys.delete(ev.code)) hooks.moved();
  };
  /** Let go of everything: keys, the stick and a throw being wound (it is not thrown). */
  const letGo = (): void => {
    keys.clear();
    stickId = -1;
    throwId = -1;
    sx = sy = 0;
    base.hidden = true;
    hooks.moved();
  };

  const onDown = (ev: PointerEvent): void => {
    const p = local(ev);
    const w = hooks.toWorld(p.x, p.y);
    const mouse = ev.pointerType === 'mouse';
    if (throwId === -1 && (mouse ? ev.button === 0 : hooks.throwsFrom(w.x, w.y))) {
      if (!hooks.canWind()) return;
      throwId = ev.pointerId;
      tx = p.x;
      ty = p.y;
      hooks.wind();
      el.setPointerCapture?.(ev.pointerId);
      return;
    }
    if (mouse || stickId !== -1) return;
    stickId = ev.pointerId;
    ox = p.x;
    oy = p.y;
    sx = sy = 0;
    base.hidden = false;
    base.style.left = `${ox}px`;
    base.style.top = `${oy}px`;
    knob.style.translate = '0 0';
    el.setPointerCapture?.(ev.pointerId);
  };
  const onMove = (ev: PointerEvent): void => {
    if (ev.pointerId === throwId) {
      const p = local(ev);
      tx = p.x;
      ty = p.y;
      return;
    }
    if (ev.pointerId !== stickId) return;
    const p = local(ev);
    const dx = (p.x - ox) / STICK_R;
    const dy = (p.y - oy) / STICK_R;
    const d = Math.hypot(dx, dy) || 1;
    const k = d > 1 ? 1 / d : 1; // cut to length one, the way the stick means it
    sx = dx * k;
    sy = dy * k;
    knob.style.translate = `${sx * STICK_R}px ${sy * STICK_R}px`;
    hooks.moved();
  };
  const onUp = (ev: PointerEvent): void => {
    if (ev.pointerId === throwId) {
      throwId = -1;
      if (ev.type === 'pointercancel') return;
      const p = local(ev);
      const w = hooks.toWorld(p.x, p.y);
      hooks.throwAt(w.x, w.y);
      return;
    }
    if (ev.pointerId !== stickId) return;
    stickId = -1;
    sx = sy = 0;
    base.hidden = true;
    hooks.moved();
  };
  const noMenu = (ev: Event): void => ev.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', letGo);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('contextmenu', noMenu);

  return {
    /** The stick, in the world: keys first, then the thumb. Length 0 to 1. */
    stick(): { x: number; y: number } {
      let x = 0;
      let y = 0;
      for (const code of keys) {
        const m = MOVE[code];
        if (m) {
          x += m[0];
          y += m[1];
        }
      }
      if (x !== 0 || y !== 0) {
        const d = Math.hypot(x, y);
        return hooks.turn(x / d, y / d);
      }
      if (Math.hypot(sx, sy) > DEAD) return hooks.turn(sx, sy);
      return { x: 0, y: 0 };
    },
    /** Where a throw being wound up would go, in the world; null when none is. */
    aim(): { x: number; y: number } | null {
      return throwId === -1 ? null : hooks.toWorld(tx, ty);
    },
    /** Forget a throw being wound up (the ball was lost meanwhile). */
    dropAim(): void {
      throwId = -1;
    },
    /** Let go of whatever is held (a hidden tab, a lost focus, a new round). */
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
      el.removeEventListener('contextmenu', noMenu);
    },
  };
}
