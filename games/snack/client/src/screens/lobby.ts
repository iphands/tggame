import { CAGE_MS, LEVELS, MAX_PLAYERS, MIN_CREW, MIN_PLAYERS, NIGHTS_CHOICES, PET_NAMES } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { glCan } from '../gl/renderer';
import { isHost, nameOf, send, store, watching } from '../store';
import { howto, lobbyKit } from '@tggame/base/party/lobby';
import { pals, plate } from './bits';
import type { Screen } from './index';

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Lights out!', botLabel: 'Bot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, gl: { can: glCan } });
  const { notes, status, start, hostRow, share } = kit;

  const nightBtns = NIGHTS_CHOICES.map((n) => h('button', { class: 'btn small', type: 'button', 'data-nights': String(n), onclick: () => send({ type: 'settings', nights: n }) }, `${n} nights`));
  const levelLabel: Record<string, string> = { low: 'Like logs', med: 'Normally', high: 'Lightly' };
  const levelBtns = LEVELS.map((k) => h('button', { class: 'btn small', type: 'button', 'data-level': k, onclick: () => send({ type: 'settings', level: k }) }, levelLabel[k]));
  const settings = h('div', { class: 'settings' }, h('span', { class: 'setting' }, h('span', null, 'Play'), nightBtns), h('span', { class: 'setting' }, h('span', null, 'Humans sleep'), levelBtns));
  const [jean, obie] = PET_NAMES;

  const el = h(
    'section',
    { class: 'screen lobby' },
    pals('calm', plate('chicken', 104), 100),
    h('div', { class: 'sheet spiral' }, h('h2', null, 'Who is on the job?'), hostRow, notes, status, settings, start, kit.tv, kit.gl, share),
    howto(
      [h('b', null, jean), ' climbs, ', h('b', null, obie), ' carries, and they have a plan. You are ', h('b', null, 'the mice'), ' who make it work. Everybody is on the same side.'],
      ['Every night: get the prize into the ', h('b', null, 'dog bed'), ' before the humans wake or the sun comes up. If it goes wrong, you ', h('b', null, 'try that night again'), '.'],
      [h('b', null, 'GRAB'), ' something (Space) and carry it to its ', h('b', null, 'dashed outline'), '. One mouse can drag a heavy thing, but it scrapes. Together you lift it, and that is silent.'],
      ['They run their own errands, and stop when they need you: look at the ', h('b', null, 'bubble'), ' over their heads. A shut door is no trouble for a mouse, but they need you to hold it.'],
      [h('b', null, 'Noise'), ' wakes the house: crashes, squeaky boards, scraping, and the patter of running feet. Put rugs on the boards, and go on ', h('b', null, 'TIPTOE'), ' (Shift) over bare ones, and whenever it is getting loud. Eating ', h('b', null, 'cheese'), ' quiets things down: save it for after a crash.'],
      ['The stairs creak, and then the light comes on. ', h('b', { class: 'run' }, 'FREEZE!'), ' Nobody who keeps still is ever seen. Whoever is caught sits in the ', h('b', null, 'cage'), ` for ${CAGE_MS / 1000} seconds, unless a friend comes and touches it.`],
      [`When the prize gets stuck, gather round ${obie} and `, h('b', { class: 'hold' }, 'HEAVE'), '.'],
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const seated = kit.update(s, host, store.status === 'connected');
      const { nights, level } = s.settings;
      settings.hidden = !host;
      nightBtns.forEach((b, i) => b.classList.toggle('primary', NIGHTS_CHOICES[i] === nights));
      levelBtns.forEach((b, i) => b.classList.toggle('primary', LEVELS[i] === level));
      const short = seated.length < MIN_CREW ? ' Bots will make up the crew.' : '';
      status.textContent = host ? `${seated.length} of ${MAX_PLAYERS} in.${short} Invite friends, then start!` : `${seated.length} of ${MAX_PLAYERS} in. Waiting for ${nameOf(s.hostId)} to start…`;
    },
  };
}
