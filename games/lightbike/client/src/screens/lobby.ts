import { LENGTHS, MAX_PLAYERS, MIN_PLAYERS, PACES, TARGETS } from '../../../shared/src/constants';
import type { Settings } from '../../../shared/src/types';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { glCan } from '../gl/renderer';
import { isHost, nameOf, send, store, watching } from '../store';
import { lobbyKit } from '@tggame/base/party/lobby';
import type { Screen } from './index';

const PACE_BLURB = { chill: 'time to think', normal: 'a fair lick', spicy: 'blink and you turn late', silly: 'good luck' } as const;
const TOYS: { key: 'boost' | 'bust' | 'brake' | 'slip' | 'erase'; label: string; blurb: string }[] = [
  { key: 'boost', label: 'Boost', blurb: 'hold to go faster' },
  { key: 'bust', label: 'Buster', blurb: 'pass through lines' },
  { key: 'brake', label: 'Brake', blurb: 'hold back to slow down' },
  { key: 'slip', label: 'Slipstream', blurb: 'speed up beside a line' },
  { key: 'erase', label: 'Tidy up', blurb: 'crashed lines vanish' },
];

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Lights out', botLabel: 'Bikebot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, tilt: 3, gl: { can: glCan } });
  const { notes, status, start, hostRow, share } = kit;

  const paceBtns = PACES.map((pace) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', pace }) }, pace));
  const lengthBtns = LENGTHS.map((length) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', length }) }, `first to ${TARGETS[length]}`));
  const toyBtns = TOYS.map((toy) =>
    h('button', { class: 'btn small', type: 'button', title: toy.blurb, onclick: () => send({ type: 'settings', [toy.key]: !store.state!.settings[toy.key] } as { type: 'settings' } & Partial<Settings>) }, toy.label),
  );
  const settings = h(
    'div',
    { class: 'settings' },
    h('span', { class: 'setting' }, h('span', null, 'Pace'), paceBtns),
    h('span', { class: 'setting' }, h('span', null, 'Match'), lengthBtns),
    h('span', { class: 'setting' }, h('span', null, 'Toys'), toyBtns),
  );
  const summary = h('p', { class: 'share' });

  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet' }, h('h2', null, "Who's riding?"), hostRow, notes, status, settings, summary, start, kit.tv, kit.gl, share),
    h(
      'ol',
      { class: 'howto' },
      h('li', null, h('span', null, 'Your bike ', h('b', null, 'never stops'), ' and leaves a line of light behind it.')),
      h('li', null, h('span', null, h('b', null, 'Press an arrow'), ' and the bike goes that way on your screen. ', h('b', null, 'Hold the one behind you'), ' to brake.')),
      h('li', null, h('span', null, 'Touch ', h('b', null, 'any line or wall'), ' and you skid: turn at once or you are out. Yes, your own line counts.')),
      h('li', null, h('span', null, 'A point for ', h('b', null, 'everyone you outlast'), ', and one more when somebody hits your line.')),
      h('li', null, h('span', null, h('b', null, 'Boost'), ' to get in front. ', h('b', null, 'Bust'), ' to slip through a line. They and the brake drink from one bar.')),
      h('li', null, h('span', null, 'Dawdle and ', h('b', null, 'the walls close in'), '.')),
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const online = store.status === 'connected';
      const seated = kit.update(s, host, online);
      const enough = seated.length >= MIN_PLAYERS;
      const on = TOYS.filter((t) => s.settings[t.key]).map((t) => t.label.toLowerCase());
      settings.hidden = !host;
      summary.hidden = host;
      summary.textContent = `Pace: ${s.settings.pace} (${PACE_BLURB[s.settings.pace]}) · first to ${TARGETS[s.settings.length]} · ${on.length ? on.join(', ') : 'no toys'}`;
      paceBtns.forEach((b, i) => b.classList.toggle('primary', PACES[i] === s.settings.pace));
      lengthBtns.forEach((b, i) => b.classList.toggle('primary', LENGTHS[i] === s.settings.length));
      toyBtns.forEach((b, i) => b.classList.toggle('primary', s.settings[TOYS[i].key]));
      status.textContent = host
        ? enough
          ? `${seated.length} of ${MAX_PLAYERS} bikes. Invite friends, add a Bikebot, or just go.`
          : 'One bike is a commute, not a race. Add a Bikebot or invite a friend.'
        : `${seated.length} of ${MAX_PLAYERS} bikes. Waiting for ${nameOf(s.hostId)} to hit the lights…`;
    },
  };
}
