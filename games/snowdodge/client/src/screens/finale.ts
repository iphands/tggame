import { TEAMS } from '../../../shared/src/constants';
import { h } from '@tggame/base/client/dom';
import { confetti } from '@tggame/base/client/fx';
import { sfx } from '../audio';
import { most } from '@tggame/base/party/finale';
import { store } from '../store';
import { pips, type Screen } from './index';

/** The winning side, and how everybody played. */
export function finaleScreen(): Screen {
  const s0 = store.state!;
  const r = s0.result!;
  const team = TEAMS[r.winner];
  const me = s0.players.find((p) => p.id === s0.selfId);
  const iWon = me?.team === r.winner;
  const standings = r.standings;
  const goal = s0.settings.rounds;

  const medals: Record<string, string[]> = {};
  const give = (id: string | null, text: string): void => {
    if (id) (medals[id] ??= []).push(text);
  };
  if (standings.length > 1) {
    give(most(standings, (s) => s.hits), '🎯 best arm');
    give(most(standings, (s) => s.catches), '🧤 safe hands');
    give(most(standings, (s) => s.frees), '🔓 jailbreaker');
    const clean = standings.filter((s) => s.outs === 0);
    if (clean.length === 1) give(clean[0].id, '❄️ never hit');
  }

  const el = h(
    'section',
    { class: 'screen finale' },
    h('h2', { class: 'headline big', style: `--c:${team.color}` }, `Team ${team.name} wins!`),
    h('p', { class: 'award' }, `${TEAMS[0].name} ${r.wins[0]} – ${r.wins[1]} ${TEAMS[1].name}, in ${r.rounds} rounds. ${iWon ? 'Well thrown!' : ''}`),
    h(
      'div',
      { class: 'sheet spiral' },
      h(
        'ol',
        { class: 'crew' },
        standings.map((st) => {
          const p = s0.players.find((x) => x.id === st.id);
          return h(
            'li',
            { class: st.id === s0.selfId ? 'me' : '' },
            h('span', { class: 'avatar', style: `--c:${TEAMS[st.team].color}` }, (p?.name ?? '?').slice(0, 1).toUpperCase()),
            h(
              'span',
              { class: 'who' },
              p?.name ?? 'someone',
              p?.bot && h('i', { class: 'tag' }, 'bot'),
              h('span', { class: 'medals' }, [...(medals[st.id] ?? []), `${st.hits} hits · ${st.catches} caught · ${st.outs} times jailed`].join(' · ')),
            ),
            h('span', { class: 'pips' }, pips(r.wins[st.team], goal)),
          );
        }),
      ),
    ),
    // no rematch button: the server counts itself out and the lobby takes everybody back,
    // where starting a new match is one click
    h('p', { class: 'share' }, 'Match over — back to the lobby shortly. Starting a new match is one click.'),
  );

  if (iWon) {
    confetti();
    sfx.tada();
  } else if (me && me.team >= 0) sfx.lose();

  return {
    el,
    // nothing re-renders here: the results are fixed once built, and the carry to the lobby is a
    // phase change, which rebuilds the screen
    update() {},
  };
}
