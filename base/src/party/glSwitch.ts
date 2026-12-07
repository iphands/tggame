/**
 * The lobby's switch for how this screen draws the game: with the GPU (WebGL) or the 2D way.
 * Nobody else is told, and it holds from the next round. Asking whether the screen can makes the
 * page's context here, in the lobby, and not in the first frame of a round.
 */
import { h } from '../client/dom.js';
import { toast } from '../client/fx.js';

/** `pref` is the game's `glPref`; `can` says whether this screen has WebGL to draw with (`anyGpu`: software too). */
export function glSwitch(pref: { on(): boolean; force: boolean; set(next: boolean): void }, can: (anyGpu: boolean) => boolean, pop: () => void): HTMLButtonElement {
  // (a screen that has said no is not asked until it changes its mind: no context is made for nothing)
  const able = !pref.on() || can(pref.force);
  const btn = h('button', { class: 'btn small', type: 'button', title: 'Draw the game with the graphics chip: smoother, above all on a TV. Only this screen changes.' });
  const show = (): void => {
    btn.textContent = !able ? 'WebGL drawing: not on this screen' : pref.on() ? 'WebGL drawing: on' : 'WebGL drawing: off';
    btn.classList.toggle('primary', able && pref.on());
    btn.disabled = !able;
  };
  btn.addEventListener('click', () => {
    pop();
    const on = !pref.on();
    if (on && !can(pref.force)) toast('This screen has no WebGL to draw with');
    else pref.set(on);
    show();
  });
  show();
  return btn;
}
