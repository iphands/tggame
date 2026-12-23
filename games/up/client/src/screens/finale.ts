import { h } from '@tggame/base/client/dom';
import { confetti } from '@tggame/base/client/fx';
import { finaleBar, most } from '@tggame/base/party/finale';
import { metres } from '../../../shared/src/constants';
import { sfx } from '../audio';
import { isHost, nameOf, send, store } from '../store';
import type { Screen } from './index';

/** Who got to the top, and how far the rest of them did. */
export function finaleScreen(): Screen {
  const s0 = store.state!;
  const r = s0.result!;
  const first = r.standings[0];
  const name = (id: string): string => s0.players.find((p) => p.id === id)?.name ?? 'Somebody';
  const color = (id: string): string => s0.players.find((p) => p.id === id)?.color ?? '#ccc';
  const secs = Math.round(r.ms / 1000);
  const faller = most(r.standings, (s) => s.falls);
  const bar = finaleBar({ send, pop: sfx.pop, label: 'To the lobby', waitingText: (host) => `Back to the lobby in a moment, or when ${host} says so.` });
  const el = h(
    'section',
    { class: 'screen finale' },
    h('h2', { class: 'headline big', style: `--c:${color(first?.id ?? '')}` }, first ? `${name(first.id)} ${r.winner ? 'made it!' : 'got highest!'}` : 'Nobody climbed'),
    h('p', { class: 'award' }, r.winner ? `All the way to the top in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : 'Nobody reached the top. The tower wins, really.'),
    h(
      'div',
      { class: 'sheet spiral' },
      h(
        'ol',
        { class: 'crew' },
        r.standings.map((st, i) => {
          const p = s0.players.find((x) => x.id === st.id);
          const fell = st.falls ? `fell off ${st.falls}×${st.id === faller ? ' (on purpose)' : ''}` : 'never fell off';
          return h(
            'li',
            { class: st.id === s0.selfId ? 'me' : '' },
            h('span', { class: 'avatar', style: `--c:${color(st.id)}` }, String(i + 1)),
            h('span', { class: 'who' }, name(st.id), p?.bot && h('i', { class: 'tag' }, 'bot'), h('span', { class: 'medals' }, `${fell} · best ${metres(st.best)} m`)),
            h('b', null, st.id === r.winner ? 'Top!' : `${metres(st.h)} m`),
          );
        }),
      ),
    ),
    bar.again,
    bar.waiting,
  );
  confetti();
  sfx.tada();
  return { el, update: () => bar.update(isHost(), store.status === 'connected', nameOf(store.state!.hostId)) };
}
