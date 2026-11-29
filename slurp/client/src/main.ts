import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { drawBlanket, drawFood, drawHole } from './art';
import { clearLive, onCourse, onSnap } from './live';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

// a hole about to have lunch
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 192;
$('demo').append(demo);
function drawDemo(): void {
  const c = demo.getContext('2d')!;
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 320, 96);
  c.save();
  c.translate(6, 6);
  drawBlanket(c, 308, 80, 0, 0, 308, 80);
  c.restore();
  drawHole(c, 62, 46, 26, '#ffd23f');
  [0, 0, 1, 2, 3].forEach((tier, i) => drawFood(c, tier, [108, 128, 160, 206, 266][i], [34, 58, 44, 48, 46][i], tier === 3 ? 0.8 : 1, i * 0.4));
}
drawDemo();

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
    case 'course':
      onCourse(msg);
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
  progress: (s) => s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'The bill' : s.course ? `Course ${s.course.no} of ${s.course.of}` : '',
  texts: {
    full: 'The table is full right now. Try again in a bit!',
    leave: 'Leave the picnic? Your hole goes with you.',
    end: 'End this picnic for everyone and go back to the lobby?',
    defaultName: 'Slurper',
  },
});
