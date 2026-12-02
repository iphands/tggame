import { MAX_PLAYERS, MIN_PLAYERS, ROUND_OPTIONS } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { isHost, nameOf, send, store, watching } from '../store';
import { lobbyKit } from '@tggame/base/party/lobby';
import type { Screen } from './index';

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Deal the cards', botLabel: 'Spoonbot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, emptySeats: true });
  const { notes, status, start, hostRow, share } = kit;

  const roundBtns = ROUND_OPTIONS.map((n) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', rounds: n }) }, n));
  const settings = h('div', { class: 'settings' }, h('span', { class: 'setting' }, h('span', null, 'Rounds'), roundBtns));
  const summary = h('p', { class: 'share' });

  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet spiral' }, h('h2', null, "Who's playing?"), notes, status, settings, summary, hostRow, start, kit.tv, share),
    h(
      'ol',
      { class: 'howto' },
      h('li', null, h('span', null, 'Cards come at you one at a time. ', h('b', null, 'Tap one to pass it on'), ' and keep four.')),
      h('li', null, h('span', null, 'Got ', h('b', null, 'four of a kind'), '? Tap the spoons. Quietly!')),
      h('li', null, h('span', null, 'A spoon is missing? ', h('b', null, 'Grab one'), ' before they run out. One player always ends up without.')),
      h('li', null, h('span', null, 'Grab when nobody has four of a kind and it ', h('b', null, 'counts against you'), '.')),
      h('li', null, h('span', null, 'Sit on a card and the whole table ', h('b', null, 'heckles you'), '. Fewest spoonless rounds wins.')),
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
      summary.hidden = host;
      summary.textContent = `${s.settings.rounds} rounds`;
      roundBtns.forEach((b, i) => b.classList.toggle('primary', ROUND_OPTIONS[i] === s.settings.rounds));
      status.textContent =
        need > 0
          ? `Need ${need} more ${need === 1 ? 'player' : 'players'} (${MIN_PLAYERS} minimum, ${MAX_PLAYERS} at most). ${host ? 'Add a Spoonbot or invite a friend.' : ''}`
          : host
            ? `${seated.length} of ${MAX_PLAYERS} seats taken. Deal whenever you like!`
            : `Waiting for ${nameOf(s.hostId)} to deal…`;
    },
  };
}
