import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { CAT, DOG, drawPet } from '@tggame/base/client/pals';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { FLOOR, FLOOR_2, INK, mouse, prize } from './art';
import { clearLive, onSnap } from './live';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

// the two of them, what they are after, and the crew, on the join screen
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 240;
$('demo').append(demo);
{
  const c = demo.getContext('2d')!;
  c.scale(2, 2);
  c.beginPath();
  c.roundRect(3, 3, 314, 114, 12);
  c.fillStyle = FLOOR;
  c.fill();
  c.save();
  c.clip();
  c.fillStyle = FLOOR_2;
  for (let x = 0; x < 8; x++) for (let y = 0; y < 3; y++) if ((x + y) % 2) c.fillRect(x * 40, y * 40, 40, 40);
  c.restore();
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.stroke();
  drawPet(c, CAT, 72, 62, 0.08, 0.4, 0.25);
  drawPet(c, DOG, 250, 62, Math.PI - 0.08, 0.4, 0.3);
  const at = (x: number, y: number, size: number, a: number, paint: () => void): void => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.scale(size, size);
    paint();
    c.restore();
  };
  at(161, 60, 0.66, 0, () => prize(c, 'chicken'));
  for (const [x, y, a, color] of [[128, 24, 0.9, '#ffd23f'], [196, 26, 2.2, '#7bdff2'], [128, 98, -0.9, '#ff9bd2'], [194, 98, -2.2, '#b8f2a5']] as const) at(x, y, 0.72, a, () => mouse(c, color));
}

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
  progress: (s) => (s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'The feast' : `Night ${s.night} of ${s.nights}`),
  texts: {
    full: 'The mouse hole is full just now. Try again in a bit!',
    leave: 'Leave the crew? They will manage without you, just about.',
    end: 'End this game for everyone and go back to the lobby?',
    defaultName: 'Mouse',
  },
});
