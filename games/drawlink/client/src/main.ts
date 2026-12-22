import { clock } from '@tggame/base/client/clock';
import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { keepFieldInView } from './keyboard';
import { defaultWsUrl } from './net';
import { makeScreen, screenKey } from './screens/index';
import { amDrawing, canvasChanged, isHost, isSeated, me, saved, send, store, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { partyShell } from '@tggame/base/party/shell';

const TITLE = document.title;

function onMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case 'welcome':
      saved.setToken(msg.token);
      clock.seed(msg.now, Date.now());
      // the server replays the recent chat to a fresh socket
      store.chat = [];
      store.chatEpoch++;
      break;
    case 'task':
      store.task = msg.task;
      shell.render();
      break;
    case 'chat':
      store.chat.push(...msg.lines);
      if (store.chat.length > 300) store.chat.splice(0, store.chat.length - 200);
      shell.render();
      break;
    case 'canvas':
      store.canvas = { turn: msg.turn, strokes: msg.strokes };
      canvasChanged({ kind: 'load' });
      break;
    case 'ink': {
      const strokes = store.canvas.strokes;
      if (msg.turn !== store.canvas.turn || msg.i > strokes.length) break;
      if (msg.i === strokes.length) strokes.push({ c: msg.c, w: msg.w, p: [], ...(msg.f ? { f: 1 as const } : {}) });
      const stroke = strokes[msg.i];
      const from = stroke.p.length / 2;
      for (const v of msg.p) stroke.p.push(v);
      canvasChanged({ kind: 'grew', i: msg.i, from });
      break;
    }
    case 'undo':
    case 'clear':
      if (msg.turn !== store.canvas.turn) break;
      if (msg.type === 'undo') store.canvas.strokes.pop();
      else store.canvas.strokes.length = 0;
      canvasChanged({ kind: 'repaint' });
      break;
    case 'state': {
      const prev = store.state;
      store.state = msg.state;
      const s = msg.state;
      if (prev && s.round && s.phase === 'draw' && prev.round?.turn !== s.round.turn) {
        if (amDrawing()) {
          sfx.turn();
          if (document.hidden) document.title = '✏️ Your turn to draw! · ' + TITLE;
        } else sfx.flip();
      }
      if (prev?.phase === 'draw' && s.phase === 'between' && s.result) {
        const mine = s.result.winnerId === s.selfId || (s.result.winnerId && s.result.drawerId === s.selfId);
        if (mine) sfx.tada();
        else if (s.result.winnerId) sfx.done();
        else sfx.nope();
      }
      shell.render();
      break;
    }
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) document.title = TITLE;
});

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
    store.task = null;
    store.chat = [];
    store.whisperTo = null;
  },
  screenKey,
  makeScreen,
  progress: (s) => s.phase === 'lobby' ? 'Lobby' : s.phase === 'finale' ? 'Final scores' : s.round ? `Round ${s.round.round} of ${s.round.rounds}` : '',
  texts: {
    full: 'The table is full right now. Try again in a bit!',
    booted: 'You were voted out of this table.',
    leave: 'Leave the game? You give up your seat and your score.',
    end: 'End this game for everyone and go back to the lobby?',
    defaultName: 'Doodler',
  },
});

keepFieldInView();
