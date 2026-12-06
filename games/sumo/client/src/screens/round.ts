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
  const decided = !!(rr && (s0.players.find((p) => p.id === rr.winner)?.wins ?? 0) >= ROUNDS_TO_WIN);
  const next = h('p', { class: 'sub' }, decided ? 'The match is decided — the champion is next…' : 'Next round stepping in…');
  // someone can join (and a bot can make room for them) while the bar drains, so this is kept live
  const waitingNote = h('p', { class: 'sub', hidden: true });

  const el = h(
    'section',
    { class: 'screen roundover' },
    h('h2', { class: 'headline big' }, headline),
    h('div', { class: 'sheet spiral' }, crew),
    bar,
    next,
    waitingNote,
  );

  if (mine) {
    sfx.tada();
  } else sfx.pop();

  return {
    el,
    update() {
      const s = store.state!;
      const waiting = s.players.filter((p) => p.spectator && !p.watcher);
      const text = decided
        ? ''
        : waiting.some((p) => p.id === s.selfId)
          ? "You're up next — you'll step in for the next round."
          : waiting.length > 0
            ? `${waiting.length} waiting for the next round.`
            : '';
      waitingNote.textContent = text;
      waitingNote.hidden = !text;
    },
  };
}
