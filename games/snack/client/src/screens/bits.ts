/** Small pictures the screens around the game share. */
import { h } from '@tggame/base/client/dom';
import { CAT, DOG, portrait } from '@tggame/base/client/pals';
import { PET_NAMES } from '../../../shared/src/constants';
import type { Prize } from '../../../shared/src/houses';
import type { NightResult } from '../../../shared/src/types';
import { PRIZE_BOX, prize } from '../art';

/** Tonight's prize, on its plate. */
export function plate(kind: Prize, size = 120): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const k = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  const w = PRIZE_BOX.x1 - PRIZE_BOX.x0;
  const tall = PRIZE_BOX.y1 - PRIZE_BOX.y0;
  c.width = Math.round(size * k);
  c.height = Math.round((size * k * tall) / w);
  c.style.width = `${size}px`;
  c.className = 'plate';
  const g = c.getContext('2d')!;
  const s = c.width / w;
  g.setTransform(s, 0, 0, s, -PRIZE_BOX.x0 * s, -PRIZE_BOX.y0 * s);
  prize(g, kind);
  return c;
}

/** The two of them, with something between. */
export const pals = (mood: 'calm' | 'itchy' | 'happy', between: Node | string, size = 96): HTMLElement =>
  h('div', { class: 'pals' }, h('figure', null, portrait(CAT, mood, size), h('figcaption', null, PET_NAMES[CAT])), h('span', { class: 'amp' }, between), h('figure', null, portrait(DOG, mood, size), h('figcaption', null, PET_NAMES[DOG])));

export const starRow = (r: Pick<NightResult, 'stars'>): HTMLElement => h('span', { class: 'stars', 'aria-label': `${r.stars.filter(Boolean).length} of 3 stars` }, r.stars.map((on) => h('i', { class: on ? 'on' : '' }, '★')));
