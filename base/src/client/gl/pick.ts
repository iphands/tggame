/**
 * A play screen with two drawings: which one draws, and the change to the other when the GPU lets
 * the page down. A game makes its 2D drawing and its WebGL one to the same shape (`Drawing`), asks
 * here for whichever suits, and draws through `draw`; the rest of the screen neither knows nor cares.
 *
 * WebGL draws wherever it was wanted and could be made. It gives way to 2D, on a canvas of its own
 * in the same place on the page, when the context is taken away for good or when a draw throws
 * (reported once; no later round on this page tries WebGL again). The play screen is marked `gl`
 * while the GPU draws it: styles hang on that, and the lag run reads it.
 */
import { reportThrow } from '../errors.js';

export type Drawing<S> = {
  readonly kind: '2d' | 'gl';
  /** The canvas it draws on. The play screen sizes it. */
  readonly canvas: HTMLCanvasElement;
  draw(scene: S): void;
  /** False once it can draw no more (its context was taken and not given back): another must take over. */
  alive(): boolean;
};

/** The GPU's drawing threw on this page: no later round tries it again. */
let broke = false;

/**
 * `wanted`: this screen's preference (`glPref`). `makeGl` gives null where WebGL is not to be had.
 * Put `now.canvas` on the page, call `attach` with the play screen's element once there is one,
 * and read `now` afresh each frame: it changes when the drawing does.
 */
export function pickDrawing<S, R extends Drawing<S>>(wanted: boolean, makeGl: () => R | null, make2d: () => R): { readonly now: R; attach(screen: HTMLElement): void; draw(scene: S): void } {
  let now: R = (wanted && !broke ? makeGl() : null) ?? make2d();
  let screen: HTMLElement | null = null;
  const mark = (): void => void screen?.classList.toggle('gl', now.kind === 'gl');
  /** The 2D drawing takes over the same place on the page, from the next frame. */
  const to2d = (): void => {
    const next = make2d();
    now.canvas.replaceWith(next.canvas);
    now = next;
    mark();
  };
  return {
    get now() {
      return now;
    },
    attach(el) {
      screen = el;
      mark();
    },
    draw(scene) {
      if (now.kind !== 'gl') return now.draw(scene);
      // the GPU was taken away and has not come back: the round goes on, drawn the other way
      if (!now.alive()) return to2d();
      // a GPU whose drawing throws is no use to anybody: say so once, and draw the other way from here on
      try {
        now.draw(scene);
      } catch (e) {
        broke = true;
        reportThrow(e, 'gl');
        to2d();
      }
    },
  };
}
