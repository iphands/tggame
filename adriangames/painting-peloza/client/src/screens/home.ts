/** The home screen: one thing to paint — nails. */
import { h } from '@tggame/base/client/dom';
import { sfx } from '../audio';

export function homeScreen(): { el: HTMLElement } {
  const el = h('div', { class: 'screen home' },
    h('h1', { class: 'headline' }, 'Painting Peloza'),
    h('p', { class: 'sub' }, 'Paint the nails on beautiful hands. Freehand, calm, no scores, no timers.'),
    h('div', { class: 'card-grid' },
      h('a', {
        class: 'card', href: '#nails',
        onclick: () => sfx.pop(),
      },
        h('span', { class: 'card-art', 'aria-hidden': 'true' }, '💅'),
        h('span', { class: 'card-title' }, 'Nails'),
        h('span', { class: 'card-sub' }, 'Ten nails, two hands.'),
      ),
    ),
  );
  return { el };
}
