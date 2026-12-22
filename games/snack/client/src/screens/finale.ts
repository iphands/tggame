import { houseOf } from '../../../shared/src/houses';
import { h } from '@tggame/base/client/dom';
import { confetti } from '@tggame/base/client/fx';
import { most } from '@tggame/base/party/finale';
import { sfx } from '../audio';
import { store } from '../store';
import { pals, plate, starRow } from './bits';
import type { Screen } from './index';

/** Everything they carried off, how well, and who did what. */
export function finaleScreen(): Screen {
  const s0 = store.state!;
  const r = s0.result!;
  const name = (id: string): string => s0.players.find((p) => p.id === id)?.name ?? 'somebody';
  const got = r.nights.filter((n) => n?.how === 'home');
  const stars = got.reduce((n, x) => n + x.stars.filter(Boolean).length, 0);

  const medals: Record<string, string[]> = {};
  const give = (id: string | null, text: string): void => {
    if (id) (medals[id] ??= []).push(text);
  };
  give(most(r.standings, (s) => s.jobs), '💪 hardest worker');
  give(most(r.standings, (s) => s.cheese), '🧀 most cheese');
  give(most(r.standings, (s) => s.rescues), '🗝️ best rescuer');
  give(most(r.standings, (s) => s.spotted), '🔦 most seen');
  give(most(r.standings, (s) => s.squeaks), '🎺 noisiest feet');
  give(most(r.standings, (s) => s.bonks), '🌀 vacuum’s best friend');

  const el = h(
    'section',
    { class: 'screen finale' },
    h('h2', { class: 'headline big' }, r.all ? 'What a feast!' : got.length ? 'Not a bad haul!' : 'Straight to bed!'),
    h('p', { class: 'award' }, `${got.length} of ${s0.nights} prizes, ${stars} of ${s0.nights * 3} stars.`),
    pals(got.length ? 'happy' : 'calm', '&', 100),
    got.length > 0 && h('div', { class: 'haul' }, got.map((n) => h('figure', null, plate(houseOf(n.no, false).prize, 92), starRow(n)))),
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
            h('span', { class: 'who' }, name(st.id), p?.bot && h('i', { class: 'tag' }, 'bot'), h('span', { class: 'medals' }, [...(medals[st.id] ?? []), `${st.cheese} cheese`, st.spotted ? `seen ${st.spotted}×` : 'never seen'].join(' · '))),
            h('b', null, `${st.jobs} ${st.jobs === 1 ? 'job' : 'jobs'}`),
          );
        }),
      ),
    ),
    h('p', { class: 'share' }, 'Back to the lobby shortly. Another go is one click from there.'),
  );
  if (r.all) confetti();
  if (got.length) sfx.tada();
  else sfx.lose();
  return { el, update() {} };
}
