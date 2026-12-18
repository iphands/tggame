import { BOT_SKILL_LEVELS, MAX_PLAYERS, MIN_PLAYERS, ROUND_GOALS } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { glCan } from '../gl/renderer';
import { isHost, nameOf, send, store, watching } from '../store';
import { lobbyKit } from '@tggame/base/party/lobby';
import type { Screen } from './index';

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Start the match', botLabel: 'Bot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, gl: { can: glCan } });
  const { notes, status, start, hostRow, share } = kit;

  // how many round wins take the match: the host chooses, everybody else sees the choice
  const goalBtns = ROUND_GOALS.map((n) =>
    h('button', { class: 'btn small', type: 'button', 'data-rounds': String(n), onclick: () => send({ type: 'settings', rounds: n }) }, `First to ${n}`),
  );
  // how sharp the bots are: the host chooses, everybody else reads it in the summary
  const skillLabel: Record<string, string> = { low: 'Easy', med: 'Normal', high: 'Hard' };
  const skillBtns = BOT_SKILL_LEVELS.map((k) =>
    h('button', { class: 'btn small', type: 'button', 'data-skill': k, onclick: () => send({ type: 'settings', botSkill: k }) }, skillLabel[k]),
  );
  const settings = h('div', { class: 'settings' }, h('span', { class: 'setting' }, h('span', null, 'Match'), goalBtns), h('span', { class: 'setting' }, h('span', null, 'Bots'), skillBtns));
  const summary = h('p', { class: 'share' });

  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet spiral' }, h('h2', null, 'Who wants a snowball fight?'), notes, status, settings, summary, hostRow, start, kit.tv, kit.gl, share),
    h(
      'ol',
      { class: 'howto' },
      h('li', null, 'Two teams, ', h('b', null, 'Frost'), ' and ', h('b', null, 'Ember'), ', either side of a fence. Bots even the sides up.'),
      h('li', null, h('b', null, 'Stand still'), ' for a moment to pack a snowball.'),
      h('li', null, h('b', null, 'Touch their side'), ' (or click) to throw it there. Hold first to wind up: a faster, flatter throw.'),
      h('li', null, 'A ball lands where its ', h('b', null, 'shadow'), ' is. Get out from under it! ', h('b', null, 'DIVE'), ' (or Shift) gets you out fast.'),
      h('li', null, h('b', null, 'CATCH'), ' (or Space) as it comes down on you: the thrower goes to jail and a teammate comes back.'),
      h('li', null, 'Hit? You go to ', h('b', null, 'jail'), ' behind their back line. Hit one of them from there and you are free.'),
      h('li', null, 'Jail the whole other team to take the round. The back lines ', h('b', null, 'creep in'), ' if it drags on.'),
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const online = store.status === 'connected';
      const seated = kit.update(s, host, online);
      const goal = s.settings.rounds;
      const skill = s.settings.botSkill;
      // the clause promises opponents: only say it when a bot will actually play. balance() lets a
      // lone bot among even (>= 2) humans go and adds none, but an odd count evenings with one, and
      // a dropped seat's body is steered by a bot all the same.
      const humans = seated.filter((p) => !p.bot).length;
      const bots = seated.length - humans;
      const botPlay = seated.some((p) => !p.connected)
        || (bots > 0 ? !(bots === 1 && humans % 2 === 0 && humans >= 2) : humans % 2 === 1);
      settings.hidden = !host;
      summary.textContent = `First team to ${goal} round wins takes the match${botPlay ? `, against ${skillLabel[skill]} bots` : ''}.`;
      goalBtns.forEach((b, i) => b.classList.toggle('primary', ROUND_GOALS[i] === goal));
      skillBtns.forEach((b, i) => b.classList.toggle('primary', BOT_SKILL_LEVELS[i] === skill));
      const sides = seated.length <= 1 ? 'A bot takes the other side.' : 'Sides are dealt when it starts, and bots even them up.';
      status.textContent = host
        ? `${seated.length} of ${MAX_PLAYERS} in. ${sides} Add bots or invite friends, then start!`
        : `${seated.length} of ${MAX_PLAYERS} in. Waiting for ${nameOf(s.hostId)} to start…`;
    },
  };
}
