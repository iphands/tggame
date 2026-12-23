import { h } from '@tggame/base/client/dom';
import { howto, lobbyKit } from '@tggame/base/party/lobby';
import { MAX_PLAYERS, MIN_PLAYERS, ROUND_MS } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { glCan } from '../gl/renderer';
import { isHost, nameOf, send, store, watching } from '../store';
import type { Screen } from './index';

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Up!', botLabel: 'Bot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, gl: { can: glCan } });
  const { notes, status, start, hostRow, share } = kit;
  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet spiral' }, h('h2', null, 'Who thinks they can climb?'), hostRow, notes, status, start, kit.tv, kit.gl, share),
    howto(
      ['Get to the ', h('b', null, 'top'), ' before anybody else. That is all. It is a very tall tower.'],
      [h('b', null, 'Run'), ' with the arrows or A and D, and ', h('b', null, 'jump'), ' with Space. Jump again in the air for a second one. On a phone: the pad under your left thumb, and the big button under your right.'],
      ['Tap for a hop, hold for a proper jump. Hold it on the way down and you ', h('b', null, 'float'), ' a little.'],
      [h('b', null, 'Down'), ' (or pull the pad down) drops you through what you stand on.'],
      ['Fall off, and you land on whatever is under you. Look as if you meant to do that.'],
      [`Nobody at the top after ${ROUND_MS / 60_000} minutes? Then the `, h('b', null, 'highest cat'), ' wins.'],
    ),
  );
  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const seated = kit.update(s, host, store.status === 'connected');
      status.textContent = host ? `${seated.length} of ${MAX_PLAYERS} in. Add a bot or two, or invite friends, then start!` : `${seated.length} of ${MAX_PLAYERS} in. Waiting for ${nameOf(s.hostId)} to start…`;
    },
  };
}
