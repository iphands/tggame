import { ROUND_END_MS, TEAMS } from '../../../shared/src/constants';
import { h } from '@tggame/base/client/dom';
import { sfx } from '../audio';
import { store } from '../store';
import { pips, type Screen } from './index';

/** The pause between rounds: which side took it, the score, and how long is left. */
export function roundScreen(): Screen {
  const s0 = store.state!;
  const rr = s0.roundResult;
  const me = s0.players.find((p) => p.id === s0.selfId);
  const won = rr && rr.winner !== -1 ? TEAMS[rr.winner] : null;
  const mine = !!rr && rr.winner >= 0 && me?.team === rr.winner;
  const why = !rr ? '' : rr.why === 'out' ? 'jailed the lot of them' : rr.why === 'left' ? 'are the only ones left' : 'had more left standing';
  const headline = won ? `${won.name} ${why}!` : 'An even fight: nobody takes it.';
  const goal = s0.settings.rounds;

  const side = (t: 0 | 1): HTMLElement =>
    h(
      'li',
      { class: me?.team === t ? 'me' : '' },
      h('span', { class: 'avatar', style: `--c:${TEAMS[t].color}` }, TEAMS[t].name.slice(0, 1)),
      h(
        'span',
        { class: 'who' },
        TEAMS[t].name,
        h(
          'span',
          { class: 'medals' },
          s0.players
            .filter((p) => p.team === t)
            .map((p) => (p.id === s0.selfId ? 'you' : p.name))
            .join(', '),
        ),
      ),
      h('span', { class: 'pips' }, pips(s0.wins[t], goal)),
    );

  const drain = h('i', { style: `animation: drain ${ROUND_END_MS}ms linear forwards` });
  const bar = h('div', { class: 'nextbar' }, drain);
  const decided = s0.wins[0] >= goal || s0.wins[1] >= goal;
  const next = h('p', { class: 'sub' }, decided ? 'The match is decided…' : 'Next round: pack your snowballs…');
  const waitingNote = h('p', { class: 'sub', hidden: true });

  const el = h(
    'section',
    { class: 'screen roundover' },
    h('h2', { class: 'headline big', style: won ? `--c:${won.color}` : '' }, headline),
    h('div', { class: 'sheet spiral' }, h('ol', { class: 'crew' }, side(0), side(1))),
    bar,
    next,
    waitingNote,
  );

  if (mine) sfx.tada();
  else sfx.pop();

  return {
    el,
    update() {
      const s = store.state!;
      const waiting = s.players.filter((p) => p.spectator && !p.watcher);
      const text = decided
        ? ''
        : waiting.some((p) => p.id === s.selfId)
          ? "You're up next: you'll be dealt onto a side for the next round."
          : waiting.length > 0
            ? `${waiting.length} waiting for the next round.`
            : '';
      waitingNote.textContent = text;
      waitingNote.hidden = !text;
    },
  };
}
