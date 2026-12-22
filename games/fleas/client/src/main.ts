import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { CAT, DOG } from '../../shared/src/constants';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { INK, LAWN, drawPet, flea } from './art';
import { clearLive, onSnap } from './live';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

// the two of them, and what is about to happen to them, on the join screen
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 240;
$('demo').append(demo);
{
  const c = demo.getContext('2d')!;
  c.scale(2, 2);
  c.beginPath();
  c.roundRect(3, 3, 314, 114, 12);
  c.fillStyle = LAWN;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.stroke();
  drawPet(c, CAT, 98, 62, 0.12, 0.44, 0.25);
  drawPet(c, DOG, 224, 62, Math.PI - 0.12, 0.44, 0.3);
  for (const [x, y, color, sip] of [[80, 58, '#ffd23f', true], [100, 70, '#7bdff2', false], [160, 24, '#ff9bd2', false], [238, 56, '#ffb26b', true]] as const) {
    c.save();
    c.translate(x, y);
    flea(c, 6.5, color, sip);
    c.restore();
  }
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
  progress: (s) => (s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'Best of friends' : `Round ${s.round} of ${Math.max(s.round, s.rounds)}`),
  texts: {
    full: 'There is no fur left just now. Try again in a bit!',
    leave: 'Leave the game? They will scratch on without you.',
    end: 'End this game for everyone and go back to the lobby?',
    defaultName: 'Flea',
  },
});
