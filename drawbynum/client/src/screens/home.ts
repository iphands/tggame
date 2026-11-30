/** The pictures: what is under way, today's, the built-in ones, and the player's own. */
import { h } from '@tggame/base/client/dom';
import type { Screen } from '@tggame/base/party/shell';
import { CATALOGUE } from '../../../shared/src/catalogue';
import { DAY_GOAL, cellsOn, pictureOfDay, streakOn } from '../../../shared/src/daily';
import type { Puzzle } from '../../../shared/src/puzzle';
import { sfx } from '../audio';
import { thumb } from '../png';
import { customPuzzles, loadProgress, loadStreak, removeCustom, stageOf, today } from '../store';

/** One picture to tap. */
function tile(p: Puzzle, onRemove?: () => void): HTMLElement {
  const pr = loadProgress(p);
  const stage = stageOf(pr);
  const el = h(
    'a',
    { class: `tile ${stage}`, href: `#p/${p.id}`, onclick: () => sfx.pop() },
    h('span', { class: 'tile-art' }, thumb(p, pr)),
    h('span', { class: 'tile-name' }, p.title),
    stage === 'done' ? h('span', { class: 'tile-badge' }, '✓') : stage === 'going' ? h('span', { class: 'tile-badge going' }, `${Math.floor((pr.filled / pr.total) * 100)}%`) : null,
  );
  if (onRemove) {
    el.append(
      h(
        'button',
        {
          class: 'tile-remove',
          type: 'button',
          'aria-label': `Throw away ${p.title}`,
          onclick: (e: Event) => {
            e.preventDefault();
            e.stopPropagation();
            if (confirm(`Throw away "${p.title}"? It cannot be brought back.`)) onRemove();
          },
        },
        '✕',
      ),
    );
  }
  return el;
}

const shelf = (title: string, tiles: HTMLElement[]): HTMLElement[] => (tiles.length ? [h('h2', { class: 'section-title' }, title), h('div', { class: 'shelf' }, tiles)] : []);

export function homeScreen(): Screen {
  const el = h('main', { class: 'screen home' });

  function update(): void {
    const day = today();
    const streak = loadStreak();
    const daily = CATALOGUE[pictureOfDay(day, CATALOGUE.length)];
    const dailyPr = loadProgress(daily);
    const run = streakOn(streak, day);
    const cells = Math.min(DAY_GOAL, cellsOn(streak, day));
    const counted = streak.last === day;
    const mine = customPuzzles();
    const going = [...mine, ...CATALOGUE].filter((p) => stageOf(loadProgress(p)) === 'going');

    el.replaceChildren(
      h(
        'a',
        { class: 'sheet daily', href: `#p/${daily.id}`, onclick: () => sfx.pop() },
        h('span', { class: 'tile-art' }, thumb(daily, dailyPr)),
        h(
          'span',
          { class: 'daily-words' },
          h('span', { class: 'daily-label' }, 'Picture of the day'),
          h('span', { class: 'daily-name' }, daily.title),
          h('span', { class: 'daily-streak' }, run ? `🔥 ${run} day${run === 1 ? '' : 's'} in a row` : 'Colour a little every day'),
          h('span', { class: 'daily-goal' }, counted ? 'Today counts ✓' : `${cells} of ${DAY_GOAL} cells today`),
        ),
      ),
      ...shelf('Carry on', going.map((p) => tile(p))),
      ...shelf('Pictures', CATALOGUE.map((p) => tile(p))),
      h('h2', { class: 'section-title' }, 'My pictures'),
      h(
        'div',
        { class: 'shelf' },
        h('a', { class: 'tile add', href: '#new', onclick: () => sfx.pop() }, h('span', { class: 'tile-art plus' }, '+'), h('span', { class: 'tile-name' }, 'From a photo')),
        mine.map((p) =>
          tile(p, () => {
            removeCustom(p.id);
            update();
          }),
        ),
      ),
    );
  }

  update();
  return { el, update };
}
