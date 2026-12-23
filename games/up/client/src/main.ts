import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import { $, partyShell } from '@tggame/base/party/shell';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import type { StateView } from '../../shared/src/types';
import { cat, type Pose } from './art';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { clearLive, onSnap } from './live';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';

// three of them on the join screen
const demo = document.createElement('canvas');
demo.width = 640;
demo.height = 240;
$('demo').append(demo);
{
  const g = demo.getContext('2d')!;
  ([['#2f9bff', 'idle', 110], ['#ff4f5e', 'jump', 310], ['#2fc777', 'run', 510]] as [string, Pose, number][]).forEach(([color, pose, x]) => {
    g.setTransform(2.6, 0, 0, 2.6, x, pose === 'jump' ? 185 : 215);
    cat(g, color, pose, 1);
  });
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
  onMessage(msg) {
    if (msg.type === 'welcome') saved.setToken(msg.token);
    else if (msg.type === 'snap') onSnap(msg);
    else if (msg.type === 'state') {
      store.state = msg.state;
      if (msg.state.phase === 'lobby') clearLive();
      shell.render();
    }
  },
  onReset: clearLive,
  screenKey,
  makeScreen,
  progress: (s) => (s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'Results' : 'Rooftops'),
  texts: {
    full: 'There is no room on the tower just now. Try again in a bit!',
    leave: 'Climb down and leave?',
    end: 'End this round for everyone and go back to the lobby?',
    defaultName: 'Cat',
  },
});
