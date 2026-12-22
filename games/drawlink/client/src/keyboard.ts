/**
 * Typing mode: when the on-screen keyboard covers the page, the game reflows into a compact
 * layout — the top bar hides, the sheet shrinks, the chat keeps its newest few lines, the scores
 * drop below the typing line — so the drawing stays in view while a guess is being typed.
 *
 * The game is pinned to the visual viewport, not fought into it. As soon as a field on a touch
 * screen takes focus the page goes compact, and `#game` is laid over exactly the visible area:
 * its height is `visualViewport.height` (`--vv-h`) and its top is `visualViewport.offsetTop`
 * (`--vv-top`), followed every frame while typing. The browser may pan the visible area down to
 * reach the field (iOS does, and so does Chrome on Android); the game simply goes with it.
 *
 * Do not try to undo that pan instead. On iOS it is a visual-viewport offset inside an
 * unscrolled layout viewport, which `scrollTo` cannot reset — and a game fitted to the visible
 * height but left at the top of the layout viewport leaves the rest of the window bare: the
 * empty space under the page, with the drawing pushed off the top.
 *
 * Android is asked to shrink the page itself (`interactive-widget=resizes-content` in index.html),
 * and then the window's own height is the one to believe. Left to shrink only the visual viewport,
 * a browser whose toolbar the keyboard hides went on counting that toolbar out of
 * `visualViewport.height`: the game ended 56 px short, a bare strip over the keyboard. iOS ignores
 * the request and keeps to the visual viewport.
 *
 * The shrink does not wait for the keyboard. iOS reports the smaller visual viewport only once
 * the keyboard has finished sliding in, so a page that waited sat full height for a few hundred
 * ms and then snapped. Instead the keyboard's height is remembered (per orientation, across
 * visits) and the page takes the height it will leave the moment the field is focused; the real
 * numbers take over as soon as they arrive. A first visit guesses; a touch screen whose keyboard
 * never comes (a tablet with a hardware one) is remembered as having none.
 */
import { getItem, setItem } from '@tggame/base/client/storage';

/** A keyboard is at least this tall; browser chrome appearing or a pinch zoom is not. */
const KEYBOARD_MIN = 120;
/** How long a predicted height holds while the real keyboard has not shown up. */
const PREDICT_MS = 900;
/** Close enough: the real visible height has reached the predicted one. */
const PREDICT_SLACK = 8;
/** A first visit's guess at the keyboard, as a share of the full height: portrait, landscape. */
const GUESS_SHARE = [0.4, 0.55] as const;
/** No keyboard takes more of the height than this: a remembered one that does was measured wrong. */
const KEYBOARD_MAX_SHARE = 0.8;
/** For this long after the screen turns its numbers arrive piecemeal: nothing is learnt from them. */
const TURN_MS = 1000;
/** The page waits no longer than this for the keyboard to give its height back once typing ends. */
const CLOSE_MS = 1000;
/** A resized page shorter than this share of the screen has a keyboard under it; toolbars leave more. */
const KEYBOARD_LEAVES_SHARE = 0.65;

/** Where the keyboard's height is kept: phones are held both ways, and the keyboard differs. */
function keyboardKey(sideways: boolean): string {
  return `drawlink-kb-${sideways ? 'land' : 'port'}`;
}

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

/**
 * Let `el` be tapped without the keyboard closing. A tap takes the focus off the field at
 * `mousedown`, the page grows back at once, and whatever was under the finger has moved by the
 * time of the `click`: the first tap on Send only closed the keyboard. In typing mode a press
 * anywhere in `el` but on `input` leaves the focus where it is; out of it (a desktop, say) nothing
 * changes, so chat can still be selected with a mouse. (A disabled button swallows the press
 * instead of passing it up: give it `pointer-events: none`.)
 */
export function keepKeyboard(el: HTMLElement, input: HTMLInputElement): void {
  el.addEventListener('mousedown', (e) => {
    if (e.target !== input && document.documentElement.classList.contains('typing')) e.preventDefault();
  });
}

/**
 * Keep the field being typed in on the screen when the keyboard shrinks the page (the name, the
 * lobby's chat). Call once. In a round there is nothing to do: typing mode has it in view.
 */
export function keepFieldInView(): void {
  window.addEventListener('resize', () => {
    const field = document.activeElement;
    if (touchScreen() && field?.matches('input, textarea')) field.scrollIntoView({ block: 'nearest' });
  });
}

