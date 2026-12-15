import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { TEAMS } from '../../shared/src/constants';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { BALL_R, FENCE, INK, SNOW, SNOW_SHADE, drawKid, snowball } from './art';
import { clearLive, onSnap } from './live';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

// a throw in the making, on the join screen
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 192;
$('demo').append(demo);
function drawDemo(): void {
  const c = demo.getContext('2d')!;
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 320, 96);
  // a strip of court: snow, the fence, a kid each side, a lob in the air over its shadow
  c.beginPath();
  c.roundRect(6, 8, 308, 80, 10);
  c.fillStyle = SNOW;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.stroke();
  c.fillStyle = SNOW_SHADE;
  for (const [x, y, r] of [
    [40, 30, 9],
    [250, 70, 12],
    [200, 26, 7],
    [100, 72, 10],
  ]) {
    c.beginPath();
    c.ellipse(x, y, r * 1.6, r * 0.7, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = FENCE;
  c.fillRect(158, 8, 4, 80);
  c.save();
  c.scale(0.62, 0.62);
  drawKid(c, 90 / 0.62, 52 / 0.62, TEAMS[0], '#ffd23f', 1, 0.1, 'wind', 0.8);
  drawKid(c, 252 / 0.62, 58 / 0.62, TEAMS[1], '#7bdff2', -1, 0, 'catch');
  c.restore();
  // the lob and its shadow
  c.fillStyle = 'rgba(27,36,64,.25)';
  c.beginPath();
  c.ellipse(196, 62, 6, 3, 0, 0, Math.PI * 2);
  c.fill();
  c.setLineDash([4, 4]);
  c.strokeStyle = 'rgba(27,36,64,.35)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(104, 40);
  c.quadraticCurveTo(170, -10, 196, 24);
  c.stroke();
  c.setLineDash([]);
  c.save();
  c.translate(196, 24);
  c.scale(0.7, 0.7);
  snowball(c, BALL_R);
  c.restore();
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
  progress: (s) => (s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'The winners' : `Round ${s.round}`),
  texts: {
    full: 'The court is full right now. Try again in a bit!',
    leave: 'Leave the snowball fight? Your side plays on without you.',
    end: 'End this match for everyone and go back to the lobby?',
    defaultName: 'Snowkid',
  },
});
