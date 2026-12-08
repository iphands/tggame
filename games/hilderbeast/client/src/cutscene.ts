/**
 * The catch: for as long as the server holds the round still, every screen shows Hilder biting
 * the Cousin she caught and the Cousin turning (into a Beast, or in Escape a ghost), with one
 * of her sayings slammed up over the top almost at once, big, in the middle.
 */
import { h, reducedMotion } from '@tggame/base/client/dom';
import { CUTSCENE_MS } from '../../shared/src/constants';
import { drawBeast, drawCousin, drawGhost } from './art';
import { sfx } from './audio';
import { hilderSvg } from './hilder';

/** What Hilder says. One of these is slammed up with every catch. */
export const SAYINGS = [
  "That's SOMETHING BAD",
  'Now quit it!',
  'Byyyeee',
  'You nearly collapsed',
  'You fell out!',
  'What in the dog?',
  'Now GET OUT!!',
  "I don't know about all that",
  'I aint fooling with all that',
  "I'm not doin this anymore",
  'Rebeccer!',
  'Go to the Walmarts',
  'Yall dont even know who came in',
  'What?!',
  'Look yall need to find my three towels I brought',
  'Now wait a minute',
  'Go to Hawii-aahh',
  "It's gone be too much",
  "Look I'm tryin to get a glass of whater",
  "Y'all leave me alone",
  "I'm loading mah car with mah stuff",
  'Wow, what a woman',
  "And I don't need to be sittin there",
  "That's whachu need to do",
  "I'm gone add you my prayer list Arlene",
  "I was thinking SHAZAM! I'm going!",
  'Talk about something crazy',
  'I KNOW IT',
  'Now quit foolin with that',
  "You better not fix where I caint turn it back on",
  "Don't be doin it like that",
  'Well yeah!!',
  "That's something terrible",
  'You kiddin!',
  "That's perfik",
  "I'm horrified",
  "That's hideous",
  "Hell no, you know I don't eat anything like that",
];

/** When, in the 4 seconds, she bites and when the Cousin turns. Her say comes first, early, over the top of the bite. */
const BITE_AT_MS = [1080, 1440];
const TURN_AT_MS = 1860;
const SAY_AT_MS = 450;

export type Catch = {
  /** Who caught and who was caught, as they should be named on this screen. */
  beast: string;
  victim: string;
  beastColor: string;
  victimColor: string;
  /** Which Cousin the caught one looks like (`COUSIN_NAMES`). */
  victimLook: number;
  /** Escape: the Cousin becomes a ghost, not a Beast. */
  ghost: boolean;
  /** The same on every screen for the same catch, so everyone reads the same saying. */
  seed: number;
  /** It was us. */
  mine: boolean;
};

/** The saying for this catch, picked by `seed`. */
export function sayingFor(seed: number): string {
  return SAYINGS[Math.abs(Math.floor(seed)) % SAYINGS.length];
}

let showing: { el: HTMLElement; raf: number; timers: number[] } | null = null;

/** Is a catch being shown? */
export const cutsceneOn = (): boolean => showing !== null;

export function endCutscene(): void {
  if (!showing) return;
  cancelAnimationFrame(showing.raf);
  showing.timers.forEach((t) => clearTimeout(t));
  showing.el.remove();
  showing = null;
}

/** Play the catch over `host`. A catch that arrives while another is playing takes its place. */
export function playCutscene(host: HTMLElement, c: Catch): void {
  endCutscene();
  const saying = sayingFor(c.seed);
  const picture = h('div', { class: 'cs-pic' });
  // our own drawing, in a colour from the game's own list: safe to set as markup
  picture.innerHTML = hilderSvg({ top: c.beastColor, angry: true }, 320, true);
  // each of the two has their name over their head, in their own colour: who caught, who was caught
  const tag = (name: string, color: string, what: string): HTMLElement => h('div', { class: 'cs-name', style: `--c:${color}` }, h('b', null, name), h('small', null, what));
  const beast = h('div', { class: 'cs-beast' }, tag(c.beast, c.beastColor, 'caught'), picture);
  const victim = h('canvas', { class: 'cs-victim', width: 260, height: 260 });
  // "is caught!" while Hilder bites, and what they have become once they turn
  const is = c.victim === 'You' ? 'are' : 'is';
  const plate = tag(c.victim, c.victimColor, `${is} caught!`);
  const caught = h('div', { class: 'cs-caught' }, plate, victim);
  const el = h(
    'div',
    { class: `cutscene${reducedMotion() ? ' still' : ''}`, style: `--at:${SAY_AT_MS}ms` },
    h('div', { class: 'cs-stage' }, beast, caught),
    // one word at a time, each a little late, so the line lands like a shout
    h('div', { class: 'cs-say' }, ...saying.split(' ').map((word, i) => h('span', { style: `--i:${i}` }, word))),
  );
  host.append(el);

  const ctx = victim.getContext('2d')!;
  const t0 = performance.now();
  const draw = (now: number): void => {
    const t = now - t0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, 260, 260);
    const bitten = BITE_AT_MS.some((at) => t >= at && t < at + 160);
    const shake = !reducedMotion() && t < TURN_AT_MS ? (bitten ? 9 : 2.5) : 0;
    ctx.translate(130 + (Math.random() - 0.5) * shake, 150 + (Math.random() - 0.5) * shake);
    if (t < TURN_AT_MS) {
      ctx.scale(4.2, 4.2);
      // facing the Beast that is coming for them; stood a little lower, so the whole of them fits
      drawCousin(ctx, 0, 5, c.victimColor, c.victimLook, Math.PI, 0, now, -1, true, true);
    } else {
      // turning: it swells up out of a flash
      const k = Math.min(1, (t - TURN_AT_MS) / 260);
      const s = (c.ghost ? 5.5 : 2.3) * (0.5 + 0.5 * k);
      ctx.scale(s, s);
      if (c.ghost) drawGhost(ctx, 0, 0, c.victimColor, Math.PI, now);
      // head to toe she is tall: stood a little lower, so all of her fits
      else drawBeast(ctx, 0, 11, c.victimColor, Math.PI, 0, now);
    }
    const flash = 1 - Math.abs(t - TURN_AT_MS) / 220;
    if (flash > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const g = ctx.createRadialGradient(130, 140, 10, 130, 140, 130);
      g.addColorStop(0, `rgba(255,255,255,${flash})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 260, 260);
    }
    if (showing) showing.raf = requestAnimationFrame(draw);
  };

  showing = {
    el,
    raf: requestAnimationFrame(draw),
    timers: [
      ...BITE_AT_MS.map((at) => window.setTimeout(() => sfx.chomp(), at)),
      window.setTimeout(() => {
        plate.lastElementChild!.textContent = `${is} a ${c.ghost ? 'ghost' : 'Beast'} now`;
        if (c.ghost) sfx.portal();
        else sfx.turned();
      }, TURN_AT_MS),
      // (the play screen ends it when the round goes on; this is only in case it never does)
      window.setTimeout(endCutscene, CUTSCENE_MS + 1500),
    ],
  };
  sfx.caught(c.mine);
}
