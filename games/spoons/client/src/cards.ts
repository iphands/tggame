/** Cards and spoons, drawn with elements and SVG: no image files. */
import type { Card } from '../../shared/src/cards';
import { h } from '@tggame/base/client/dom';

const SUIT_NAME: Record<string, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

export const rankLabel = (c: Card): string => (c[0] === 'T' ? '10' : c[0]);

/** Each suit's shape, about its middle, 10 units high. */
const SUIT: Record<string, string> = {
  H: 'M0 4.6C-6.6.2-5.2-4.8-2.2-4.6-.9-4.5-.2-3.6 0-2.8.2-3.6.9-4.5 2.2-4.6 5.2-4.8 6.6.2 0 4.6z',
  D: 'M0-5.2C1.3-2.9 2.5-1.4 4.1 0 2.5 1.4 1.3 2.9 0 5.2-1.3 2.9-2.5 1.4-4.1 0-2.5-1.4-1.3-2.9 0-5.2z',
  S: 'M0-5C1.4-2.4 4.7-1.1 4.7 1.4 4.7 3.6 1.9 4 .7 2.5.8 3.7 1.2 4.4 2 5H-2C-1.2 4.4-.8 3.7-.7 2.5-1.9 4-4.7 3.6-4.7 1.4-4.7-1.1-1.4-2.4 0-5z',
  C: 'M0-5A2.4 2.4 0 0 1 1.9-1.2 2.4 2.4 0 1 1 .7 2.3C.8 3.6 1.2 4.4 2 5H-2C-1.2 4.4-.8 3.6-.7 2.3A2.4 2.4 0 1 1-1.9-1.2 2.4 2.4 0 0 1 0-5z',
};

/** Where the pips of a number card go: which column (-1, 0, 1), and how far down (0 to 1). */
const L = -1;
const R = 1;
const PIPS: Record<string, [number, number][]> = {
  2: [[0, 0], [0, 1]],
  3: [[0, 0], [0, 0.5], [0, 1]],
  4: [[L, 0], [R, 0], [L, 1], [R, 1]],
  5: [[L, 0], [R, 0], [0, 0.5], [L, 1], [R, 1]],
  6: [[L, 0], [R, 0], [L, 0.5], [R, 0.5], [L, 1], [R, 1]],
  7: [[L, 0], [R, 0], [0, 0.25], [L, 0.5], [R, 0.5], [L, 1], [R, 1]],
  8: [[L, 0], [R, 0], [0, 0.25], [L, 0.5], [R, 0.5], [0, 0.75], [L, 1], [R, 1]],
  9: [[L, 0], [R, 0], [L, 0.33], [R, 0.33], [0, 0.5], [L, 0.67], [R, 0.67], [L, 1], [R, 1]],
  T: [[L, 0], [R, 0], [0, 0.17], [L, 0.33], [R, 0.33], [L, 0.67], [R, 0.67], [0, 0.83], [L, 1], [R, 1]],
};

const pip = (suit: string, x: number, y: number, k: number, turned = false): string => `<path d="${SUIT[suit]}" transform="translate(${x} ${y}) scale(${turned ? -k : k})" fill="currentColor"/>`;

/** A jack, a queen or a king: a small bust in a frame, wearing the suit. */
function court(rank: string, suit: string): string {
  const red = suit === 'H' || suit === 'D';
  const robe = red ? '#d7263d' : '#2c3a7a';
  const trim = '#ffd23f';
  const hair = rank === 'K' ? '#8a5a34' : rank === 'Q' ? '#e0a040' : '#5b3a28';
  const ink = 'stroke="#1f2440" stroke-width="1.1" stroke-linejoin="round"';
  const hat =
    rank === 'J'
      ? `<path d="M23 32c0-7 4-10 10-10s9 3 9 9l-19 3z" fill="${robe}" ${ink}/><path d="M40 24c3-5 5-6 6-4 0 3-3 5-6 7z" fill="${trim}" ${ink}/>`
      : rank === 'Q'
        ? `<path d="M24 31l-1-9 5 4 4.5-6 4.5 6 5-4-1 9z" fill="${trim}" ${ink}/><circle cx="32.5" cy="19.5" r="1.6" fill="${robe}" ${ink}/>`
        : `<path d="M23 31v-9l5 3 4.5-5 4.5 5 5-3v9z" fill="${trim}" ${ink}/><path d="M32.5 13v7M30 15.500h5" stroke="#1f2440" stroke-width="1.5" fill="none"/>`;
  const locks =
    rank === 'Q'
      ? `<path d="M24 31c-3 6-2 13 0 16h17c2-3 3-10 0-16z" fill="${hair}" ${ink}/>`
      : `<path d="M25 31c-2 4-1 8 0 11h15c1-3 2-7 0-11z" fill="${hair}" ${ink}/>`;
  const beard = rank === 'K' ? `<path d="M26 39c0 8 3 11 6.5 11s6.5-3 6.5-11c-2 2-4 2.5-6.5 2.500S28 41 26 39z" fill="${hair}" ${ink}/>` : '';
  return (
    `<rect x="19.5" y="10" width="26" height="54" rx="3" fill="${red ? '#fff0ee' : '#eef1ff'}" stroke="currentColor" stroke-width=".9"/>` +
    `<path d="M20 63.500c0-11 5-16 12.5-16S45 52.5 45 63.500z" fill="${robe}" ${ink}/><path d="M28.5 48.500l4 7 4-7" fill="${trim}" ${ink}/>` +
    locks +
    `<ellipse cx="32.5" cy="37" rx="6.3" ry="7.3" fill="#ffd9b8" ${ink}/>` +
    beard +
    '<circle cx="30" cy="36" r="1" fill="#1f2440"/><circle cx="35" cy="36" r="1" fill="#1f2440"/>' +
    (rank === 'K' ? '' : '<path d="M30.5 40.500q2 1.7 4 0" fill="none" stroke="#c2183a" stroke-width="1.2" stroke-linecap="round"/>') +
    hat +
    pip(suit, 32.5, 59.5, 0.62).replace('currentColor', '#fff')
  );
}

