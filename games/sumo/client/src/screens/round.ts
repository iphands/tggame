import { ROUND_END_MS, ROUNDS_TO_WIN } from '../../../shared/src/constants';
import { h } from '@tggame/base/client/dom';
import { sfx } from '../audio';
import { store } from '../store';
import { pips, type Screen } from './index';

/** The pause between rounds: who took it, who is close to taking the match, and how long is left. */
export function roundScreen(): Screen {
  const s0 = store.state!;
  const rr = s0.roundResult;
  const winner = rr?.winner ? s0.players.find((p) => p.id === rr.winner) : null;
  const mine = !!winner && winner.id === s0.selfId;

  const headline = winner ? (mine ? 'You take the round!' : `${winner.name} takes the round!`) : 'Nobody — they went out together!';

  const crew = h(
    'ol',
    { class: 'crew' },
    s0.players
      .filter((p) => !p.spectator)
      .map((p) =>
        h(
          'li',
          { class: p.id === s0.selfId ? 'me' : '' },
          h('span', { class: 'avatar', style: `--c:${p.color}` }, p.name.slice(0, 1).toUpperCase()),
          h('span', { class: 'who' }, p.name, p.bot && h('i', { class: 'tag' }, 'bot')),
          h('span', { class: 'pips' }, pips(p.wins, ROUNDS_TO_WIN)),
        ),
      ),
  );

  // the bar drains over the pause, however the server counts it
  const drain = h('i', { style: `animation: drain ${ROUND_END_MS}ms linear forwards` });
  const bar = h('div', { class: 'nextbar' }, drain);
  const next = h('p', { class: 'sub' }, rr && (s0.players.find((p) => p.id === rr.winner)?.wins ?? 0) >= ROUNDS_TO_WIN ? 'The match is decided — the champion is next…' : 'Next round stepping in…');

  const el = h('section', { class: 'screen roundover' }, h('h2', { class: 'headline big' }, headline), h('div', { class: 'sheet spiral' }, crew), bar, next);

  if (mine) {
    sfx.tada();
  } else sfx.pop();

  return {
    el,
    update() {
      // the state only changes when the phase does; nothing to redo while the bar drains
    },
  };
}
