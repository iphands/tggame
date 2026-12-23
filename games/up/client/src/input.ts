/**
 * The controls. Running and dropping are base's joystick (`client/steer.ts`): it appears under the
 * thumb wherever that lands, sideways to run and down to drop; the arrows or WASD do the same. Jump
 * is Space, W or up, or the big button; the paw is E, X, Shift or a click, or the other button.
 * Everything acts on the press, from the event's own handler.
 */
import { createSteer } from '@tggame/base/client/steer';
import { bitsOf } from '../../shared/src/sim';

const JUMP = new Set(['Space', 'KeyW', 'ArrowUp']);
const PAW = new Set(['KeyE', 'KeyX', 'KeyF', 'ShiftLeft', 'ShiftRight', 'Enter']);
/** This far over is running; this far down is dropping, and it is over once it is back up here. */
const SIDE = 0.34;
const DOWN = 0.78;
const UP_AGAIN = 0.45;

export type InputHooks = { /** What is held has changed. */ changed(): void; drop(): void; paw(): void };

export function createInput(el: HTMLElement, jumpBtn: HTMLElement, pawBtn: HTMLElement, hooks: InputHooks) {
  const jumping = new Set<string>();
  let dropped = false;

  const steer = createSteer(el, {
    leash: 1,
    changed() {
      const { y } = steer.stick();
      if (y > DOWN && !dropped) {
        dropped = true;
        hooks.drop();
      } else if (y < UP_AGAIN) dropped = false;
      hooks.changed();
    },
  });

  const hold = (who: string, on: boolean): void => {
    const was = jumping.size;
    if (on) jumping.add(who);
    else jumping.delete(who);
    jumpBtn.classList.toggle('held', jumping.size > 0);
    if (was !== jumping.size) hooks.changed();
  };
  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target instanceof HTMLInputElement || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (PAW.has(ev.code)) {
      ev.preventDefault();
      if (!ev.repeat) hooks.paw();
    } else if (JUMP.has(ev.code)) {
      ev.preventDefault();
      hold(ev.code, true);
    }
  };
  const onKeyUp = (ev: KeyboardEvent): void => hold(ev.code, false);
  const letGo = (): void => {
    jumping.clear();
    dropped = false;
    jumpBtn.classList.remove('held');
    hooks.changed();
  };
  /** Let go of everything (a hidden tab, a lost focus). */
  const release = (): void => {
    steer.release();
    letGo();
  };

  // the buttons are pressed, not clicked, and a press on one must not start the stick
  const onJump = (ev: PointerEvent): void => {
    ev.stopPropagation();
    ev.preventDefault();
    jumpBtn.setPointerCapture?.(ev.pointerId);
    hold(`p${ev.pointerId}`, true);
  };
  const offJump = (ev: PointerEvent): void => hold(`p${ev.pointerId}`, false);
  const onPaw = (ev: PointerEvent): void => {
    ev.stopPropagation();
    ev.preventDefault();
    hooks.paw();
  };
  const onClick = (ev: PointerEvent): void => {
    if (ev.pointerType === 'mouse' && ev.button === 0) hooks.paw();
  };
  const noMenu = (ev: Event): void => ev.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', letGo);
  jumpBtn.addEventListener('pointerdown', onJump);
  jumpBtn.addEventListener('pointerup', offJump);
  jumpBtn.addEventListener('pointercancel', offJump);
  pawBtn.addEventListener('pointerdown', onPaw);
  el.addEventListener('pointerdown', onClick);
  el.addEventListener('contextmenu', noMenu);

  return {
    /** What is held, in the bits a command carries. */
    bits(): number {
      const { x } = steer.stick();
      return bitsOf({ left: x < -SIDE, right: x > SIDE, jump: jumping.size > 0 });
    },
    release,
    destroy(): void {
      steer.destroy();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
    },
  };
}
