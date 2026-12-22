/** The pen tools beside a drawing pad: colours, eraser, nibs, the bucket, undo, redo, clear. */
import { h } from '../../client/dom.js';
import { ERASER, INK } from './kit.js';

/** What the tools read and set on a game's pad. */
export type ToolPad = {
  color: number;
  nib: number;
  erasing: boolean;
  /** Bucket mode: a tap floods with the current colour instead of starting a line. */
  filling: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  undo(): void;
  redo(): void;
  clear(): void;
};

/**
 * Builds the buttons; the game lays them out (with its own, such as Done or Pass) and calls
 * `sync` whenever the pad changes.
 */
export function penTools(pad: ToolPad) {
  const swatches = INK.map((color, i) =>
    h('button', { class: 'swatch', type: 'button', style: `--c:${color}`, 'aria-label': `Colour ${i + 1}`, onclick: () => choose(i) }),
  );
  const eraser = h('button', { class: 'swatch eraser', type: 'button', title: 'Eraser', 'aria-label': 'Eraser', onclick: () => choose(ERASER) }, '⌫');
  const nibs = [0, 1, 2].map((n) =>
    h('button', { class: 'tool nib', type: 'button', 'aria-label': `Nib ${n + 1}`, onclick: () => ((pad.nib = n), (pad.filling = false), sync()) }, h('i', { style: `--s:${6 + n * 7}px` })),
  );
  const bucket = h('button', { class: 'tool bucket', type: 'button', title: 'Fill bucket', 'aria-label': 'Fill bucket', onclick: () => ((pad.filling = !pad.filling), (pad.erasing = false), sync()) });
  bucket.innerHTML =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5 12 5l7 7-6.5 6.5a2 2 0 0 1-2.8 0L4.5 13.3a.6.6 0 0 1 0-.8z"/><path d="M9.5 2.5 13 6"/><path d="M5 12.5h14"/><path d="M20.5 16c1 1.5 1.5 2.4 1.5 3.2a1.5 1.5 0 0 1-3 0c0-.8.5-1.7 1.5-3.2z" fill="currentColor"/></svg>';
  const undo = h('button', { class: 'tool', type: 'button', title: 'Undo', 'aria-label': 'Undo', onclick: () => pad.undo() }, '↶');
  const redo = h('button', { class: 'tool', type: 'button', title: 'Redo', 'aria-label': 'Redo', onclick: () => pad.redo() }, '↷');
  let armed = 0;
  const clear = h(
    'button',
    {
      class: 'tool danger',
      type: 'button',
      title: 'Clear the page',
      'aria-label': 'Clear the page',
      onclick: () => {
        // two taps to wipe: the first one arms it
        if (Date.now() - armed < 2500) {
          pad.clear();
          armed = 0;
          clear.textContent = '🗑';
        } else {
          armed = Date.now();
          clear.textContent = 'Sure?';
          setTimeout(() => armed && Date.now() - armed >= 2400 && ((clear.textContent = '🗑'), (armed = 0)), 2500);
        }
      },
    },
    '🗑',
  );

  function choose(c: number): void {
    pad.erasing = c === ERASER;
    if (c === ERASER) pad.filling = false;
    else pad.color = c;
    sync();
  }

  /** Show which tool is in hand and which buttons can do anything. */
  function sync(): void {
    swatches.forEach((el, i) => el.classList.toggle('on', !pad.erasing && pad.color === i));
    eraser.classList.toggle('on', pad.erasing);
    nibs.forEach((el, i) => el.classList.toggle('on', pad.nib === i && !pad.filling));
    bucket.classList.toggle('on', pad.filling);
    undo.disabled = !pad.canUndo;
    redo.disabled = !pad.canRedo;
    clear.disabled = !pad.canUndo;
  }

  /** What everyone starts a drawing with: the pen, in black, with the middle nib. */
  function reset(): void {
    pad.color = 0;
    pad.nib = 1;
    pad.erasing = false;
    pad.filling = false;
    sync();
  }

  return { swatches, eraser, nibs, bucket, undo, redo, clear, sync, reset };
}
