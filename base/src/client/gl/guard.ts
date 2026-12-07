/**
 * A play screen drawn by the GPU, and what it does when the GPU lets it down. There is no other
 * drawing to change to: while the context is away nothing is drawn (the stage makes everything
 * again when it comes back); once it has been away too long, or a draw has thrown, the screen
 * says so over the picture. A throw is reported once a page, and this page draws no more.
 *
 * And the screen a game shows in place of its play screen where there is no WebGL at all.
 */
import { h } from '../dom.js';
import { reportThrow } from '../errors.js';

/** What a game's renderer is, as far as this file cares. */
export type Drawing<S> = {
  /** The canvas it draws on. The play screen sizes it. */
  readonly canvas: HTMLCanvasElement;
  draw(scene: S): void;
  /** False while its context has been gone too long to wait for. */
  alive(): boolean;
};

/** The words on a screen with no WebGL to draw the game with. */
export const NO_GL = 'This screen has no WebGL, so it cannot show the game. Try another browser, or turn on its graphics acceleration.';
const GONE = 'This screen lost its graphics. Reload the page to carry on.';

/** A draw threw on this page: none is tried again. */
let broke = false;

/** A notice laid over the play screen, hidden until wanted. */
function notice(text: string): HTMLElement {
  return h('p', { class: 'gl-notice', hidden: true }, text);
}

/** Draw `d` on `screen` (the play screen's element, which the notice is put in) through the returned function, each frame. */
export function guardDrawing<S>(d: Drawing<S>, screen: HTMLElement): (scene: S) => void {
  const gone = notice(GONE);
  screen.append(gone);
  return (scene) => {
    const ok = !broke && d.alive();
    if (gone.hidden !== ok) gone.hidden = ok;
    if (!ok) return;
    try {
      d.draw(scene);
    } catch (e) {
      broke = true;
      reportThrow(e, 'gl');
      gone.hidden = false;
    }
  };
}

/** The play screen of a page with no WebGL: the words, and nothing else. */
export function noGlScreen(): { el: HTMLElement; update(): void } {
  const words = notice(NO_GL);
  words.hidden = false;
  return { el: h('section', { class: 'screen play no-gl' }, words), update() {} };
}
