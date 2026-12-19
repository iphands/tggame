/** The banner everybody sees when a finished player shouts at a slow one. */
import { HECKLE_COOLDOWN_MS, HECKLE_SHOW_MS } from '../../shared/src/constants';
import type { Heckle } from '../../shared/src/types';
import { sfx } from './audio';
import { clock, serverNow } from '@tggame/base/client/clock';
import { h, reducedMotion } from '@tggame/base/client/dom';
import { nameOf, send, store } from './store';

/** On top of the round trip, how long a heckle of ours may go unanswered before we stop counting on it. */
const ANSWER_PATIENCE_MS = 1_000;
/** When we last pressed a heckle button, on the server's clock. */
let pressedAt = -Infinity;

/**
 * How long (ms) until this player may heckle again; 0 when they may. The server's word, plus our
 * own press until it has answered: the buttons rest at once, and come back if the heckle came to
 * nothing (they handed in just before it landed).
 */
export function heckleWait(): number {
  const now = serverNow();
  const unanswered = now - pressedAt < clock.rtt + 4 * clock.jitter + ANSWER_PATIENCE_MS;
  const readyAt = Math.max(store.state?.heckleReadyAt ?? 0, unanswered ? pressedAt + HECKLE_COOLDOWN_MS : 0);
  // never more than one cooldown, whatever our clock makes of the server's
  return Math.min(HECKLE_COOLDOWN_MS, Math.max(0, readyAt - now));
}

/** Shout at a slow player. Says whether it went out. */
export function heckle(playerId: string): boolean {
  if (store.status !== 'connected' || heckleWait() > 0) return false;
  pressedAt = serverNow();
  send({ type: 'heckle', playerId });
  return true;
}

let banner: HTMLElement | null = null;
let hideTimer = 0;
/** The newest heckle already handled. */
let seenSeq = 0;
/** Set after (re)connecting: whatever is in the first state was shouted before we were looking. */
let catchingUp = true;

export function heckleCatchUp(): void {
  catchingUp = true;
}

/** Call with every new state: shows a heckle the first time it is seen. */
export function heckleSeen(heckle: Heckle | null): void {
  const fresh = heckle !== null && heckle.seq !== seenSeq;
  if (heckle) seenSeq = heckle.seq;
  const quiet = catchingUp;
  catchingUp = false;
  if (!fresh || quiet || !heckle) return;

  const forMe = heckle.targetId === store.state?.selfId;
  banner ??= document.body.appendChild(h('div', { class: 'heckle-banner', role: 'status' }));
  banner.className = `heckle-banner l${heckle.level}${forMe ? ' me' : ''}`;
  banner.replaceChildren(h('small', null, `${nameOf(heckle.byId)} to ${forMe ? 'YOU' : nameOf(heckle.targetId)}:`), heckle.text);
  // restart the pop-in even when one heckle replaces another
  banner.hidden = true;
  void banner.offsetWidth;
  banner.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => banner && (banner.hidden = true), HECKLE_SHOW_MS);

  // the slow player gets the full treatment; everyone else just hears the louder ones
  if (forMe || heckle.level > 1) sfx.heckle(forMe ? heckle.level : 1);
  if (forMe) {
    navigator.vibrate?.(heckle.level > 2 ? [120, 60, 120] : heckle.level > 1 ? 120 : 40);
    if (!reducedMotion()) {
      document.body.classList.remove('heckled');
      void document.body.offsetWidth;
      document.body.classList.add('heckled');
    }
  }
}
