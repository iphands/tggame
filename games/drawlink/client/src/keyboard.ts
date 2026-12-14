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
 */

/** A keyboard is at least this tall; browser chrome appearing or a pinch zoom is not. */
const KEYBOARD_MIN = 120;

export function trackKeyboard(input: HTMLInputElement, onToggle: (typing: boolean) => void): () => void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  /** The tallest the viewport has been while nothing was focused — the keyboard's full steal. */
  let fullHeight = window.innerHeight;
  let typing = false;

  /** The keyboard is up when the visible area is far short of the full window. */
  function keyboardUp(): boolean {
    if (!vv) return window.matchMedia('(pointer: coarse)').matches;
    return fullHeight - Math.min(window.innerHeight, vv.height) > KEYBOARD_MIN;
  }

  /** Publish the visible height, so the page can size itself to fit above the keyboard. */
  function publish(): void {
    if (vv) root.style.setProperty('--vv-h', `${Math.round(Math.min(vv.height, window.innerHeight))}px`);
  }

  /** The browser pans the page down to the field while the keyboard opens; the fitted page
      leaves nothing to reach, so whatever pan happened goes back to the top. */
  function unpan(): void {
    window.scrollTo(0, 0);
  }

  function refit(): void {
    const focused = document.activeElement === input;
    // Nothing focused: the viewport is as tall as it gets, so remember it as the full height.
    if (!focused && vv) fullHeight = Math.max(window.innerHeight, vv.height);
    const up = focused && keyboardUp();
    if (up === typing) {
      if (up) {
        publish(); // the keyboard animates: keep re-fitting while it moves
        unpan();
      }
      return;
    }
    typing = up;
    root.classList.toggle('typing', typing);
    if (typing) {
      publish();
      unpan();
    } else {
      root.style.removeProperty('--vv-h');
    }
    onToggle(typing);
  }

  /** A pan that slips in while the page is already fitted (an animation still settling). */
  const repel = (): void => {
    if (typing && (window.scrollY > 0 || (vv && vv.offsetTop > 0))) unpan();
  };

  input.addEventListener('focus', refit);
  input.addEventListener('blur', refit);
  vv?.addEventListener('resize', refit);
  vv?.addEventListener('scroll', repel);

  return () => {
    input.removeEventListener('focus', refit);
    input.removeEventListener('blur', refit);
    vv?.removeEventListener('resize', refit);
    vv?.removeEventListener('scroll', repel);
    if (typing) {
      typing = false;
      root.classList.remove('typing');
      root.style.removeProperty('--vv-h');
    }
  };
}