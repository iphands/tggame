import { BOT_SKILL_LEVELS, CAT, DOG, MAX_PLAYERS, MIN_FLEAS, MIN_PLAYERS, PETS, TURNS } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { glCan } from '../gl/renderer';
import { portrait } from '@tggame/base/client/pals';
import { isHost, nameOf, send, store, watching } from '../store';
import { howto, lobbyKit } from '@tggame/base/party/lobby';
import type { Screen } from './index';

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Start itching', botLabel: 'Bot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, gl: { can: glCan } });
  const { notes, status, start, hostRow, share } = kit;

  const turnWord = (n: number): string => (n === 1 ? 'One turn each' : 'Two turns each');
  const turnBtns = TURNS.map((n) => h('button', { class: 'btn small', type: 'button', 'data-turns': String(n), onclick: () => send({ type: 'settings', turns: n }) }, turnWord(n)));
  const skillLabel: Record<string, string> = { low: 'Easy', med: 'Normal', high: 'Hard' };
  const skillBtns = BOT_SKILL_LEVELS.map((k) => h('button', { class: 'btn small', type: 'button', 'data-skill': k, onclick: () => send({ type: 'settings', botSkill: k }) }, skillLabel[k]));
  const settings = h('div', { class: 'settings' }, h('span', { class: 'setting' }, h('span', null, 'As a pet'), turnBtns), h('span', { class: 'setting' }, h('span', null, 'Bots'), skillBtns));
  const summary = h('p', { class: 'share' });
  const [jean, obie] = [PETS[CAT].name, PETS[DOG].name];

  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'pals' }, h('figure', null, portrait(CAT, 'calm', 104), h('figcaption', null, jean)), h('span', { class: 'amp' }, '&'), h('figure', null, portrait(DOG, 'calm', 104), h('figcaption', null, obie))),
    h('div', { class: 'sheet spiral' }, h('h2', null, "Who's feeling itchy?"), hostRow, notes, status, settings, summary, start, kit.tv, kit.gl, share),
    howto(
      [h('b', null, jean), ' and ', h('b', null, obie), ' are best friends. Two players are them; ', h('b', null, 'everybody else is a flea'), '. The pair changes every round.'],
      ['Fleas: hold ', h('b', null, 'DRINK'), ' (Space) to sip. It scores, and makes them itch. Fur runs dry, so keep moving. ', h('b', null, 'JUMP'), ' (Shift) gets you to the other one.'],
      ['Pets: you share one itch meter, and ', h('b', null, "you can't reach your own back"), '. Get your nose to your friend and ', h('b', null, 'LICK'), ' or ', h('b', null, 'NUZZLE'), ' (Space). ', h('b', null, 'SCRATCH'), ' (Shift) does your own neck.'],
      [h('b', { class: 'run' }, 'Red ring'), `: ${jean}'s lick takes every flea in it. Run!`],
      [h('b', { class: 'hold' }, 'Yellow ring'), ': a nuzzle or a scratch takes only fleas that are busy. Let go of everything and ', h('b', null, 'hold on'), '.'],
      [`When the tap is ready, ${obie} drags the hose to it and ${jean} turns it on. Stand in the ring together: a soak clears you both.`],
      ['Last until ', h('b', null, 'bath time'), ' and the pets win the round. Fill the meter and the fleas do.'],
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const seated = kit.update(s, host, store.status === 'connected');
      const { turns, botSkill } = s.settings;
      const people = seated.filter((p) => !p.bot).length;
      settings.hidden = !host;
      turnBtns.forEach((b, i) => b.classList.toggle('primary', TURNS[i] === turns));
      skillBtns.forEach((b, i) => b.classList.toggle('primary', BOT_SKILL_LEVELS[i] === botSkill));
      const rounds = people <= 1 ? 2 * turns + 1 : people === 2 ? 2 * turns : Math.ceil((people * turns) / 2);
      summary.textContent =
        people <= 1 ? `${rounds} rounds: as ${jean}, as ${obie}, and as a flea.` : people === 2 ? `${rounds} rounds: the two of you against the fleas, swapping over.` : `${rounds} rounds, a minute each, so that everybody is a pet.`;
      const short = seated.length < MIN_FLEAS + 2 ? ' Bots will make up the fleas.' : '';
      status.textContent = host ? `${seated.length} of ${MAX_PLAYERS} in.${short} Invite friends, then start!` : `${seated.length} of ${MAX_PLAYERS} in. Waiting for ${nameOf(s.hostId)} to start…`;
    },
  };
}
