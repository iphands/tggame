import { ROUNDS_TO_WIN } from '../../../shared/src/constants';
import { h } from '@tggame/base/client/dom';
import { confetti } from '@tggame/base/client/fx';
import { sfx } from '../audio';
import { finaleBar, most } from '@tggame/base/party/finale';
import { isHost, nameOf, send, store } from '../store';
import { pips, type Screen } from './index';

/** The champion, and how the whole match went. */
export function finaleScreen(): Screen {
  const s0 = store.state!;
  const r = s0.result!;
  const champ = s0.players.find((p) => p.id === r.champion);
  const iWon = r.champion === s0.selfId;
  const standings = r.standings;

  const medals: Record<string, string[]> = {};
  const give = (id: string | null, text: string): void => {
    if (id) (medals[id] ??= []).push(text);
  };
  if (standings.length > 1) {
    give(most(standings, (s) => s.kos), '💥 most knockouts');
    give(most(standings, (s) => s.powers), '⚡ most power-ups');
    const neverFell = standings.filter((s) => s.falls === 0);
    if (neverFell.length === 1) give(neverFell[0].id, '🪶 never fell');
  }

  const bar = finaleBar({ send, label: 'Rematch', waitingText: (name) => `Waiting for ${name} to call the next match…` });

  const el = h(
    'section',
    { class: 'screen finale' },
    h('h2', { class: 'headline big' }, `${champ?.name ?? 'Somebody'} is champion!`),
    h(
      'p',
      { class: 'award' },
      iWon ? 'Three rounds, all yours. The ring remembers.' : `${r.rounds} rounds played. ${champ?.name ?? 'They'} took ${ROUNDS_TO_WIN} of them.`,
    ),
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
            h('span', { class: 'avatar', style: `--c:${p?.color ?? '#fff'}` }, (p?.name ?? '?').slice(0, 1).toUpperCase()),
            h(
              'span',
              { class: 'who' },
              p?.name ?? 'someone',
              p?.bot && h('i', { class: 'tag' }, 'bot'),
              h('span', { class: 'medals' }, [...(medals[st.id] ?? []), `${st.kos} knocked out · ${st.falls} fell · ${st.powers} power-ups`].join(' · ')),
            ),
            h('span', { class: 'pips' }, pips(st.wins, ROUNDS_TO_WIN)),
          );
        }),
      ),
    ),
    bar.again,
    bar.waiting,
  );

  if (iWon) {
    confetti();
    sfx.tada();
  }

  return {
    el,
    update() {
      const s = store.state!;
      bar.update(isHost(), store.status === 'connected', nameOf(s.hostId));
    },
  };
}
