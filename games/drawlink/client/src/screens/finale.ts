import { sfx } from '../audio';
import { chatPanel } from '../chat';
import { h, tilt } from '@tggame/base/client/dom';
import { confetti } from '@tggame/base/client/fx';
import { finaleBar } from '@tggame/base/party/finale';
import { isHost, nameOf, send, store } from '../store';
import { headline } from '../standings';
import type { Screen } from './index';

/** Final standings: equal scores share a place. */
export function finaleScreen(): Screen {
  const s0 = store.state!;
  const ranked = s0.players.filter((p) => !p.spectator).sort((a, b) => b.score - a.score);
  const place = (score: number) => ranked.findIndex((p) => p.score === score) + 1;
  const top = ranked[0];
  const bar = finaleBar({ send, label: 'Play again', waitingText: (name) => `Waiting for ${name} to deal the next game…` });
  const chat = chatPanel();

  const el = h(
    'section',
    { class: 'screen finale' },
    h('h2', { class: 'headline big' }, headline(ranked, s0.selfId)),
    h(
      'ol',
      { class: 'ranking sheet spiral' },
      ranked.map((p) =>
        h(
          'li',
          {
            // no medal and no crown for a game in which nobody scored
            class: `rank${p.score > 0 ? ` rank-${place(p.score)}` : ''}${p.id === s0.selfId ? ' me' : ''}`,
            style: `--tilt:${tilt(p.id, 0.8)}deg`,
          },
          h('span', { class: 'rank-no' }, place(p.score)),
          h('span', { class: 'avatar', style: `--c:${p.color}` }, p.name.slice(0, 1).toUpperCase()),
          h('span', { class: 'rank-name' }, p.name, p.bot && h('i', { class: 'tag' }, 'bot')),
          h('span', { class: 'rank-score' }, p.score),
        ),
      ),
    ),
    bar.again,
    bar.waiting,
    h('div', { class: 'lobby-chat' }, chat.el),
  );

  if (top && top.score > 0) {
    confetti();
    sfx.tada();
  }

  return {
    el,
    update() {
      const s = store.state!;
      bar.update(isHost(), store.status === 'connected', nameOf(s.hostId));
      chat.update();
    },
  };
}
