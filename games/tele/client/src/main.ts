import '@fontsource/patrick-hand/400.css';
import '@fontsource/chewy/400.css';
import type { ClientMessage, ServerMessage } from '../../shared/src/protocol';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { h } from '@tggame/base/client/dom';
import { defaultWsUrl } from './net';
import { heckleCatchUp, heckleSeen } from './heckle';
import { makeScreen, screenKey } from './screens/index';
import { isHost, isSeated, me, saved, send, store, taskArrived, watching, wire } from './store';
import type { StateView } from '../../shared/src/types';
import { $, partyShell } from '@tggame/base/party/shell';

const rosterEl = $('roster');
const progressEl = $('progress');
const TITLE = document.title;

function onMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case 'welcome':
      saved.setToken(msg.token);
      heckleCatchUp();
      break;
    case 'task':
      taskArrived(msg.task);
      break;
    case 'pages':
      if (msg.game !== store.pagesGame) {
        store.pagesGame = msg.game;
        store.books.clear();
      }
      for (const ref of msg.pages) {
        const book = store.books.get(ref.book) ?? [];
        book[ref.index] = ref.page;
        store.books.set(ref.book, book);
      }
      break;
    case 'state': {
      const prev = store.state;
      store.state = msg.state;
      const s = msg.state;
      const turnPhase = s.phase === 'pick' || s.phase === 'draw' || s.phase === 'guess';
      if (turnPhase && isSeated() && (!prev || prev.turn !== s.turn || prev.game !== s.game || prev.phase !== s.phase)) {
        // a fresh page just landed in front of this player
        if (prev) sfx.turn();
        if (document.hidden) document.title = '✏️ Your turn! · ' + TITLE;
      }
      shell.render();
      heckleSeen(s.heckle);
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
    store.books.clear();
  },
  screenKey,
  makeScreen,
  header: (s) => {
    const label =
      s.phase === 'lobby'
        ? 'Lobby'
        : s.phase === 'pick'
          ? 'Pick a word'
          : s.phase === 'reveal'
            ? 'The reveal'
            : s.phase === 'finale'
              ? 'Finale'
              : `${s.phase === 'draw' ? 'Draw' : 'Guess'} · page ${s.turn} of ${s.turns}`;
    const pips =
      s.phase === 'draw' || s.phase === 'guess' || s.phase === 'pick'
        ? Array.from({ length: s.turns + 1 }, (_, i) => h('i', { class: `pip${i < s.turn ? ' past' : i === s.turn ? ' now' : ''}` }))
        : [];
    progressEl.replaceChildren(h('span', null, label), h('span', { class: 'pips' }, pips));

    const shown = s.phase === 'lobby' ? [] : s.seats.map((id) => s.players.find((p) => p.id === id)).filter((p) => !!p);
    rosterEl.replaceChildren(
      ...shown.map((p) =>
        h(
          'span',
          {
            class: `avatar${p.done ? ' done' : ''}${p.connected ? '' : ' away'}${p.id === s.selfId ? ' me' : ''}`,
            style: `--c:${p.color}`,
            title: p.name + (p.connected ? '' : ' (away)'),
          },
          p.name.slice(0, 1).toUpperCase(),
        ),
      ),
    );
  },
  texts: {
    full: 'The table is full right now. Try again in a bit!',
    leave: 'Leave the game? Your seat stays, but the others may have to skip you.',
    end: 'End this game for everyone and go back to the lobby?',
    defaultName: 'Doodler',
  },
});
