import { ROUND_END_MS, STAR_NOISE } from '../../../shared/src/constants';
import { houseOf } from '../../../shared/src/houses';
import { h } from '@tggame/base/client/dom';
import { sfx } from '../audio';
import { store } from '../store';
import { pals, plate, starRow } from './bits';
import { PRIZE_NAME } from './play';
import type { Screen } from './index';

/** The pause between nights: did it get home, how well, and what is next. */
export function roundScreen(): Screen {
  const s = store.state!;
  const r = s.nightResult;
  const house = houseOf(s.night, s.big);
  const home = r?.how === 'home';
  const what = PRIZE_NAME[house.prize];
  const lives = r?.lives ?? s.lives;
  const next = home ? (s.night < s.nights ? `Tomorrow night: ${houseOf(s.night + 1, s.big).title}` : 'That was the last night…') : lives > 0 ? 'Back to bed, and try again…' : 'No lives left…';
  const star = (on: boolean, text: string): HTMLElement => h('li', { class: on ? 'done' : '' }, text);
  const el = h(
    'section',
    { class: 'screen roundover' },
    h('h2', { class: 'headline big' }, home ? `They got ${what}!` : r?.how === 'dawn' ? 'The sun came up!' : 'Somebody woke up!'),
    r && home && starRow(r),
    pals(home ? 'happy' : 'itchy', home ? plate(house.prize, 116) : '…', 92),
    r &&
      h(
        'div',
        { class: 'sheet spiral' },
        h(
          'ul',
          { class: 'plan big' },
          home
            ? [star(r.stars[0], 'Into the dog bed'), star(r.stars[1], `With time to spare: ${Math.round(r.leftMs / 1000)} s left`), star(r.stars[2], `Quietly: ${r.peak}% at the loudest (under ${STAR_NOISE}%)`)]
            : [star(false, r.how === 'dawn' ? `They ran out of night. ${what[0].toUpperCase()}${what.slice(1)} is still theirs for the taking.` : 'Too much noise. Rugs on the boards, something soft under the prize, and more of you on the heavy things.')],
          h('li', { class: 'cheese' }, `Cheese: ${r.cheese} of ${r.of}`),
        ),
        h('p', { class: 'lives' }, lives > 0 ? `Lives: ${'♥'.repeat(lives)}` : 'That was the last life.'),
      ),
    h('div', { class: 'nextbar' }, h('i', { style: `animation: drain ${ROUND_END_MS}ms linear forwards` })),
    h('p', { class: 'sub' }, next),
  );
  if (home) sfx.tada();
  else sfx.lose();
  return { el, update() {} };
}
