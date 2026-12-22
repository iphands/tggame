import { CAT, DOG, PETS } from '../../../shared/src/constants';
import { h } from '@tggame/base/client/dom';
import { confetti } from '@tggame/base/client/fx';
import { most } from '@tggame/base/party/finale';
import { sfx } from '../audio';
import { portrait } from '@tggame/base/client/pals';
import { store } from '../store';
import type { Screen } from './index';

/** Two winners: the best pair of friends, and the best flea. */
export function finaleScreen(): Screen {
  const s0 = store.state!;
  const r = s0.result!;
  const name = (id: string): string => s0.players.find((p) => p.id === id)?.name ?? 'somebody';
  const best = r.bestPair;
  const mine = r.bestFlea === s0.selfId || !!best?.pair.includes(s0.selfId);

  const medals: Record<string, string[]> = {};
  const give = (id: string | null, text: string): void => {
    if (id) (medals[id] ??= []).push(text);
  };
  give(r.bestFlea || null, '🩸 best flea');
  for (const id of best?.pair ?? []) give(id, '🏅 best friends');
  give(most(r.standings, (s) => s.picked), '👅 best groomer');
  give(most(r.standings, (s) => s.jumps), '🦘 jumpiest');

  const pal = (k: 0 | 1): HTMLElement => h('figure', null, portrait(k, 'happy', 104), h('figcaption', null, PETS[k].name, h('small', null, best ? name(best.pair[k]) : '')));

  const el = h(
    'section',
    { class: 'screen finale' },
    best && h('h2', { class: 'headline big' }, `Best friends: ${name(best.pair[CAT])} & ${name(best.pair[DOG])}`),
    best && h('p', { class: 'award' }, best.bath ? `Bath time, only ${best.itch}% itchy.` : `They lasted ${Math.round(best.lastedMs / 1000)} seconds.`),
    h('div', { class: 'pals' }, pal(CAT), h('span', { class: 'amp' }, '&'), pal(DOG)),
    r.bestFlea && h('h2', { class: 'headline' }, `Best flea: ${name(r.bestFlea)}, ${r.standings[0].sips} sips`),
    h(
      'div',
      { class: 'sheet spiral' },
      h(
        'ol',
        { class: 'crew' },
        r.standings.map((st) => {
          const p = s0.players.find((x) => x.id === st.id);
          return h(
            'li',
            { class: st.id === s0.selfId ? 'me' : '' },
            h('span', { class: 'avatar', style: `--c:${p?.color ?? '#ccc'}` }, name(st.id).slice(0, 1).toUpperCase()),
            h(
              'span',
              { class: 'who' },
              name(st.id),
              p?.bot && h('i', { class: 'tag' }, 'bot'),
              h('span', { class: 'medals' }, [...(medals[st.id] ?? []), `knocked off ${st.knocked}×`, st.picked ? `got ${st.picked} fleas off` : ''].filter(Boolean).join(' · ')),
            ),
            h('b', null, `${st.sips} sips`),
          );
        }),
      ),
    ),
    h('p', { class: 'share' }, 'Back to the lobby shortly. Another go is one click from there.'),
  );

  if (mine) {
    confetti();
    sfx.tada();
  } else sfx.pop();
  return { el, update() {} };
}
