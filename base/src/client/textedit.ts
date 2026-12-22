/**
 * Undo-free text editing for the name field (pure; DOM wiring is in lobby.ts).
 *
 * Native typing leaves an entry on the browser's undo stack. iPadOS then offers
 * "Undo Typing" whenever the device is shaken or three fingers touch the screen,
 * which happens constantly mid-game. Edits applied by script never reach that
 * stack, so we cancel the native edit and apply the same change ourselves.
 */

export interface TextEdit {
  value: string;
  /** Collapsed caret position after the edit. */
  caret: number;
}

/** Splits text into what a reader calls characters. Absent in old browsers (a TV's). */
const graphemes = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null;

/**
 * How many code units one press of delete takes off the end (`back`) or the start of `text`: a
 * whole emoji, however many pieces it is made of, or else one code point, so that a letter
 * typed as base and marks (Thai, Hindi) still loses only its last mark.
 */
function oneStep(text: string, back: boolean): number {
  if (!text) return 0;
  // an emoji is short: a window keeps this cheap, whatever the length of the line
  const near = back ? text.slice(-32) : text.slice(0, 32);
  if (graphemes) {
    const parts = [...graphemes.segment(near)];
    const part = parts[back ? parts.length - 1 : 0].segment;
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(part)) return part.length;
  }
  const points = [...near];
  return points[back ? points.length - 1 : 0].length;
}

/**
 * Apply a `beforeinput` edit to `value` with the selection `[start, end)`.
 * Returns null for input types we leave to the browser (IME composition,
 * Enter, history, drag and drop…).
 */
export function applyTextEdit(
  value: string,
  start: number,
  end: number,
  inputType: string,
  data: string | null,
  maxLength: number,
): TextEdit | null {
  const splice = (from: number, to: number, text: string): TextEdit => ({
    value: value.slice(0, from) + text + value.slice(to),
    caret: from + text.length,
  });
  const collapsed = start === end;

  switch (inputType) {
    case 'insertText':
    case 'insertFromPaste': {
      const room = Math.max(0, maxLength - (value.length - (end - start)));
      // the last cut may land inside an emoji: half of one is no character at all
      const text = (data ?? '').replace(/[\r\n]+/g, ' ').slice(0, room).replace(/[\uD800-\uDBFF]$/, '');
      return splice(start, end, text);
    }
    case 'deleteContentBackward':
      return collapsed ? splice(start - oneStep(value.slice(0, start), true), end, '') : splice(start, end, '');
    case 'deleteContentForward':
      return collapsed ? splice(start, end + oneStep(value.slice(end), false), '') : splice(start, end, '');
    case 'deleteWordBackward': {
      if (!collapsed) return splice(start, end, '');
      const head = value.slice(0, start);
      return splice(head.replace(/\S*\s*$/, '').length, end, '');
    }
    case 'deleteWordForward': {
      if (!collapsed) return splice(start, end, '');
      const eaten = /^\s*\S*/.exec(value.slice(end))![0].length;
      return splice(start, end + eaten, '');
    }
    case 'deleteSoftLineBackward':
    case 'deleteHardLineBackward':
      return collapsed ? splice(0, end, '') : splice(start, end, '');
    case 'deleteSoftLineForward':
    case 'deleteHardLineForward':
      return collapsed ? splice(start, value.length, '') : splice(start, end, '');
    case 'deleteByCut':
      return splice(start, end, '');
    default:
      return null;
  }
}
