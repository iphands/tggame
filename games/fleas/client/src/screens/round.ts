import { CAT, DOG, PETS, ROUND_END_MS } from '../../../shared/src/constants';
import { h } from '@tggame/base/client/dom';
import { sfx } from '../audio';
import { portrait } from '@tggame/base/client/pals';
import { store } from '../store';
import type { Screen } from './index';

/** The pause between rounds: did they make it to bath time, who drank what, and how long is left. */
export function roundScreen(): Screen {
  const s0 = store.state!;
  const r = s0.roundResult;
  const name = (id: string): string => (id === s0.selfId ? 'you' : (s0.players.find((p) => p.id === id)?.name ?? 'nobody'));
  const color = (id: string): string => s0.players.find((p) => p.id === id)?.color ?? '#ccc';
  const wasPet = !!r?.pair.includes(s0.selfId);
  const wasFlea = !!r?.drank.some((d) => d.id === s0.selfId);
  const mood = r?.bath ? 'happy' : 'itchy';

  const pal = (k: 0 | 1): HTMLElement =>
    h('figure', null, portrait(k, mood, 88), h('figcaption', null, PETS[k].name, h('small', null, r ? `${name(r.pair[k])} · ${r.picked[k]} off` : '')));

  const waitingNote = h('p', { class: 'sub', hidden: true });
  const more = s0.round < s0.rounds;
  const el = h(
    'section',
    { class: 'screen roundover' },
    h('h2', { class: 'headline big' }, r?.bath ? '🛁 Bath time! They made it!' : 'Too itchy! The fleas win!'),
    h('p', { class: 'award' }, r ? (r.bath ? `Only ${r.itch}% itchy at the end.` : `They lasted ${Math.round(r.lastedMs / 1000)} seconds.`) : ''),
    h('div', { class: 'pals' }, pal(CAT), h('span', { class: 'amp' }, '&'), pal(DOG)),
    h(
      'div',
      { class: 'sheet spiral' },
      h(
        'ol',
        { class: 'crew' },
        (r?.drank ?? []).slice(0, 5).map((d) =>
          h('li', { class: d.id === s0.selfId ? 'me' : '' }, h('span', { class: 'avatar', style: `--c:${color(d.id)}` }, name(d.id).slice(0, 1).toUpperCase()), h('span', { class: 'who' }, name(d.id)), h('b', null, `${d.sips} sips`)),
        ),
      ),
    ),
    h('div', { class: 'nextbar' }, h('i', { style: `animation: drain ${ROUND_END_MS}ms linear forwards` })),
    h('p', { class: 'sub' }, more ? `Round ${s0.round + 1} of ${s0.rounds} is next…` : 'That was the last round…'),
    waitingNote,
  );

  if (r && ((wasPet && r.bath) || (wasFlea && !r.bath))) sfx.tada();
  else if (wasPet || wasFlea) sfx.lose();
  else sfx.pop();

  return {
    el,
    update() {
      const s = store.state!;
      const me = s.players.find((p) => p.id === s.selfId);
      waitingNote.hidden = !(me?.spectator && !me.watcher && s.round < s.rounds);
      waitingNote.textContent = "You're in for the next round.";
    },
  };
}
