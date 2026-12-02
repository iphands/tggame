import { MAX_PLAYERS, MIN_PLAYERS } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { isHost, nameOf, send, store, watching } from '../store';
import { lobbyKit } from '@tggame/base/party/lobby';
import type { Order } from '../../../shared/src/types';
import type { Screen } from './index';

/** The passing orders, with what the host's button says and what it means. */
const ORDER_CHOICES: [Order, string, string][] = [
  ['fixed', 'Fixed order', 'Same seats every game. You always pass to the same player.'],
  ['round', 'Shuffle per round', 'Seats are shuffled every game. You pass to one player all game.'],
  ['turn', 'Shuffle every turn', 'Books hop around. You get pages from a different player every turn.'],
];

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Start the game', botLabel: 'Doodlebot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, emptySeats: true });
  const { notes, status, start, hostRow, share } = kit;

  // who passes to whom: the host chooses, everyone else sees the choice
  const orderBtns = ORDER_CHOICES.map(([order, label, hint]) =>
    h('button', { class: 'btn small', type: 'button', title: hint, onclick: () => send({ type: 'settings', order }) }, label),
  );
  const settings = h('div', { class: 'settings' }, h('span', { class: 'setting' }, h('span', null, 'Passing order'), orderBtns));
  const summary = h('p', { class: 'share order-note' });

  const el = h(
    'section',
    { class: 'screen lobby' },
    h(
      'div',
      { class: 'sheet spiral' },
      h('h2', null, "Who's playing?"),
      notes,
      status,
      settings,
      summary,
      hostRow,
      start,
      kit.tv,
      share,
    ),
    h(
      'ol',
      { class: 'howto' },
      h('li', null, h('span', null, h('b', null, 'Pick'), ' a secret word.')),
      h('li', null, h('span', null, h('b', null, 'Draw'), ' it. No letters, no numbers!')),
      h('li', null, h('span', null, h('b', null, 'Pass'), ' it on: the next player guesses your doodle, the next draws that guess…')),
      h('li', null, h('span', null, h('b', null, 'Reveal'), ' the carnage together.')),
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const online = store.status === 'connected';
      const seated = kit.update(s, host, online);
      const need = MIN_PLAYERS - seated.length;
      settings.hidden = !host;
      const [, label, hint] = ORDER_CHOICES.find(([order]) => order === s.settings.order)!;
      orderBtns.forEach((b, i) => b.classList.toggle('primary', ORDER_CHOICES[i][0] === s.settings.order));
      summary.textContent = host ? hint : `${label}: ${hint.toLowerCase()}`;
      status.textContent =
        need > 0
          ? `Need ${need} more ${need === 1 ? 'doodler' : 'doodlers'} (${MIN_PLAYERS} minimum). ${host ? 'Add a Doodlebot or invite a friend.' : ''}`
          : host
            ? `${seated.length} doodlers ready. Start whenever you like!`
            : `Waiting for ${nameOf(s.hostId)} to start…`;
    },
  };
}
