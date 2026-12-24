import { h } from '@tggame/base/client/dom';
import { howto, lobbyKit } from '@tggame/base/party/lobby';
import { BODIES, COATS, FACES, HATS, LOOKS, MAX_PLAYERS, MIN_PLAYERS, ROUND_MS, lookNo, lookOf } from '../../../shared/src/constants';
import { FRAMES, type Pose } from '../art/cats';
import { catPicture } from '../art/picture';
import { sfx } from '../audio';
import { glCan } from '../gl/renderer';
import { saveLook } from '../look';
import { isHost, isSeated, me, nameOf, send, store, watching } from '../store';
import type { Screen } from './index';

const BODY_NAMES = ['Bean', 'Big head', 'Stands up'];
const COAT_NAMES = ['Orange', 'Grey tabby', 'Tuxedo', 'Calico', 'Siamese', 'Cow', 'The Void'];
const HAT_NAMES = ['No hat', 'Party hat', 'Propeller', 'Cowboy', 'Saucepan', 'A fish', 'Bread', 'Cone of shame'];
const FACE_NAMES = ['Unimpressed', 'Derp', 'Huge eyes', 'Smug', 'Dot eyes', 'Shocked'];
/** What it does while you look at it. */
const TRICKS: readonly Pose[] = ['idle', 'idle', 'run', 'idle', 'paw', 'idle', 'fall', 'idle', 'loaf'];

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Up!', botLabel: 'Bot cat', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, gl: { can: glCan } });
  const { notes, status, start, hostRow, share } = kit;

  // ---- dressing up
  const pic = catPicture(170);
  let look = 0;
  let color = '#ff5d73';
  let tick = 0;
  /** What we last asked for: until the server has it, its own word is an old one. */
  let asked = -1;
  const names = [h('b'), h('b'), h('b'), h('b')];
  const parts = (n: number): number[] => {
    const l = lookOf(n);
    return [BODIES.indexOf(l.body), COATS.indexOf(l.coat), HATS.indexOf(l.hat), FACES.indexOf(l.face)];
  };
  function wear(n: number): void {
    look = asked = n;
    tick = 0; // sit still for a moment: a loaf is asleep, and hides the face just picked
    saveLook(n);
    send({ type: 'look', n });
    label();
    paint();
  }
  function label(): void {
    const [b, c, t, f] = parts(look);
    names[0].textContent = BODY_NAMES[b];
    names[1].textContent = COAT_NAMES[c];
    names[2].textContent = HAT_NAMES[t];
    names[3].textContent = FACE_NAMES[f];
  }
  const step = (which: number, by: number) => (): void => {
    const p = parts(look);
    const many = [BODIES.length, COATS.length, HATS.length, FACES.length][which];
    p[which] = (p[which] + by + many) % many;
    sfx.pop();
    wear(lookNo(p[0], p[1], p[2], p[3]));
  };
  const rows = ['Shape', 'Coat', 'Hat', 'Face'].map((what, i) =>
    h('div', { class: 'pick' }, h('button', { class: 'btn', type: 'button', 'aria-label': `${what}: the one before`, onclick: step(i, -1) }, '◀'), names[i], h('button', { class: 'btn', type: 'button', 'aria-label': `${what}: the next`, onclick: step(i, 1) }, '▶')),
  );
  const shuffle = h('button', { class: 'btn', type: 'button', onclick: () => (sfx.meow(0.8 + Math.random() * 0.6), wear(Math.floor(Math.random() * LOOKS))) }, 'Surprise me');
  const wardrobe = h('div', { class: 'wardrobe' }, pic.el, h('div', { class: 'picks' }, ...rows, shuffle));
  function paint(): void {
    const pose = TRICKS[Math.floor(tick / 8) % TRICKS.length];
    const frame = pose === 'run' ? tick % FRAMES.run : Math.floor(tick / 4) % FRAMES[pose];
    pic.draw(look, color, pose, frame);
  }
  const timer = window.setInterval(() => {
    tick++;
    if (!document.hidden && !wardrobe.hidden) paint();
  }, 130);

  // ---- the host's one choice
  const boxes = [true, false].map((on) => h('button', { class: 'btn', type: 'button', onclick: () => (sfx.pop(), send({ type: 'boxes', on })) }, on ? 'Boxes' : 'No boxes'));
  const boxSays = h('p', { class: 'lobby-status' });

  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet spiral' }, h('h2', null, 'Who thinks they can climb?'), hostRow, notes, status, start, wardrobe, h('div', { class: 'row boxes' }, ...boxes), boxSays, kit.tv, kit.gl, share),
    howto(
      ['Get to the ', h('b', null, 'top'), ' before anybody else: over the Rooftops, through Pigeon City, and up to the Moon. The first one there wins, and then the rest still have a chance to make it.'],
      ['On a phone, put a thumb ', h('b', null, 'anywhere'), ' and slide it to run; pull it down to drop through a ledge. ', h('b', null, 'JUMP'), ', and jump again in the air. With keys: arrows or WASD, and Space.'],
      ['The ', h('b', null, 'paw'), ' button (or E) boops whoever is in front of you. If you caught a ', h('b', null, 'parcel'), ' it uses what was inside instead: zoomies, a tuna rocket, toast, bread or yarn.'],
      ['Sit in a ', h('b', null, 'cardboard box'), ' on the way and it is yours. Take a big fall and that is where you wake up.'],
      ['Mind the duck. Do not look at the cucumbers. The pigeons are ', h('b', null, 'working'), '.'],
      [`Nobody at the top after ${ROUND_MS / 60_000} minutes? Then the `, h('b', null, 'highest cat'), ' wins.'],
    ),
  );
  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const online = store.status === 'connected';
      const seated = kit.update(s, host, online);
      status.textContent = host ? `${seated.length} of ${MAX_PLAYERS} in. Add a few bot cats, or invite friends, then start!` : `${seated.length} of ${MAX_PLAYERS} in. Waiting for ${nameOf(s.hostId)} to start…`;
      wardrobe.hidden = !isSeated();
      const mine = me();
      if (mine) {
        color = mine.color;
        if (mine.look === asked) asked = -1;
        if (asked < 0) look = mine.look;
        label();
        paint();
      }
      boxes.forEach((b, i) => {
        b.classList.toggle('primary', s.boxes === !i);
        (b as HTMLButtonElement).disabled = !host || !online;
      });
      boxSays.textContent = s.boxes ? 'A long fall puts you back in your last box.' : 'You fall as far as you fall. Good luck.';
    },
    destroy: () => window.clearInterval(timer),
  };
}
