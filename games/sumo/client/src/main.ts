import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { drawBody, drawPower } from './art';
import { clearLive, onSnap } from './live';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

// a shove in the making, on the join screen
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 192;
$('demo').append(demo);
function drawDemo(): void {
  const c = demo.getContext('2d')!;
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 320, 96);
  // a slice of the ring: straw rim, clay, two bodies meeting, a power-up waiting
  const cx = 150;
  const cy = 48;
  const r = 42;
  c.beginPath();
  c.arc(cx, cy, r + 7, 0, Math.PI * 2);
  c.fillStyle = '#c98b4a';
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = '#1f2440';
  c.stroke();
  const g = c.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#eec48d');
  g.addColorStop(1, '#d3a468');
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = '#1f2440';
  c.stroke();
  c.fillStyle = 'rgba(255,246,232,.8)';
  c.fillRect(cx - 16, cy - 5, 32, 2.5);
  c.fillRect(cx - 16, cy + 3, 32, 2.5);
  drawBody(c, cx - 22, cy + 3, 22, '#ffd23f', 0, 1, -0.35, 0, 0);
  drawBody(c, cx + 22, cy - 3, 22, '#ff5d73', 0, -1, 0.35, 0, 0);
  c.save();
  c.translate(cx + 78, cy - 16);
  c.scale(0.72, 0.72);
  drawPower(c, 2, 0, 0, 0, 400);
  c.restore();
  c.save();
  c.translate(cx - 84, cy + 18);
  c.scale(0.72, 0.72);
  drawPower(c, 0, 0, 0, 0, 400);
  c.restore();
  // a dash streak behind the yellow body
  c.strokeStyle = 'rgba(255,255,255,.55)';
  c.lineWidth = 3;
  c.lineCap = 'round';
  for (const dy of [-6, 0, 6]) {
    c.beginPath();
    c.moveTo(cx - 34, cy + 3 + dy);
    c.lineTo(cx - 22, cy + 3 + dy);
    c.stroke();
  }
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
  progress: (s) => (s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'The champion' : `Round ${s.round}`),
  texts: {
    full: 'The ring is full right now. Try again in a bit!',
    leave: 'Leave the ring? Your body goes with you.',
    end: 'End this match for everyone and go back to the lobby?',
    defaultName: 'Shover',
  },
});
