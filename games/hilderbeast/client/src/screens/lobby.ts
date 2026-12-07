import { MAX_PLAYERS, MIN_PLAYERS, MODES, SPEEDS } from '../../../shared/src/constants';
import { MAPS } from '../../../shared/src/maps';
import { mapPicture } from '../art';
import { sfx } from '../audio';
import { h } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { glCan } from '../gl/renderer';
import { glWanted, isHost, nameOf, send, store, watching } from '../store';
import { lobbyKit } from '@tggame/base/party/lobby';
import { MODE_NAMES, type Screen } from './index';

const BLURB = {
  last: 'No chores, no way out. The last Cousin left uncaught wins.',
  escape: 'One Beast all round. Do the chores together: the last but one opens an exit, the last opens the other. Then get out. Working makes noise. Get caught and you are a ghost.',
} as const;

export function lobbyScreen(): Screen {
  const kit = lobbyKit({ send, watching, pop: sfx.pop, startLabel: 'Lights out!', botLabel: 'Bot', minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS });
  const { notes, status, start, hostRow, share } = kit;
  const modeBtns = MODES.map((mode) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', mode }) }, MODE_NAMES[mode]));
  // the map: one by lot each round, or the host's pick; a small picture of it either way
  const step = (by: number): void => {
    const now = store.state?.settings.map ?? -1;
    // -1 (by lot) sits before the first map and after the last
    send({ type: 'settings', map: ((now + 1 + by + MAPS.length + 1) % (MAPS.length + 1)) - 1 });
  };
  const prev = h('button', { class: 'btn small', type: 'button', 'aria-label': 'Previous map', onclick: () => step(-1) }, '◀');
  const next = h('button', { class: 'btn small', type: 'button', 'aria-label': 'Next map', onclick: () => step(1) }, '▶');
  const mapName = h('b', { class: 'map-name' });
  const mapPic = h('canvas', { class: 'map-pic', width: 240, height: 156 });
  const mapRow = h('div', { class: 'map-row' }, prev, mapName, next);
  let shownMap = -2;
  const speedBtns = SPEEDS.map((sp, speed) => h('button', { class: 'btn small', type: 'button', onclick: () => send({ type: 'settings', speed }) }, sp.name));
  const settings = h('div', { class: 'settings' }, h('span', { class: 'setting' }, modeBtns), h('span', { class: 'setting' }, h('span', null, 'Speed'), speedBtns));
  const summary = h('p', { class: 'share' });
  // This screen's own choice of how the house is drawn: by the GPU (the usual, and far smoother on
  // a TV) or the 2D way. Nobody else is told; it holds from the next round. Asking whether it can
  // makes the page's context here, in the lobby, and not in the first frame of the round.
  const can = !glWanted.on() || glCan(glWanted.force);
  const glBtn = h('button', { class: 'btn small', type: 'button', title: 'Draw the house with the graphics chip: smoother, above all on a TV. Only this screen changes.' });
  const showGl = (): void => {
    glBtn.textContent = !can ? 'WebGL drawing: not on this screen' : glWanted.on() ? 'WebGL drawing: on' : 'WebGL drawing: off';
    glBtn.classList.toggle('primary', can && glWanted.on());
    glBtn.disabled = !can;
  };
  glBtn.addEventListener('click', () => {
    sfx.pop();
    const on = !glWanted.on();
    if (on && !glCan(glWanted.force)) toast('This screen has no WebGL to draw with');
    else glWanted.set(on);
    showGl();
  });
  showGl();
  const el = h(
    'section',
    { class: 'screen lobby' },
    h('div', { class: 'sheet spiral' }, h('h2', null, "Who's in the house?"), notes, status, settings, summary, mapRow, mapPic, hostRow, start, kit.tv, glBtn, share),
    h(
      'ol',
      { class: 'howto' },
      h('li', null, h('span', null, 'One of you is the ', h('b', null, 'Hilder Beast'), ', starting somewhere new each round. Everyone else is a ', h('b', null, 'Cousin'), ', with 3 seconds to get away.')),
      h('li', null, h('span', null, h('b', null, 'Move'), ' with WASD or the arrows, or drag a thumb anywhere. Walls hide you: nobody sees round a corner.')),
      h('li', null, h('span', null, 'Cousins: hold ', h('b', null, 'Boost'), ' (Space) to run. It burns energy; ', h('b', null, 'pills'), ' give it back.')),
      h('li', null, h('span', null, 'Beast: ', h('b', null, 'touch'), ' a Cousin to catch them. ', h('b', null, 'Boost'), ' (Space) is a big burst, ', h('b', null, 'Dash'), ' (E) a quick small one.')),
      h('li', null, h('span', null, 'In Last Cousin Standing a caught Cousin ', h('b', null, 'becomes a Beast'), '. In Escape they become a ', h('b', null, 'ghost'), ' who can only roam and watch.')),
    ),
  );

  return {
    el,
    update() {
      const s = store.state!;
      const host = isHost();
      const online = store.status === 'connected';
      const seated = kit.update(s, host, online);
      if (s.settings.map !== shownMap) {
        shownMap = s.settings.map;
        const map = MAPS[shownMap];
        mapName.textContent = map ? map.name : 'Random map';
        const m = mapPic.getContext('2d')!;
        m.clearRect(0, 0, mapPic.width, mapPic.height);
        if (map) {
          // as big as fits, in the middle
          const px = Math.floor(Math.min(mapPic.width / map.cols, mapPic.height / map.lines));
          m.drawImage(mapPicture(map, px), Math.floor((mapPic.width - map.cols * px) / 2), Math.floor((mapPic.height - map.lines * px) / 2));
        }
        else {
          m.fillStyle = 'rgba(31,26,46,0.75)';
          m.fillRect(0, 0, mapPic.width, mapPic.height);
          m.fillStyle = '#ffd23f';
          m.font = '90px Chewy, sans-serif';
          m.textAlign = 'center';
          m.textBaseline = 'middle';
          m.fillText('?', mapPic.width / 2, mapPic.height / 2 + 6);
        }
      }
      prev.hidden = next.hidden = !host;
      const enough = seated.length >= MIN_PLAYERS;
      settings.hidden = !host;
      summary.textContent = `${host ? '' : `${MODE_NAMES[s.settings.mode]}, ${SPEEDS[s.settings.speed].name.toLowerCase()} speed. `}${BLURB[s.settings.mode]}`;
      modeBtns.forEach((b, i) => b.classList.toggle('primary', MODES[i] === s.settings.mode));
      speedBtns.forEach((b, i) => b.classList.toggle('primary', i === s.settings.speed));
      status.textContent = !host
        ? `${seated.length} of ${MAX_PLAYERS} in the house. Waiting for ${nameOf(s.hostId)} to put the lights out…`
        : enough
          ? `${seated.length} of ${MAX_PLAYERS} in the house. Add bots or invite friends, then put the lights out!`
          : 'It takes two. Add a bot or invite a friend.';
    },
  };
}
