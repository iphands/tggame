/**
 * Typing mode: when the on-screen keyboard covers the page, the game reflows into a compact
 * layout — the top bar and the chat log hide, the sheet shrinks, the scores drop below the
 * typing line — so the drawing stays in view while a guess is being typed.
 *
 * The keyboard counts as up while the visible area sits far short of the full window. Engines
 * disagree about what the keyboard does to that: iOS Safari (and Chrome's resizes-visual) only
 * shrink the *visual* viewport and let the layout viewport stay, while some Android setups shrink
 * the layout viewport itself. So the covered height is measured against the tallest the page has
 * seen, which catches either. While the keyboard is up, that visible height is published as
 * `--vv-h` on the root and `styles.css` fits the page to exactly it — which also leaves the
 * document no scroll range, so the browser's pan to reach the field has nowhere to go.
 *
 * The pan is fought from the first moment the field takes focus, though: as the keyboard covers
 * the page the browser scrolls it to drag the field into view, and that scroll is snapped back
 * to the top — for a beat after the focus and for as long as the field keeps it — so the page
 * never lurches down mid-word. The compact layout then has the field in view on its own.
 */

/** A keyboard is at least this tall; browser chrome appearing or a pinch zoom is not. */
const KEYBOARD_MIN = 120;
/** The keyboard animates in over a few hundred ms; the scroll-fight covers that long after a focus. */
const SETTLE_MS = 400;

export function trackKeyboard(input: HTMLInputElement, onToggle: (typing: boolean) => void): () => void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  /** The tallest the viewport has been while nothing was focused — the keyboard's full steal. */
  let fullHeight = window.innerHeight;
  let typing = false;
  /** The scroll-fight: when its frame loop stops snapping back, and whether that loop is running. */
  let settleUntil = 0;
  let settling = false;

  /** The keyboard is up when the visible area is far short of the full window. */
  function keyboardUp(): boolean {
    if (!vv) return window.matchMedia('(pointer: coarse)').matches;
    return fullHeight - Math.min(window.innerHeight, vv.height) > KEYBOARD_MIN;
  }

  /** Publish the visible height, so the page can size itself to fit above the keyboard. */
  function publish(): void {
    if (vv) root.style.setProperty('--vv-h', `${Math.round(Math.min(vv.height, window.innerHeight))}px`);
  }

  /** Back to the top, undoing whatever pan the browser did to reach the field. */
  function unpan(): void {
    if (window.scrollY > 0 || (vv && vv.offsetTop > 0)) window.scrollTo(0, 0);
  }

  /** The browser drags the field into view as the keyboard covers it. For a beat after the focus
      that drag is undone every frame, until the compact layout holds the field in view by itself. */
  function settle(): void {
    settleUntil = performance.now() + SETTLE_MS;
    if (settling) return;
    settling = true;
    const step = (): void => {
      unpan();
      if (document.activeElement !== input || performance.now() >= settleUntil) {
        settling = false;
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function refit(): void {
    const focused = document.activeElement === input;
    // Nothing focused: the viewport is as tall as it gets, so remember it as the full height.
    if (!focused && vv) fullHeight = Math.max(window.innerHeight, vv.height);
    const up = focused && keyboardUp();
    if (up === typing) {
      if (up) publish(); // the keyboard animates: keep re-fitting while it moves
      return;
    }
    typing = up;
    root.classList.toggle('typing', typing);
    if (typing) publish();
    else root.style.removeProperty('--vv-h');
    onToggle(typing);
  }

  /** A scroll while the field has focus is the browser reaching for it; back to the top. */
  function repel(): void {
    if (document.activeElement === input) unpan();
  }

  function onFocus(): void {
    refit();
    if (document.activeElement === input) settle();
  }

  input.addEventListener('focus', onFocus);
  input.addEventListener('blur', refit);
  vv?.addEventListener('resize', refit);
  vv?.addEventListener('scroll', repel);
  window.addEventListener('scroll', repel, { passive: true });

  return () => {
    input.removeEventListener('focus', onFocus);
    input.removeEventListener('blur', refit);
    vv?.removeEventListener('resize', refit);
    vv?.removeEventListener('scroll', repel);
    window.removeEventListener('scroll', repel);
    if (typing) {
      typing = false;
      root.classList.remove('typing');
      root.style.removeProperty('--vv-h');
    }
  };
}