import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import { $, partyShell } from '@tggame/base/party/shell';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import type { StateView } from '../../shared/src/types';
import { LOOKS } from '../../shared/src/constants';
import { catPicture } from './art/picture';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { clearLive, onSnap, onState } from './live';
import { savedLook } from './look';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, watching, wire } from './store';

// a few of them on the join screen, never the same ones
for (const [color, pose] of [['#2f9bff', 'loaf'], ['#ff4f5e', 'run'], ['#ffd23f', 'fall'], ['#2fc777', 'jump']] as const) {
  const pic = catPicture(112);
  pic.draw(Math.floor(Math.random() * LOOKS), color, pose, 1);
  $('demo').append(pic.el);
}
/** Has this connection been told what our cat looks like? */
let dressed = false;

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
    if (msg.type === 'welcome') {
      saved.setToken(msg.token);
      dressed = false;
    }
    else if (msg.type === 'snap') onSnap(msg);
    else if (msg.type === 'state') {
      store.state = msg.state;
      onState(msg.state);
      const look = savedLook();
      if (!dressed && isSeated()) {
        dressed = true;
        if (look !== null && me()?.look !== look) send({ type: 'look', n: look });
      }
      shell.render();
    }
  },
  onReset: clearLive,
  screenKey,
  makeScreen,
  progress: (s) => (s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'Results' : 'Going up'),
  texts: {
    full: 'There is no room on the tower just now. Try again in a bit!',
    leave: 'Climb down and leave?',
    end: 'End this round for everyone and go back to the lobby?',
    defaultName: 'Cat',
  },
});
