/** The game itself: the shared page, the word (or what you may know of it), the clock, the table and the chat. */
import { HINT_BLANK, ROUND_MS } from '../../../shared/src/constants';
import { awardAt } from '../../../shared/src/round';
import { sfx } from '../audio';
import { chatPanel } from '../chat';
import { h, tilt } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { keepKeyboard, trackKeyboard } from '../keyboard';
import { DrawPad } from '../pad';
import { playersPanel } from '../players';
import { amDrawing, nameOf, onCanvas, send, serverNow, store } from '../store';
import type { Screen } from './index';
import { penTools } from '@tggame/base/party/draw/tools';

/** The word as guessers see it: a box per letter, filled in where a letter has been given away. */
function hintBoxes(hint: string): HTMLElement {
  // One unbreakable group per word: a long answer puts its second word on a new
  // line, and the boxes shrink (via --n) before a single word would ever split.
  const words = hint.split(' ').filter(Boolean);
  const longest = Math.max(1, ...words.map((w) => [...w].length));
  return h(
    'span',
    { class: 'hint', 'aria-label': 'Letters so far', style: `--n:${longest}` },
    words.map((w) =>
      h(
        'span',
        { class: 'hint-word' },
        [...w].map((ch) => (ch === HINT_BLANK ? h('i', { class: 'box' }) : h('i', { class: /[\p{L}\p{N}]/u.test(ch) ? 'box open' : 'mark' }, ch))),
      ),
    ),
    words.length > 1 ? h('span', { class: 'hint-count' }, `${words.length} words`) : null,
  );
}

