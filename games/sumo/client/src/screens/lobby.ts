import { KNOCKBACKS_OFFERED, KNOCKBACK_BLURB, KNOCKBACK_LABEL, MAX_PLAYERS, MIN_PLAYERS, ROUNDS_TO_WIN } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { glCan } from '../gl/renderer';
import { isHost, nameOf, send, store, watching } from '../store';
import { howto, lobbyKit } from '@tggame/base/party/lobby';
import type { Screen } from './index';

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Start the match', botLabel: 'Rival', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, gl: { can: glCan } });
  const { notes, status, start, hostRow, share } = kit;

  // how a bump is shared out: the host chooses, everybody else sees the choice; with one rule on offer nobody is asked
  const kbChoice = KNOCKBACKS_OFFERED.length > 1;
  const kbBtns = KNOCKBACKS_OFFERED.map((kb) =>
    h(
      'button',
      { class: 'btn small', type: 'button', 'data-kb': kb, title: KNOCKBACK_BLURB[kb], onclick: () => send({ type: 'settings', knockback: kb }) },
      KNOCKBACK_LABEL[kb],
    ),
  );
  // whether the table gets bumpers as the round goes on: the same story
  const BUMPER_ON = [true, false] as const;
  const bumperBtns = BUMPER_ON.map((on) =>
    h(
      'button',
      {
        class: 'btn small',
        type: 'button',
        'data-bumpers': on ? 'on' : 'off',
        title: on
          ? 'Pinball bumpers drop onto the ring once it starts to close, and fire whoever touches them'
          : 'A plain ring, the way it has always been',
        onclick: () => send({ type: 'settings', bumpers: on }),
      },
      on ? 'On' : 'Off',
    ),
  );
  const settings = h(
    'div',
    { class: 'settings' },
    kbChoice && h('span', { class: 'setting' }, h('span', null, 'Knockback'), kbBtns),
    h('span', { class: 'setting' }, h('span', null, 'Bumpers'), bumperBtns),
  );
  const summary = h('p', { class: 'share' });

  const el = h(
    'section',
    { class: 'screen lobby' },
    h(
      'div',
      { class: 'sheet spiral' },
      h('h2', null, "Who's stepping up?"),
      hostRow,
      notes,
      status,
      settings,
      summary,
      start,
      kit.tv,
      kit.gl,
      share,
    ),
    howto(
      [h('b', null, 'Drag'), ' (or point the mouse, or use WASD) to steer your body.'],
      [h('b', null, 'DASH'), ' — the button, or Space — to lunge at your rival.'],
      ['Shove everybody else ', h('b', null, 'past the rim'), '. Last one in the ring wins the round.'],
      ['The ring ', h('b', null, 'starts closing'), ' after a while, and it will not wait for you.'],
      ['Once it does, ', h('b', null, 'bumpers'), ' drop onto the clay — they fire whoever touches them.'],
      [h('b', null, 'Power-ups'), ': Heavy, Grease, Overcharge, Feather. Grab them before your rivals do.'],
      [h('b', null, 'Hold the middle'), ', then charge: the nearer the rim and the slower you are, the harder you fly.'],
      [h('b', null, `First to ${ROUNDS_TO_WIN} round wins`), ' takes the match. Bots fill any empty seats.'],
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const online = store.status === 'connected';
      const seated = kit.update(s, host, online);
      const kb = s.settings.knockback;
      const bump = s.settings.bumpers;
      settings.hidden = !host;
      summary.textContent = `${host || !kbChoice ? '' : `${KNOCKBACK_LABEL[kb]}: `}${KNOCKBACK_BLURB[kb]} — bumpers ${bump ? 'on' : 'off'}`;
      kbBtns.forEach((b, i) => b.classList.toggle('primary', KNOCKBACKS_OFFERED[i] === kb));
      bumperBtns.forEach((b, i) => b.classList.toggle('primary', BUMPER_ON[i] === bump));
      status.textContent = host
        ? `${seated.length} of ${MAX_PLAYERS} in the ring. Play alone, add a Rival or invite friends, then start the match!`
        : `${seated.length} of ${MAX_PLAYERS} in the ring. Waiting for ${nameOf(s.hostId)} to start…`;
    },
  };
}