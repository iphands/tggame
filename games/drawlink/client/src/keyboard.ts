/**
 * Typing mode: when the on-screen keyboard covers the page, the game reflows into a compact
 * layout — the top bar and the chat log hide, the sheet shrinks, the scores drop below the
 * typing line — so the drawing stays in view while a guess is being typed.
 *
 * The fight is won before it starts, not after. As soon as a field on a touch screen takes
 * focus the page goes compact and is fitted to the visible area, and it keeps refitting to
 * `visualViewport.height` while the keyboard animates in — so the typing line always sits right
 * above the keyboard, the field is never covered, and the browser is never given a reason to
 * scroll the page to reach it. (Undoing a pan after the fact loses: on iOS the pan is a
 * visual-viewport offset that `scrollTo` cannot always reset, and the browser keeps dragging.)
 * A viewport that shrinks on its own — a fine-pointer device with an on-screen keyboard — is
 * still caught by the covered-height test, and a short scroll-fight plus scroll listeners stay
 * on as a safety net for the frames before the fit lands.
 */

/** A keyboard is at least this tall; browser chrome appearing or a pinch zoom is not. */
const KEYBOARD_MIN = 120;
/** The scroll-fight snaps back every frame for this long after a focus, as a safety net. */
const SETTLE_MS = 400;

/** A focused field on a coarse pointer means the on-screen keyboard is coming. */
function touchScreen(): boolean {
  return window.matchMedia('(pointer: coarse)').matches;
}

/**
 * A live readout of what the page sees, for `?kb=1`: the viewport numbers, whether typing
 * engaged, the scroll position and the grid's column count. A phone screenshot with it on says
 * what the layout is actually doing, which is otherwise invisible from here. Inert otherwise.
 */
function debugReadout(get: () => string): (() => void) | null {
  if (!location.search.includes('kb=1')) return null;
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;left:4px;top:4px;z-index:9999;pointer-events:none;white-space:pre;' +
    'background:rgba(0,0,0,.8);color:#7dffb0;font:11px/1.45 monospace;padding:4px 7px;border-radius:6px;';
  document.body.appendChild(box);
  const tick = (): void => {
    box.textContent = get();
  };
  tick();
  const id = setInterval(tick, 250);
  return () => {
    clearInterval(id);
    box.remove();
  };
}

export function trackKeyboard(input: HTMLInputElement, onToggle: (typing: boolean) => void): () => void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  /** The tallest the viewport has been while nothing was focused — the keyboard's full steal. */
  let fullHeight = window.innerHeight;
  let typing = false;
  let disposed = false;
  /** The scroll-fight: when its frame loop stops snapping back, and whether that loop is running. */
  let settleUntil = 0;
  let settling = false;

  /** The keyboard is up when the visible area is far short of the full window. */
  function keyboardUp(): boolean {
    if (!vv) return false;
    return fullHeight - Math.min(window.innerHeight, vv.height) > KEYBOARD_MIN;
  }

  /** Publish the visible height, so the page fits exactly above the keyboard. */
  function publish(): void {
    if (vv) root.style.setProperty('--vv-h', `${Math.round(Math.min(vv.height, window.innerHeight))}px`);
  }

  function setTyping(on: boolean): void {
    if (on === typing) return;
    typing = on;
    root.classList.toggle('typing', typing);
    if (on) publish();
    else root.style.removeProperty('--vv-h');
    onToggle(typing);
  }

  /** Back to the top, undoing whatever pan the browser did to reach the field. */
  function unpan(): void {
    if (window.scrollY > 0 || (vv && vv.offsetTop > 0)) window.scrollTo(0, 0);
  }

  /** A safety net: for a beat after the focus, any drag toward the field is undone every frame,
      until the fitted compact layout holds it in view by itself. */
  function settle(): void {
    settleUntil = performance.now() + SETTLE_MS;
    if (settling) return;
    settling = true;
    const step = (): void => {
      unpan();
      if (disposed || document.activeElement !== input || performance.now() >= settleUntil) {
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
    if (!focused) {
      setTyping(false);
      return;
    }
    // A focused field: go compact the moment it is a touch screen (the keyboard is coming) or the
    // viewport is already shrinking, then keep tracking its height as the keyboard moves.
    if (touchScreen() || keyboardUp()) {
      setTyping(true);
      publish();
    }
  }

  /** A scroll while the field has focus is the browser reaching for it; back to the top. */
  function repel(): void {
    if (document.activeElement === input) unpan();
  }

  function onFocus(): void {
    refit();
    if (!disposed && document.activeElement === input) settle();
  }

  input.addEventListener('focus', onFocus);
  input.addEventListener('blur', refit);
  vv?.addEventListener('resize', refit);
  vv?.addEventListener('scroll', repel);
  window.addEventListener('scroll', repel, { passive: true });

  const stopDbg = debugReadout(
    () =>
      [
        `inner ${Math.round(window.innerHeight)}  vv ${vv ? Math.round(vv.height) : '-'}  top ${vv ? Math.round(vv.offsetTop) : '-'}`,
        `scroll ${Math.round(window.scrollY)}`,
        `vvh ${root.style.getPropertyValue('--vv-h') || '-'}  typing ${typing}`,
        `aspect ${(window.innerWidth / window.innerHeight).toFixed(2)}  coarse ${touchScreen()}`,
        `cols ${getComputedStyle(document.querySelector('.screen.play') ?? document.body).gridTemplateColumns}`,
      ].join('\n'),
  );

  return () => {
    disposed = true;
    stopDbg?.();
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