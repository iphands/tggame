/**
 * Whether the page is a tall screen (`html.tall`): the party games that fill the screen lay
 * themselves out in one column, the page on top, when it is.
 *
 * This is a class with a dead band, never `@media (max-aspect-ratio: …)`. A media query flips at
 * one exact ratio, and an iPad held upright in Chrome sits right on 4:5: Chrome shows and hides its
 * toolbar, which moves the height by 50 to 100 px and the ratio by 0.05 to 0.08. A layout that
 * flips on that rearranges the whole page, which moves the toolbar again, which flips it back, every
 * frame: the screen shakes. Here a page turns tall below `TALL_ENTER` and stops only above
 * `TALL_LEAVE`; in between it keeps whichever it was, and the toolbar's swing fits inside the gap.
 *
 * An on-screen keyboard is no reason either. Where it shrinks the page itself (a game that asks for
 * `interactive-widget=resizes-content`), an upright phone is suddenly wider than 4:5; it stays tall
 * until the field is let go and the height has come back.
 *
 * It also watches itself: when the class or the height keeps flipping anyway, it says so once
 * through the page's error reporter, with the numbers, so a shaking screen gets to the server's
 * log (`?debug=1`) instead of being described from memory.
 */

/** Width over height below which the page turns tall (the 4:5 the stylesheets used to ask for). */
export const TALL_ENTER = 0.8;
/** …and above which it stops being tall. The gap is wider than a browser toolbar's swing. */
export const TALL_LEAVE = 0.9;

/** The next tall/not-tall for a `w`×`h` page that was `wasTall`. */
export function nextTall(wasTall: boolean, w: number, h: number): boolean {
  if (!(w > 0 && h > 0)) return wasTall;
  const ratio = w / h;
  if (ratio < TALL_ENTER) return true;
  if (ratio > TALL_LEAVE) return false;
  return wasTall;
}

/** For this long after a field is let go, a short page may still be the keyboard's doing. */
const KEYBOARD_LEAVES_MS = 1000;

/** More flips than this inside `FLIP_WINDOW_MS` is a loop, not a person turning a tablet. */
const FLIP_LIMIT = 4;
const FLIP_WINDOW_MS = 2000;

/** Counts changes in a sliding window; true once, the first time there are too many. */
export function flipCounter(limit = FLIP_LIMIT, windowMs = FLIP_WINDOW_MS): (now: number) => boolean {
  const at: number[] = [];
  let told = false;
  return (now) => {
    at.push(now);
    while (at.length && now - at[0] > windowMs) at.shift();
    if (told || at.length <= limit) return false;
    told = true;
    return true;
  };
}

/** Keep `html.tall` up to date from now on. Call once, before the first screen is drawn. */
export function trackTall(): void {
  const root = document.documentElement;
  // a page opened inside the band starts where the old media query put it: not tall
  let tall = nextTall(false, window.innerWidth, window.innerHeight);
  root.classList.toggle('tall', tall);
  let height = window.innerHeight;
  let width = window.innerWidth;
  /** When a field was last let go: its keyboard is on the way out. */
  let letGoAt = -Infinity;
  const tallFlips = flipCounter();
  const heightFlips = flipCounter();

  const tell = (what: string): void => {
    const vv = window.visualViewport;
    const text =
      `${what}: ${window.innerWidth}x${window.innerHeight}` +
      (vv ? ` vv ${Math.round(vv.height)} top ${Math.round(vv.offsetTop)}` : '') +
      ` tall ${tall} | ${navigator.userAgent}`;
    (window as unknown as { reportPageError?: (t: string) => void }).reportPageError?.(text);
  };

  /** Is an on-screen keyboard up, coming or going? */
  const keyboard = (now: number): boolean =>
    window.matchMedia('(pointer: coarse)').matches &&
    (now - letGoAt < KEYBOARD_LEAVES_MS || !!document.activeElement?.matches('input, textarea'));

  const check = (): void => {
    const now = performance.now();
    const turned = window.innerWidth !== width;
    width = window.innerWidth;
    if (window.innerHeight !== height) {
      height = window.innerHeight;
      if (heightFlips(now)) tell('height flipped');
    }
    const next = nextTall(tall, window.innerWidth, window.innerHeight);
    if (next === tall) return;
    if (tall && !turned && keyboard(now)) return;
    tall = next;
    root.classList.toggle('tall', tall);
    if (tallFlips(now)) tell('tall flipped');
  };
  window.addEventListener('resize', check);
  window.addEventListener('orientationchange', check);
  document.addEventListener('focusout', () => {
    letGoAt = performance.now();
    setTimeout(check, KEYBOARD_LEAVES_MS + 50); // whatever was put down to the keyboard, looked at again
  });
}
