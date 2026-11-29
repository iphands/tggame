import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { cardEl, spoonEl } from './cards';
import { clock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, setTask, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

// four queens and the spoon they earn
const demoSpoon = h('span', { class: 'demo-spoon' });
demoSpoon.append(spoonEl());
$('demo').append(
  ...['QS', 'QH', 'QD', 'QC'].map((c, i) => cardEl('div', c, { style: `--tilt:${(i - 1.5) * 7}deg` })),
  h('span', { class: 'demo-arrow' }, '➜'),
  demoSpoon,
);

function onMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case 'welcome':
      saved.setToken(msg.token);
      clock.seed(msg.now, Date.now());
      break;
    case 'task':
      setTask(msg.task);
      shell.render();
      break;
    case 'state':
      store.state = msg.state;
      shell.render();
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
    setTask(null);
  },
  screenKey,
  makeScreen,
  progress: (s) => s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'Final results' : s.round ? `Round ${s.round.round} of ${s.round.rounds}` : '',
  texts: {
    full: 'The table is full right now. Try again in a bit!',
    leave: 'Leave the game? You give up your seat, and the round is dealt again without you.',
    end: 'End this game for everyone and go back to the lobby?',
    defaultName: 'Spooner',
  },
});
