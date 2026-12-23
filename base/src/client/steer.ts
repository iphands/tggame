/**
 * Steering for the games whose body answers an aim point: a finger gets a thumb stick, which appears
 * under it wherever it lands and sends the body the way it points; arrow keys and WASD push it
 * along; a mouse points at where it should go. Letting go of the stick or the keys stops the body.
 * What the steering is *of* (a body, a hole) is the game's word; the aim maths is everyone's.
 *
 * A game that wants only the direction (a platformer: left, right, down) reads `stick()`, and gives
 * `changed` to hear of it from the event itself, not at the next frame.
 *
 * The stick is drawn by `css/party-canvas.css` (`.stick`).
 */
import { h } from './dom.js';

/** How far the thumb travels for a full push, in CSS pixels. */
const STICK_R = 46;
/** A stick this close to rest counts as let go. */
const DEAD = 0.18;

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

/** The camera the mouse is read through: where the view centres, its scale, its size in pixels. */
export type SteerView = { x: number; y: number; scale: number; cw: number; ch: number };
type Point = { x: number; y: number };

export function createSteer(el: HTMLElement, opts: { leash: number; /** The keys or the stick have changed. */ changed?: () => void }) {
  const { leash, changed } = opts;
  const keys = new Set<string>();
  const knob = h('i');
  const base = h('div', { class: 'stick', hidden: true }, knob);
  el.append(base);
  /** The finger on the stick, and where it landed, in pixels from the element's corner. */
  let stickId: number | null = null;
  let ox = 0;
  let oy = 0;
  /** Which way the stick is pushed, and how far: never longer than 1. */
  let sx = 0;
  let sy = 0;
  /** Last mouse position, in pixels from the element's corner, or null with none. */
  let mouse: Point | null = null;

  const local = (ev: PointerEvent): Point => {
    const box = el.getBoundingClientRect();
    return { x: ev.clientX - box.left, y: ev.clientY - box.top };
  };
  const dropStick = (): void => {
    stickId = null;
    sx = sy = 0;
    base.hidden = true;
  };
  const letGo = (): void => {
    keys.clear();
    mouse = null;
    dropStick();
    changed?.();
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target instanceof HTMLInputElement) return;
    if (!MOVE[ev.code] || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    ev.preventDefault();
    if (keys.has(ev.code)) return;
    keys.add(ev.code);
    changed?.();
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    if (keys.delete(ev.code)) changed?.();
  };
  const onDown = (ev: PointerEvent): void => {
    if (stickId !== null || ev.pointerType === 'mouse') return;
    stickId = ev.pointerId;
    const p = local(ev);
    ox = p.x;
    oy = p.y;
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
      mouse = local(ev);
      return;
    }
    if (ev.pointerId !== stickId) return;
    const p = local(ev);
    const dx = (p.x - ox) / STICK_R;
    const dy = (p.y - oy) / STICK_R;
    const long = Math.max(1, Math.hypot(dx, dy));
    sx = dx / long;
    sy = dy / long;
    knob.style.translate = `${sx * STICK_R}px ${sy * STICK_R}px`;
    changed?.();
  };
  const onUp = (ev: PointerEvent): void => {
    if (ev.pointerId !== stickId) return;
    dropStick();
    changed?.();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', letGo);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);

  /** Which way the keys push, or else the stick (nowhere while it is as good as let go). */
  const pushed = (): Point => {
    let x = 0;
    let y = 0;
    for (const code of keys) {
      x += MOVE[code][0];
      y += MOVE[code][1];
    }
    if (x === 0 && y === 0 && Math.hypot(sx, sy) > DEAD) return { x: sx, y: sy };
    return { x, y };
  };

  /** The point `leash` away from `pos` in this direction, however long the direction is. */
  const toward = (pos: Point, dx: number, dy: number): Point => {
    const d = Math.hypot(dx, dy) || 1;
    return { x: pos.x + (dx / d) * leash, y: pos.y + (dy / d) * leash };
  };

  return {
    /** Where the thing at `pos` should head, given what the player is doing. Call once a frame. */
    aim(pos: Point, view: SteerView): Point {
      const { x, y } = pushed();
      if (x !== 0 || y !== 0) return toward(pos, x, y);
      if (mouse) {
        // a mouse points at a place; never let it run far ahead of what is steered
        const ax = view.x + (mouse.x - view.cw / 2) / view.scale;
        const ay = view.y + (mouse.y - view.ch / 2) / view.scale;
        if (Math.hypot(ax - pos.x, ay - pos.y) > leash) return toward(pos, ax - pos.x, ay - pos.y);
        return { x: ax, y: ay };
      }
      // let go: head nowhere
      return { x: pos.x, y: pos.y };
    },
    /** Which way it is pushed, `y` down: the keys as -1, 0 or 1 each way, the stick no longer than 1. */
    stick: pushed,
    /**
     * How hard the stick is pushed, 0 to 1 from the edge of its rest to its rim; null while something
     * else steers (keys, a mouse, nothing). For a game whose body goes slower on a gentle push.
     */
    push(): number | null {
      const long = Math.hypot(sx, sy);
      if (keys.size || long <= DEAD) return null;
      return Math.min(1, (long - DEAD) / (1 - DEAD));
    },
    /** Drop the stick and start again (after what is steered was moved for us). */
    reset: dropStick,
    /** Let go of whatever is held (a hidden tab, a lost focus). */
    release: letGo,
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
