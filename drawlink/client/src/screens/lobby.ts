import { MAX_PLAYERS, MIN_PLAYERS, ROUND_OPTIONS } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { chatPanel } from '../chat';
import { h } from '@tggame/base/client/dom';
import { isHost, nameOf, send, store, watching } from '../store';
import { lobbyKit } from '@tggame/base/party/lobby';
import type { Screen } from './index';

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Start the game', botLabel: 'Guessbot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, emptySeats: true });
  const { notes, status, start, hostRow, share } = kit;

  const roundBtns = ROUND_OPTIONS.map((n) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', rounds: n }) }, n));
  const hintBtns = [true, false].map((on) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', hints: on }) }, on ? 'On' : 'Off'));
  const settings = h(
    'div',
    { class: 'settings' },
    h('span', { class: 'setting' }, h('span', null, 'Rounds'), roundBtns),
    h('span', { class: 'setting' }, h('span', { title: 'A blank for each letter from the start, then a letter every 10 seconds' }, 'Letter hints'), hintBtns),
  );
  const summary = h('p', { class: 'share' });
  const chat = chatPanel();

  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet spiral' }, h('h2', null, "Who's playing?"), notes, status, settings, summary, hostRow, start, kit.tv, share),
    h('div', { class: 'lobby-chat' }, chat.el),
    h(
      'ol',
      { class: 'howto' },
      h('li', null, h('span', null, 'One player gets a ', h('b', null, 'secret word'), ' and draws it. No letters, no numbers!')),
      h('li', null, h('span', null, 'Everyone else ', h('b', null, 'types guesses'), ' while the drawing takes shape.')),
      h('li', null, h('span', null, 'The ', h('b', null, 'first right guess'), ' scores, and so does the drawer. Faster is worth more.')),
      h('li', null, h('span', null, 'Tap a player to ', h('b', null, 'whisper'), ' or to vote them out.')),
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
      summary.textContent = `${s.settings.rounds} rounds · letter hints ${s.settings.hints ? 'on' : 'off'}`;
      roundBtns.forEach((b, i) => b.classList.toggle('primary', ROUND_OPTIONS[i] === s.settings.rounds));
      hintBtns.forEach((b, i) => b.classList.toggle('primary', (i === 0) === s.settings.hints));
      status.textContent =
        need > 0
          ? `Need ${need} more ${need === 1 ? 'player' : 'players'} (${MIN_PLAYERS} minimum, ${MAX_PLAYERS} at most). ${host ? 'Add a Guessbot or invite a friend.' : ''}`
          : host
            ? `${seated.length} of ${MAX_PLAYERS} seats taken. Start whenever you like!`
            : `Waiting for ${nameOf(s.hostId)} to start…`;
      chat.update();
    },
  };
}
