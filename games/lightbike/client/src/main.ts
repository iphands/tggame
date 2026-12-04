import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { FLOOR, drawBike, drawLine } from './art';
import { clearLive, live, onArena, onSnap } from './live';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

// three bikes, one of them about to regret something
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 192;
$('demo').append(demo);
function drawDemo(): void {
  const c = demo.getContext('2d')!;
  const k = 16;
  c.setTransform(2 * k, 0, 0, 2 * k, 0, 0);
  c.fillStyle = FLOOR;
  c.fillRect(0, 0, 20, 6);
  drawLine(c, [0, 4, 6, 4, 6, 1], 13.5, 1.5, '#3de0e0', k, 1);
  drawLine(c, [19, 0, 16, 0, 16, 3], 10.5, 3.5, '#ff6bcb', k, 1);
  drawLine(c, [11, 5], 11.5, 4.6, '#ffc23d', k, 1);
  drawBike(c, 13.5, 1.5, 0, '#3de0e0', k);
  drawBike(c, 10.5, 3.5, 2, '#ff6bcb', k);
  drawBike(c, 11.5, 4.6, 3, '#ffc23d', k);
}
drawDemo();

// `?debug` puts the floor as this page sees it on `window.lightbikes.pred`, for poking at from the console
// and for `scripts/lagcheck.mjs`
if (new URLSearchParams(location.search).has('debug')) (window as unknown as { lightbikes: unknown }).lightbikes = { pred: live, store };

function onMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case 'welcome':
      saved.setToken(msg.token);
      break;
    case 'state':
      store.state = msg.state;
      if (msg.state.phase === 'lobby') clearLive();
      shell.render();
      break;
    case 'arena':
      onArena(msg);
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
  progress: (s) => s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'Podium' : s.round ? `Round ${s.round.no} · ${s.round.arena}` : '',
  texts: {
    full: 'The floor is full right now. Try again in a bit!',
    leave: 'Leave the match? Your bike and your line go with you.',
    end: 'End this match for everyone and go back to the lobby?',
    defaultName: 'Rider',
  },
});
