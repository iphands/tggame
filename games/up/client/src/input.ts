/**
 * The controls. Keys: the arrows or A and D to run, Space, W or the up arrow to jump, S or the
 * down arrow to drop. Thumbs: a pad to run on (slide across it to turn round, pull down to drop)
 * and a button to jump. Everything acts on the press, from the event's own handler.
 */
import { bitsOf } from '../../shared/src/sim';

const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const JUMP = new Set(['Space', 'KeyW', 'ArrowUp']);
const DOWN = new Set(['KeyS', 'ArrowDown']);
/** How far the thumb goes to choose a side, and to pull down, in CSS pixels. */
const SIDE = 10;
const PULL = 44;

export type InputHooks = { /** What is held has changed. */ changed(): void; drop(): void };

export function createInput(pad: HTMLElement, jumpBtn: HTMLElement, hooks: InputHooks) {
  const keys = new Set<string>();
  const [leftMark, , rightMark] = [...pad.children] as HTMLElement[];
  let padId = -1;
  let downY = 0;
  let pulled = false;
  let side = 0;
  const jumpers = new Set<number>();
  const any = (of: Set<string>): boolean => [...of].some((k) => keys.has(k));

  function steer(to: number): void {
    if (to === side) return;
    side = to;
    leftMark.classList.toggle('on', side < 0);
    rightMark.classList.toggle('on', side > 0);
    hooks.changed();
  }

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target instanceof HTMLInputElement || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (DOWN.has(ev.code)) {
      ev.preventDefault();
      if (!ev.repeat) hooks.drop();
    } else if (LEFT.has(ev.code) || RIGHT.has(ev.code) || JUMP.has(ev.code)) {
      ev.preventDefault();
      if (keys.has(ev.code)) return;
      keys.add(ev.code);
      hooks.changed();
    }
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    if (keys.delete(ev.code)) hooks.changed();
  };
  /** Let go of everything (a hidden tab, a lost focus). */
  const release = (): void => {
    keys.clear();
    jumpers.clear();
    jumpBtn.classList.remove('held');
    padId = -1;
    side = 0;
    leftMark.classList.remove('on');
    rightMark.classList.remove('on');
    hooks.changed();
  };

  const onPad = (ev: PointerEvent): void => {
    ev.preventDefault();
    if (ev.type === 'pointerdown') {
      if (padId !== -1) return;
      padId = ev.pointerId;
      pad.setPointerCapture?.(padId);
      downY = ev.clientY;
      pulled = false;
    }
    if (ev.pointerId !== padId) return;
    const box = pad.getBoundingClientRect();
    const dx = ev.clientX - (box.left + box.width / 2);
    if (Math.abs(dx) > SIDE) steer(Math.sign(dx));
    const dy = ev.clientY - downY;
    if (!pulled && dy > PULL) {
      pulled = true;
      hooks.drop();
    } else if (pulled && dy < PULL / 2) pulled = false;
  };
  const offPad = (ev: PointerEvent): void => {
    if (ev.pointerId !== padId) return;
    padId = -1;
    steer(0);
  };
  const onJump = (ev: PointerEvent): void => {
    ev.preventDefault();
    jumpBtn.setPointerCapture?.(ev.pointerId);
    jumpers.add(ev.pointerId);
    jumpBtn.classList.add('held');
    hooks.changed();
  };
  const offJump = (ev: PointerEvent): void => {
    if (!jumpers.delete(ev.pointerId) || jumpers.size) return;
    jumpBtn.classList.remove('held');
    hooks.changed();
  };
  const noMenu = (ev: Event): void => ev.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', release);
  for (const type of ['pointerdown', 'pointermove'] as const) pad.addEventListener(type, onPad);
  for (const type of ['pointerup', 'pointercancel'] as const) {
    pad.addEventListener(type, offPad);
    jumpBtn.addEventListener(type, offJump);
  }
  jumpBtn.addEventListener('pointerdown', onJump);
  pad.addEventListener('contextmenu', noMenu);
  jumpBtn.addEventListener('contextmenu', noMenu);

  return {
    /** What is held, in the bits a command carries. */
    bits: (): number => bitsOf({ left: any(LEFT) !== any(RIGHT) ? any(LEFT) : side < 0, right: any(LEFT) !== any(RIGHT) ? any(RIGHT) : side > 0, jump: any(JUMP) || jumpers.size > 0 }),
    release,
    destroy(): void {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
    },
  };
}
