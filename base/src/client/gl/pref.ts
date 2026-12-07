/**
 * Should this screen draw its game with WebGL? A game with two renderers asks this once when it
 * makes its picture; where WebGL turns out not to be there, it draws in 2D whatever this says.
 *
 * `byDefault` is the answer for a screen that has never said. `?gl=1` on the end of the address
 * turns it on and `?gl=0` off, and so does the lobby's switch (`set`); either is remembered in the
 * browser under `<prefix>-gl`, as `1` or `0`, until the other is said.
 *
 * `?gl=force` is on too, and takes WebGL even from a browser that would draw it in software
 * (`createGl`'s `anyGpu`): for a headless test browser, which has no GPU. That part is not remembered.
 */
import { getItem, setItem } from '../storage.js';

/** What is remembered, and what was asked for in the address (null: nothing), as an answer. Pure, for the tests. */
export function glAnswer(kept: string | null, asked: string | null, byDefault: boolean): boolean {
  if (asked !== null) return asked !== '0';
  return kept === '1' ? true : kept === '0' ? false : byDefault;
}

export function glPref(prefix: string, byDefault = false) {
  const key = `${prefix}-gl`;
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('gl');
  if (asked !== null) setItem(key, asked === '0' ? '0' : '1');
  let on = glAnswer(getItem(key), asked, byDefault);
  return {
    on: (): boolean => on,
    /** Take any WebGL at all, software included. */
    force: asked === 'force',
    set(next: boolean): void {
      on = next;
      setItem(key, next ? '1' : '0');
    },
  };
}
