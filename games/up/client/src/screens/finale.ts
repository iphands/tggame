import { h } from '@tggame/base/client/dom';
import { confetti } from '@tggame/base/client/fx';
import { finaleBar } from '@tggame/base/party/finale';
import { metres } from '../../../shared/src/constants';
import type { Pose } from '../art/cats';
import { catPicture } from '../art/picture';
import { sfx } from '../audio';
import { awards } from '../awards';
import { isHost, nameOf, send, store } from '../store';
import type { Screen } from './index';

/** Who got to the top, how far the rest did, and a prize for everybody. */
export function finaleScreen(): Screen {
  const s0 = store.state!;
  const r = s0.result!;
  const first = r.standings[0];
  const of = (id: string) => s0.players.find((p) => p.id === id);
  const name = (id: string): string => of(id)?.name ?? 'Somebody';
  const color = (id: string): string => of(id)?.color ?? '#cccccc';
  const took = (ms: number): string => `${Math.floor(Math.round(ms / 1000) / 60)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}`;
  const tops = r.standings.filter((st) => st.ms !== null).length;
  const prizes = new Map(awards(r.standings).map((a) => [a.id, a]));
  const photo = (id: string, size: number, pose: Pose): HTMLElement => {
    const pic = catPicture(size);
    pic.draw(of(id)?.look ?? 0, color(id), pose, 0, id === first?.id ? 'smug' : undefined);
    return pic.el;
  };
  const wins = of(first?.id ?? '')?.wins ?? 0;
  const bar = finaleBar({ send, pop: sfx.pop, label: 'To the lobby', waitingText: (host) => `Back to the lobby in a moment, or when ${host} says so.` });
  const el = h(
    'section',
    { class: 'screen finale' },
    h('h2', { class: 'headline big', style: `--c:${color(first?.id ?? '')}` }, first ? `${name(first.id)} ${r.winner ? 'wins!' : 'got highest!'}` : 'Nobody climbed'),
    first && photo(first.id, 150, 'jump'),
    h('p', { class: 'award' }, r.winner ? `All the way up in ${took(first.ms ?? 0)}, and one glass of water down.${tops > 1 ? ` ${tops} cats made it to the top.` : ''}${wins > 1 ? ` That is ${wins} wins.` : ''}` : 'Nobody reached the top. The glass is safe, for now.'),
    h(
      'div',
      { class: 'sheet spiral' },
      h(
        'ol',
        { class: 'crew' },
        r.standings.map((st, i) => {
          const prize = prizes.get(st.id)!;
          return h(
            'li',
            { class: st.id === s0.selfId ? 'me' : '' },
            h('span', { class: 'rank' }, String(i + 1)),
            photo(st.id, 58, i ? 'idle' : 'paw'),
            h('span', { class: 'who' }, name(st.id), of(st.id)?.bot && h('i', { class: 'tag' }, 'bot'), h('span', { class: 'medals' }, h('b', null, prize.name), `: ${prize.why}`)),
            h('b', null, st.ms !== null ? `Top! ${took(st.ms)}` : `${metres(st.h)} m`),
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
