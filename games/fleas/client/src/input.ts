/**
 * The controls: a thumb stick, or keys, and two buttons. What the buttons do is the play screen's
 * business: here there is a main one, which can be held (Space, or the big button), and a second
 * one (Shift or E, or the small button).
 *
 * The thumb stick appears under the thumb, anywhere on the picture. Its maths is Hilder Beast's.
 */
import { h } from '@tggame/base/client/dom';

/** How far the thumb travels for a full push, in CSS pixels. */
const STICK_R = 46;
/** A stick this close to rest counts as let go. */
const DEAD = 0.18;

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const SECOND = new Set(['ShiftLeft', 'ShiftRight', 'KeyE']);

export type InputHooks = {
  /** The stick changed, or the main button was pressed or let go: send it now, from the handler, not at the next frame. */
  moved(): void;
  main(down: boolean): void;
  second(): void;
};

export function createInput(el: HTMLElement, mainBtn: HTMLElement, secondBtn: HTMLElement, hooks: InputHooks) {
  const keys = new Set<string>();
  const knob = h('i');
  const base = h('div', { class: 'stick', hidden: true }, knob);
  el.append(base);
  let stickId = -1;
  let ox = 0;
  let oy = 0;
  let sx = 0;
  let sy = 0;
  /** What holds the main button down: a key, or a pointer. */
  const holding = new Set<string>();

  const hold = (who: string, on: boolean): void => {
    const was = holding.size > 0;
    if (on) holding.add(who);
    else holding.delete(who);
    mainBtn.classList.toggle('held', holding.size > 0);
    if (was !== holding.size > 0) hooks.main(!was);
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target instanceof HTMLInputElement) return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      if (!ev.repeat) hold('key', true);
    } else if (SECOND.has(ev.code)) {
      ev.preventDefault();
      if (!ev.repeat) hooks.second();
    } else if (MOVE[ev.code]) {
      ev.preventDefault();
      if (keys.has(ev.code)) return;
      keys.add(ev.code);
      hooks.moved();
    }
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space') hold('key', false);
    if (keys.delete(ev.code)) hooks.moved();
  };
  /** Let go of everything (a hidden tab, a lost focus). */
  const letGo = (): void => {
    keys.clear();
    stickId = -1;
    sx = sy = 0;
    base.hidden = true;
    for (const who of [...holding]) hold(who, false);
    hooks.moved();
  };

  // the buttons are pressed, not clicked, and a press on one must not start the stick
  const onMain = (ev: PointerEvent): void => {
    ev.stopPropagation();
    ev.preventDefault();
    mainBtn.setPointerCapture?.(ev.pointerId);
    hold(`p${ev.pointerId}`, true);
  };
  const offMain = (ev: PointerEvent): void => hold(`p${ev.pointerId}`, false);
  const onSecond = (ev: PointerEvent): void => {
    ev.stopPropagation();
    ev.preventDefault();
    hooks.second();
  };

  const onDown = (ev: PointerEvent): void => {
    if (stickId !== -1 || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const box = el.getBoundingClientRect();
    stickId = ev.pointerId;
    ox = ev.clientX;
    oy = ev.clientY;
    sx = sy = 0;
    base.hidden = false;
    base.style.left = `${ox - box.left}px`;
    base.style.top = `${oy - box.top}px`;
    knob.style.translate = '0 0';
    el.setPointerCapture?.(ev.pointerId);
  };
  const onMove = (ev: PointerEvent): void => {
    if (ev.pointerId !== stickId) return;
    const dx = (ev.clientX - ox) / STICK_R;
    const dy = (ev.clientY - oy) / STICK_R;
    const k = 1 / Math.max(1, Math.hypot(dx, dy));
    sx = dx * k;
    sy = dy * k;
    knob.style.translate = `${sx * STICK_R}px ${sy * STICK_R}px`;
    hooks.moved();
  };
  const onUp = (ev: PointerEvent): void => {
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
  mainBtn.addEventListener('pointerdown', onMain);
  mainBtn.addEventListener('pointerup', offMain);
  mainBtn.addEventListener('pointercancel', offMain);
  secondBtn.addEventListener('pointerdown', onSecond);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('contextmenu', noMenu);

  return {
    /** The stick, as it points on the screen: keys first, then the thumb. Length 0 to 1. */
    stick(): { x: number; y: number } {
      let x = 0;
      let y = 0;
      for (const code of keys) {
        x += MOVE[code][0];
        y += MOVE[code][1];
      }
      if (x !== 0 || y !== 0) {
        const d = Math.hypot(x, y);
        return { x: x / d, y: y / d };
      }
      return Math.hypot(sx, sy) > DEAD ? { x: sx, y: sy } : { x: 0, y: 0 };
    },
    /** Is the main button down? */
    held: (): boolean => holding.size > 0,
    release: letGo,
    destroy(): void {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
    },
  };
}
