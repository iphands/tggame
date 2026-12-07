import { DIFFICULTIES, MAX_PLAYERS, MIN_PLAYERS } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { glCan } from '../gl/renderer';
import { glWanted, isHost, nameOf, send, store, watching } from '../store';
import { lobbyKit } from '@tggame/base/party/lobby';
import type { Screen } from './index';

const BLURB = { chill: 'plenty of time', normal: 'a fair clock', spicy: 'a tight clock' } as const;

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Lay the table', botLabel: 'Slurpbot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, gl: { pref: glWanted, can: glCan } });
  const { notes, status, start, hostRow, share } = kit;

  const paceBtns = DIFFICULTIES.map((d) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', difficulty: d }) }, d));
  // where the run starts: the whole banquet, or straight to the last and biggest table
  const startBtns = [false, true].map((finale) =>
    h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', finale }) }, finale ? `Last course only` : 'All courses'),
  );
  const settings = h(
    'div',
    { class: 'settings' },
    h('span', { class: 'setting' }, h('span', null, 'Pace'), paceBtns),
    h('span', { class: 'setting' }, h('span', null, 'Play'), startBtns),
  );
  const summary = h('p', { class: 'share' });

  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet spiral' }, h('h2', null, "Who's hungry?"), notes, status, settings, summary, hostRow, start, kit.tv, kit.gl, share),
    h(
      'ol',
      { class: 'howto' },
      h('li', null, h('span', null, h('b', null, 'Drag'), ' anywhere (or point the mouse) to steer your hole.')),
      h('li', null, h('span', null, 'It swallows whatever ', h('b', null, 'fits'), '. Every bite makes it bigger.')),
      h('li', null, h('span', null, 'Too big to eat? You ', h('b', null, 'push it'), ' instead: herd it to a bigger teammate.')),
      h('li', null, h('span', null, 'Food shoved ', h('b', null, 'off the blanket'), ' costs the team 3 seconds.')),
      h('li', null, h('span', null, h('b', null, 'Clear the table together'), ' before the clock runs out. Each course is bigger. The more of you, the bigger the picnic.')),
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const online = store.status === 'connected';
      const seated = kit.update(s, host, online);
      settings.hidden = !host;
      summary.hidden = host;
      summary.textContent = `Pace: ${s.settings.difficulty} (${BLURB[s.settings.difficulty]})${s.settings.finale ? ' · last course only' : ''}`;
      startBtns.forEach((b, i) => b.classList.toggle('primary', (i === 1) === s.settings.finale));
      paceBtns.forEach((b, i) => b.classList.toggle('primary', DIFFICULTIES[i] === s.settings.difficulty));
      status.textContent = host
        ? `${seated.length} of ${MAX_PLAYERS} holes. Play alone, add a Slurpbot or invite friends, then lay the table!`
        : `${seated.length} of ${MAX_PLAYERS} holes. Waiting for ${nameOf(s.hostId)} to lay the table…`;
    },
  };
}
