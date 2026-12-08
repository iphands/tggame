import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { drawBeast, drawCousin, drawPill } from './art';
import { onCousinsReady } from './cousins';
import { onHilderReady } from './hilder';
import { COUSIN_LOOKS } from '../../shared/src/constants';
import { clearLive, live, onSnap, pred } from './live';
import { defaultWsUrl } from './net';
import { MODE_NAMES, makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, savedLook, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { wallAt } from '../../shared/src/map';
import { MAPS } from '../../shared/src/maps';
import { $, partyShell } from '@tggame/base/party/shell';

// a Cousin with a Beast on their heels: a different one each time the page is opened
const demoLook = Math.floor(Math.random() * COUSIN_LOOKS);
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 192;
$('demo').append(demo);
function drawDemo(): void {
  const c = demo.getContext('2d')!;
  c.setTransform(4, 0, 0, 4, 0, 0);
  c.clearRect(0, 0, 160, 48);
  drawPill(c, 142, 32, 0, true);
  drawCousin(c, 110, 30, '#3ddc97', demoLook, 0, 2, 0);
  // she stands head to toe: drawn smaller than in the game, so she fits the strip
  c.save();
  c.translate(46, 36);
  c.scale(0.44, 0.44);
  drawBeast(c, 0, 0, '#ff5db1', 0, 0, 0);
  c.restore();
}
drawDemo();
// her picture loads a moment after it is first asked for
onHilderReady(drawDemo);
onCousinsReady(drawDemo);

// `?debug` puts the round as this page sees it on `window.hilderbeast`, for poking at from the
// console and for `scripts/lagcheck.mjs`
if (new URLSearchParams(location.search).has('debug')) (window as unknown as { hilderbeast: unknown }).hilderbeast = { live, store, pred, MAPS, wallAt };

function onMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case 'welcome':
      saved.setToken(msg.token);
      // a new connection: whatever we had sent and not heard of is gone, and the server has our thumbs at rest
      pred.reset();
      live.resend = true;
      // a seat dropped in the lobby is a new seat with a new look by lot: the one we chose goes again
      {
        const look = savedLook.get();
        if (look !== null && !watching.on()) send({ type: 'look', n: look });
      }
      break;
    case 'state':
      store.state = msg.state;
      if (msg.state.phase === 'lobby') clearLive();
      shell.render();
      break;
    case 'snap':
      onSnap(msg);
      break;
  }
}

const shell = partyShell<ClientMessage, ServerMessage, StateView>({
  url: defaultWsUrl(window.location),
  store,
  wire,
  send,
  me,
  isHost,
  isSeated,
  saved,
  watching,
  audio: { isMuted, setMuted, unlockAudio, pop: sfx.pop },
  onMessage,
  onReset: () => {
    clearLive();
  },
  screenKey,
  makeScreen,
  progress: (s) => s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'Round over' : s.round ? MODE_NAMES[s.round.mode] : '',
  texts: {
    full: 'The house is full right now. Try again in a bit!',
    leave: 'Leave the house? You will not be let back in this round.',
    end: 'End this round for everyone and go back to the lobby?',
    defaultName: 'Cousin',
  },
});