export function playScreen(): Screen {
  const pad = new DrawPad();
  const chat = chatPanel();
  const people = playersPanel();

  // ---- status line
  const word = h('div', { class: 'word-line' });
  const points = h('span', { class: 'points', title: 'What a correct guess is worth right now' });
  const fuse = h('i');
  const banner = h('div', { class: 'banner', hidden: true });

  // ---- drawer's tools
  const pens = penTools(pad);
  const { swatches, eraser, nibs, bucket, undo, redo, clear } = pens;
  const pass = h(
    'button',
    {
      class: 'btn small pass-btn',
      type: 'button',
      title: 'Give up this word. The next player draws a new one; the round does not count.',
      onclick: () => confirm('Pass on this word? The pen goes to the next player.') && send({ type: 'pass' }),
    },
    'Pass',
  );
  const tools = h(
    'div',
    { class: 'tools', hidden: true },
    h('div', { class: 'swatches' }, swatches, eraser),
    h('div', { class: 'tool-row' }, nibs, bucket, h('span', { class: 'gap' }), undo, redo, clear, h('span', { class: 'gap' }), pass),
  );

  function syncTools(): void {
    pens.sync();
    pass.disabled = store.status !== 'connected';
  }

  pad.onInk = (i, c, w, p, f) => send({ type: 'ink', i, c, w, p, ...(f ? { f } : {}) });
  pad.onUndo = () => send({ type: 'undo' });
  pad.onClear = () => send({ type: 'clear' });
  pad.onChange = syncTools;
  pad.onFull = () => {
    sfx.nope();
    toast(pad.filling ? 'That is a lot of paint! Undo a fill or clear the page.' : 'This page is full! Undo something or clear it.');
  };
  pad.load(store.canvas.strokes);
  onCanvas((change) => {
    if (change.kind === 'load') pad.load(store.canvas.strokes);
    else if (change.kind === 'grew') pad.grew(change.i, change.from);
    else pad.repaint();
    syncTools();
  });

  const keys = (e: KeyboardEvent) => {
    if (!pad.enabled || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
    if ((e.target as HTMLElement | null)?.closest('input')) return;
    e.preventDefault();
    if (e.shiftKey) pad.redo();
    else pad.undo();
  };
  window.addEventListener('keydown', keys);

  // ---- the clock runs on its own between state updates
  function clock(): void {
    const s = store.state;
    const r = s?.round;
    if (!s || !r || s.phase !== 'draw') {
      points.hidden = true;
      fuse.style.width = '0';
      return;
    }
    const elapsed = Math.max(0, serverNow() - r.startedAt);
    points.hidden = false;
    points.textContent = String(awardAt(elapsed));
    fuse.style.width = `${Math.max(0, 1 - elapsed / ROUND_MS) * 100}%`;
    fuse.classList.toggle('low', elapsed > ROUND_MS * 0.75);
  }
  const timer = setInterval(clock, 200);

  const status = h('div', { class: 'status' }, word, points, h('div', { class: 'fuse' }, fuse));
  const el = h(
    'section',
    { class: 'screen play' },
    status,
    h('div', { class: 'pad-stage' }, pad.el),
    tools,
    h('aside', { class: 'side' }, people.el, chat.el),
  );
  pad.el.append(banner);
  syncTools();

  // ---- typing mode: the keyboard up, the page shrinks to fit above it. The points bubble
  // comes down to the typing line; the scores follow it below (styles.css).
  let typing = false;
  const stopKeyboard = trackKeyboard(chat.input, (on) => {
    typing = on;
    (typing ? chat.form : status).append(points);
  });
  // The chat and the player list are used with the keyboard up: a tap there keeps it up.
  keepKeyboard(chat.el, chat.input);
  keepKeyboard(people.el, chat.input);

  /** Put the keyboard away and the page back. A half-typed line stays in the box; a desktop, where nothing shrank, keeps its focus. */
  const stopTyping = (): void => {
    if (typing) chat.input.blur();
  };
  /** The phase and the pen as of the last update, to notice a round ending or the pen arriving. */
  let wasPhase = '';
  let wasDrawing = false;
  /** The last turn this player drew: the pad lives as long as the game, the tools start afresh every turn. */
  let drewTurn = -1;
  /** The turn whose word has been written out. */
  let inkedTurn = -1;

  return {
    el,
    update() {
      const s = store.state!;
      const r = s.round;
      if (!r) return;
      const drawing = amDrawing();
      pad.enabled = drawing && store.status === 'connected';
      tools.hidden = !drawing;
      el.classList.toggle('mine', drawing);
      // a round just ended, or the pen just came to us: everyone gets the whole page back
      if ((wasPhase === 'draw' && s.phase !== 'draw') || (drawing && !wasDrawing)) stopTyping();
      // the drawer has no chat: nothing to bring the keyboard up over the page they draw on
      chat.el.hidden = drawing;
      wasPhase = s.phase;
      wasDrawing = drawing;
      if (drawing && r.turn !== drewTurn) {
        drewTurn = r.turn;
        pens.reset();
      }

      const res = s.phase === 'between' ? s.result : null;
      if (res) {
        // written out once a turn: a chat line coming in must not write it again
        if (inkedTurn !== r.turn) {
          inkedTurn = r.turn;
          word.replaceChildren(h('span', { class: 'word-label' }, 'It was'), h('span', { class: 'prompt-word', style: `--tilt:${tilt(res.word, 1.5)}deg` }, h('span', { class: 'inked' }, res.word)));
        }
      } else if (drawing) {
        const w = store.task?.word ?? '…';
        word.replaceChildren(h('span', { class: 'word-label' }, 'Draw'), h('span', { class: 'prompt-word', style: `--tilt:${tilt(w, 1.5)}deg;--n:${Math.max(1, ...w.split(' ').map((p) => [...p].length))}` }, w), h('span', { class: 'prompt-rule' }, 'No letters or numbers!'));
      } else {
        const label = h('span', { class: 'word-label' }, h('b', null, nameOf(r.drawerId)), ' is drawing');
        word.replaceChildren(...(r.hint === null ? [label] : [label, hintBoxes(r.hint)]));
      }

      banner.hidden = !res;
      if (res) {
        banner.className = `banner${res.winnerId ? ' won' : ''}`;
        banner.replaceChildren(
          res.winnerId
            ? h(
                'span',
                null,
                h('b', null, res.winnerId === s.selfId ? 'You' : nameOf(res.winnerId)),
                ` got it! +${res.award} for ${res.winnerId === s.selfId ? 'you' : nameOf(res.winnerId)} and ${res.drawerId === s.selfId ? 'you' : nameOf(res.drawerId)}.`,
              )
            : h('span', null, "Time's up! Nobody scores."),
        );
      }

      people.update();
      chat.update();
      syncTools();
      clock();
    },
    destroy() {
      stopKeyboard();
      clearInterval(timer);
      onCanvas(null);
      window.removeEventListener('keydown', keys);
      pad.destroy();
    },
  };
}