export function trackKeyboard(input: HTMLInputElement, onToggle: (typing: boolean) => void): () => void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  /** The tallest the viewport has been while nothing was focused — the keyboard's full steal. */
  let fullHeight = window.innerHeight;
  let typing = false;
  /** The frame loop that keeps the game on the visible area while typing (0: not running). */
  let follow = 0;
  /** What was last published, so a still frame writes nothing. */
  let shown = '';
  /** A predicted visible height while the keyboard slides in (0: none), and until when it holds. */
  let predicted = 0;
  let predictUntil = 0;
  /** The tallest the keyboard has been during this focus (0: it has not come). Its closing, field
      still focused, must not teach a smaller one. */
  let arrived = 0;
  /** The width the numbers above belong to, and when it last changed: the screen was turned. */
  let width = window.innerWidth;
  let turnedAt = -Infinity;
  /** Set while the keyboard is closing: the window is still short, the page already full height. */
  let closing: ReturnType<typeof setTimeout> | undefined;

  /** Held sideways. Asked of the full height: a page shrunk by the keyboard can be wider than tall. */
  const sideways = (): boolean => window.innerWidth > fullHeight;

  /** Has the browser shrunk the page itself for the keyboard, not just the view of it? */
  const resized = (): boolean => fullHeight - window.innerHeight > KEYBOARD_MIN && (vv?.offsetTop ?? 0) < 1;

  /** This browser has been seen to do that. After a turn there is no full height to tell it by. */
  let resizes = false;

  /** The height there is to be seen in. A page that was resized fills it exactly, whatever the visual viewport says. */
  function visibleHeight(): number {
    const seen = vv?.height ?? Infinity;
    if (resized()) resizes = true;
    // short by a whole keyboard, not by a toolbar: that one does lie over the page
    if (window.innerHeight - seen > KEYBOARD_MIN) resizes = false;
    return resizes ? window.innerHeight : Math.min(window.innerHeight, seen);
  }

  /** The keyboard's height on this screen, as last seen, or a guess. 0: it never comes. */
  function rememberedKeyboard(): number {
    const kept = Number(getItem(keyboardKey(sideways())));
    if (getItem(keyboardKey(sideways())) !== null && Number.isFinite(kept) && kept <= fullHeight * KEYBOARD_MAX_SHARE) return kept;
    return Math.round(fullHeight * GUESS_SHARE[sideways() ? 1 : 0]);
  }

  /** Keep the keyboard's height for next time (only when it changed: resizes come in bursts). */
  function learn(height: number): void {
    const v = String(Math.max(0, Math.round(height)));
    if (getItem(keyboardKey(sideways())) !== v) setItem(keyboardKey(sideways()), v);
  }

  /** The keyboard is up when the visible area is far short of the full window. */
  function keyboardUp(): boolean {
    if (!vv) return false;
    return fullHeight - visibleHeight() > KEYBOARD_MIN;
  }

  /** Publish where the visible area is, so the game covers exactly it, above the keyboard. */
  function publish(): void {
    if (!vv) return;
    let height = Math.round(visibleHeight());
    if (predicted) {
      if (height <= predicted + PREDICT_SLACK || resized()) {
        predicted = 0; // the keyboard is in: the real numbers from here on
      } else if (performance.now() > predictUntil) {
        predicted = 0;
        if (!arrived) learn(0); // it never came: no on-screen keyboard here
      } else {
        height = predicted; // still sliding in: take the room it is about to need
      }
    }
    const top = Math.max(0, Math.round(vv.offsetTop));
    // what the keyboard covers, and with it the room kept for the home bar
    let cover = Math.max(0, Math.round(fullHeight - height));
    // turned with the keyboard up: the full height is not known, the screen's is
    if (resizes && height < window.screen.height * KEYBOARD_LEAVES_SHARE) cover = Math.max(cover, Math.round(window.screen.height - height));
    const now = `${height}/${top}/${cover}`;
    if (now === shown) return;
    shown = now;
    root.style.setProperty('--vv-h', `${height}px`);
    root.style.setProperty('--vv-top', `${top}px`);
    root.style.setProperty('--vv-cover', `${cover}px`);
  }

  /**
   * Typing is over but the window is still short of the keyboard's height: lay the page out at
   * its full height now, partly under the closing keyboard, or it would be squeezed into what is
   * left of the window for the moment it takes.
   */
  function startClosing(): void {
    root.style.setProperty('--page-h', `${Math.round(fullHeight)}px`);
    root.classList.add('untyping');
    closing = setTimeout(() => {
      endClosing();
      refit();
    }, CLOSE_MS);
  }

  function endClosing(): void {
    if (closing === undefined) return;
    clearTimeout(closing);
    closing = undefined;
    root.classList.remove('untyping');
    root.style.removeProperty('--page-h');
  }

  /** Every frame while typing: a pan's scroll event can come late, or not at all mid-animation. */
  function step(): void {
    publish();
    follow = requestAnimationFrame(step);
  }

  function setTyping(on: boolean): void {
    if (on === typing) return;
    typing = on;
    root.classList.toggle('typing', typing);
    if (on) {
      publish();
      follow = requestAnimationFrame(step);
    } else {
      cancelAnimationFrame(follow);
      follow = 0;
      shown = '';
      root.style.removeProperty('--vv-h');
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--vv-cover');
    }
    onToggle(typing);
  }

  function refit(): void {
    const focused = document.activeElement === input;
    // Turned with the keyboard up: the full height is the other way's, and would make a keyboard
    // of the difference. The layout viewport is the best there is until the field is let go.
    if (window.innerWidth !== width) {
      width = window.innerWidth;
      turnedAt = performance.now();
      endClosing();
    }
    const turning = performance.now() - turnedAt < TURN_MS;
    if (turning) {
      fullHeight = window.innerHeight;
      arrived = 0;
      predicted = 0;
    }
    // Nothing focused: the viewport is as tall as it gets, so remember it as the full height.
    // Not while the keyboard is still on its way out, though: a page it has shrunk is short of that.
    if (!focused) {
      if (typing && !turning && resized()) startClosing();
      else if (closing !== undefined && !resized()) endClosing();
      if (closing === undefined) fullHeight = Math.max(window.innerHeight, vv?.height ?? 0);
      predicted = 0;
      arrived = 0;
      setTyping(false);
      return;
    }
    endClosing();
    // A focused field: go compact the moment it is a touch screen (the keyboard is coming) or the
    // viewport is already shrinking, then keep tracking the visible area as the keyboard moves.
    const up = keyboardUp();
    if (up && !turning) {
      arrived = Math.max(arrived, fullHeight - visibleHeight());
      learn(arrived);
    }
    if (touchScreen() || up) {
      if (!typing && !up) {
        // the keyboard is on its way and the browser will tell only once it is in: go now
        const kb = rememberedKeyboard();
        if (kb > KEYBOARD_MIN) {
          predicted = Math.round(fullHeight - kb);
          predictUntil = performance.now() + PREDICT_MS;
        }
      }
      setTyping(true);
      publish();
    }
  }

  input.addEventListener('focus', refit);
  input.addEventListener('blur', refit);
  vv?.addEventListener('resize', refit);
  vv?.addEventListener('scroll', refit);
  window.addEventListener('resize', refit);

  const stopDbg = debugReadout(
    () =>
      [
        `inner ${Math.round(window.innerHeight)}  vv ${vv ? Math.round(vv.height) : '-'}  top ${vv ? Math.round(vv.offsetTop) : '-'}`,
        `scroll ${Math.round(window.scrollY)}  game ${Math.round(document.getElementById('game')?.getBoundingClientRect().top ?? 0)}`,
        `vvh ${root.style.getPropertyValue('--vv-h') || '-'}  vvtop ${root.style.getPropertyValue('--vv-top') || '-'}  typing ${typing}`,
        `aspect ${(window.innerWidth / window.innerHeight).toFixed(2)}  coarse ${touchScreen()}`,
        `cols ${getComputedStyle(document.querySelector('.screen.play') ?? document.body).gridTemplateColumns}`,
      ].join('\n'),
  );

  return () => {
    stopDbg?.();
    input.removeEventListener('focus', refit);
    input.removeEventListener('blur', refit);
    vv?.removeEventListener('resize', refit);
    vv?.removeEventListener('scroll', refit);
    window.removeEventListener('resize', refit);
    endClosing();
    if (typing) {
      // the screen is going away: no toggle back, just the page put back as it was
      typing = false;
      cancelAnimationFrame(follow);
      root.classList.remove('typing');
      root.style.removeProperty('--vv-h');
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--vv-cover');
    }
  };
}