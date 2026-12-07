/**
 * Should this screen draw its game with WebGL? `?gl=1` on the end of the address turns it on and
 * `?gl=0` off, and either is remembered in the browser under `<prefix>-gl` until the other is
 * said. A game with two renderers asks this once when it makes its picture; where WebGL turns
 * out not to be there, it draws in 2D whatever this says.
 *
 * `?gl=force` is on too, and takes WebGL even from a browser that would draw it in software
 * (`createGl`'s `anyGpu`): for a headless test browser, which has no GPU. That part is not remembered.
 */
import { getItem, setItem } from '../storage.js';

export function glPref(prefix: string) {
  const key = `${prefix}-gl`;
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('gl');
  if (asked !== null) setItem(key, asked === '0' ? null : '1');
  let on = asked !== null ? asked !== '0' : getItem(key) === '1';
  return {
    on: (): boolean => on,
    /** Take any WebGL at all, software included. */
    force: asked === 'force',
    set(next: boolean): void {
      on = next;
      setItem(key, next ? '1' : null);
    },
  };
}