/** The picture on a card: 50 by 70, with its upper left corner left free for the rank. */
function faceOf(card: Card): string {
  const [rank, suit] = [card[0], card[1]];
  const corner = pip(suit, 9.5, 27, 0.95);
  if (rank === 'A') return corner + pip(suit, 31, 40, 2.9);
  if (!PIPS[rank]) return corner + court(rank, suit);
  return corner + PIPS[rank].map(([col, down]) => pip(suit, 32 + col * 9, 14 + down * 43, 0.86, down > 0.5)).join('');
}

/** One face-up card. `tag` is `button` for cards that can be tapped. */
export function cardEl<K extends 'div' | 'button'>(tag: K, card: Card, props: Record<string, unknown> = {}): HTMLElementTagNameMap[K] {
  const red = card[1] === 'H' || card[1] === 'D';
  const face = document.createElementNS(NS, 'svg');
  face.setAttribute('viewBox', '0 0 50 70');
  face.setAttribute('class', 'card-face');
  face.setAttribute('aria-hidden', 'true');
  face.innerHTML = faceOf(card);
  return h(
    tag,
    { ...props, class: `card${red ? ' red' : ''}${props.class ? ` ${props.class}` : ''}`, 'aria-label': `${rankLabel(card)} of ${SUIT_NAME[card[1]]}` },
    face,
    h('span', { class: 'card-rank' }, rankLabel(card)),
  );
}

const NS = 'http://www.w3.org/2000/svg';

/**
 * A spoon, bowl up. Sized by its container. Its shine is plain shapes and no gradient: a gradient
 * is found by its id, and one inside a hidden spoon is not found at all in some browsers.
 */
export function spoonEl(cls = ''): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 36 100');
  svg.setAttribute('class', `spoon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML =
    '<path d="M18 4C8 4 4 15 4 24c0 10 5 17 10 19l-2 47c0 4 3 6 6 6s6-2 6-6l-2-47c5-2 10-9 10-19 0-9-4-20-14-20z" transform="translate(3 4)" fill="#0c143c" opacity=".28"/>' +
    '<path d="M18 4C8 4 4 15 4 24c0 10 5 17 10 19l-2 47c0 4 3 6 6 6s6-2 6-6l-2-47c5-2 10-9 10-19 0-9-4-20-14-20z" fill="#dfe4f0" stroke="#1f2440" stroke-width="3.5" stroke-linejoin="round"/>' +
    '<path d="M18 8.500c-6.5 0-9.5 8-9.5 15.5 0 8 4 13.5 9.5 15.5 5.5-2 9.5-7.5 9.5-15.5 0-7.5-3-15.5-9.5-15.500z" fill="#b4bdd3"/>' +
    '<path d="M18 13c6 1 8.5 7 8 13-.6 7-4 11-8 13 5-7 5-19 0-26z" fill="#eef2fb"/>' +
    '<path d="M12.5 14c-3 4-3 11 0 16" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M20.6 48l1 40" fill="none" stroke="#9aa4c0" stroke-width="2.6" stroke-linecap="round"/>' +
    '<path d="M16.2 50l-.9 36" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M15.5 89.500q2.5-3.5 5 0" fill="none" stroke="#7d88a8" stroke-width="1.5" stroke-linecap="round"/>';
  return svg;
}

/**
 * The card just passed flies off towards whoever is next: a copy of it, as the card itself is out
 * of the hand already. Only ever for our own pass.
 */
export function flyOff(from: HTMLElement): void {
  if (!from.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const at = from.getBoundingClientRect();
  const copy = from.cloneNode(true) as HTMLElement;
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  copy.classList.add('flying');
  copy.classList.remove('drawn');
  Object.assign(copy.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
  copy.style.setProperty('--w', `${at.width}px`);
  document.body.append(copy);
  const move = copy.animate(
    [{ transform: 'none', opacity: 1 }, { transform: 'translate(70px, -120px) rotate(24deg) scale(0.8)', opacity: 1, offset: 0.6 }, { transform: 'translate(120px, -190px) rotate(40deg) scale(0.6)', opacity: 0 }],
    { duration: 300, easing: 'cubic-bezier(.3,.1,.5,1)' },
  );
  move.onfinish = move.oncancel = () => copy.remove();
}
