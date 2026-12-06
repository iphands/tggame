/**
 * The "play again" button and the "waiting" line every finale has: the host clicks through,
 * everyone else waits. The game supplies the label and the wait text (its voice), and hands over
 * its `send`; the helper owns the host check, the disabled state, and the hidden/shown rules.
 *
 * `update()` is called on every state change — forget it and a screen shows the wrong half of
 * the bar, so it is not optional.
 */
import { h } from '../client/dom.js';

export type FinaleBarOptions = {
  send: (msg: { type: 'again' }) => void;
  /** The button's label ("Play again"). */
  label: string;
  /** The wait line's class. Defaults to 'sub'. */
  waitingClass?: string;
  /** The wait line's text, built from the host's name. */
  waitingText: (hostName: string) => string;
  /** The click sound, if any. */
  pop?: () => void;
};

export function finaleBar(opts: FinaleBarOptions) {
  const { send, pop, label } = opts;
  const again = h(
    'button',
    { class: 'btn primary big', type: 'button', onclick: () => (pop?.(), send({ type: 'again' })) },
    label,
  );
  const waiting = h('p', { class: opts.waitingClass ?? 'sub' });
  return {
    /** The play-again button. */
    again,
    /** The wait line. */
    waiting,
    /**
     * `host`: this screen is the host. `connected`: its socket is up. `hostName`: who we wait for.
     */
    update(host: boolean, connected: boolean, hostName: string): void {
      again.hidden = !host;
      again.disabled = !connected;
      waiting.hidden = host;
      waiting.textContent = opts.waitingText(hostName);
    },
  };
}

/** The player with the most of something, if anybody has any and nobody ties. */
export function most<T extends { id: string }>(rows: T[], of: (row: T) => number): string | null {
  const top = Math.max(0, ...rows.map(of));
  const who = rows.filter((row) => of(row) === top);
  return top > 0 && who.length === 1 ? who[0].id : null;
}
