/** A game is not a document: pinching and double-tapping must not zoom it. */

/**
 * `touch-action` in the stylesheet covers most browsers; iOS Safari also needs the events
 * cancelled. Call once.
 */
export function blockTouchZoom(): void {
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }
  // pinch: any move with two or more fingers down
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
  // double-tap: swallow the second tap's default (the zoom) but still deliver its click, so two
  // quick taps on the same button both count
  let lastTapAt = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = e.timeStamp;
      const quick = now - lastTapAt < 300;
      lastTapAt = now;
      const target = e.target as HTMLElement | null;
      if (!quick || e.touches.length > 0 || !target || target.closest('input, textarea')) return;
      e.preventDefault();
      (target.closest('button') ?? target).click();
    },
    { passive: false },
  );
}
