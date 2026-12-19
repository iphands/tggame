/** The screens of a turn: pick a word, draw, guess, and wait for the others. */
import { GUESS_MAX } from '../../../shared/src/constants';
import { hasInk, sanitizeGuess } from '../../../shared/src/drawing';
import type { Drawing } from '../../../shared/src/types';
import { sfx } from '../audio';
import { heckle, heckleWait } from '../heckle';
import { h, tilt } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import { DrawPad } from '../pad';
import { drawingCanvas, replay } from '../render';
import { handIn, isHost, isSeated, refresh, saved, send, store } from '../store';
import { applyTextEdit } from '@tggame/base/client/textedit';
import type { Screen } from './index';
import { penTools } from '@tggame/base/party/draw/tools';

/**
 * A single-line text field whose edits are applied by script, which keeps
 * iPadOS from offering "Undo Typing" on every shake (see textedit.ts).
 */
function textField(props: Record<string, unknown>, onChange: () => void): HTMLInputElement {
  const input = h('input', { type: 'text', maxLength: GUESS_MAX, autocomplete: 'off', autocapitalize: 'off', spellcheck: false, ...props });
  input.addEventListener('beforeinput', (e) => {
    const edit = applyTextEdit(input.value, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, e.inputType, e.data, GUESS_MAX);
    if (!edit) return;
    e.preventDefault();
    input.value = edit.value;
    input.setSelectionRange(edit.caret, edit.caret);
    onChange();
  });
  input.addEventListener('input', onChange);
  return input;
}

// ---- pick

export function pickScreen(): Screen {
  const task = store.task;
  const card = task?.kind === 'pick' ? task.card : [];
  const sync = () => (submit.disabled = !sanitizeGuess(own.value) || store.status !== 'connected');
  const own = textField({ class: 'guess-input', placeholder: 'your own word or phrase', enterKeyHint: 'go', 'aria-label': 'Your own word' }, sync);
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Use it');
  const el = h(
    'section',
    { class: 'screen pick' },
    h('h2', { class: 'headline' }, 'Pick your secret word'),
    h('p', { class: 'sub' }, "You'll draw it next."),
    h(
      'div',
      { class: 'cards' },
      card.map((word, index) =>
        h(
          'button',
          {
            class: 'word-card',
            type: 'button',
            style: `--tilt:${tilt(word, 3)}deg;--i:${index}`,
            onclick: () => {
              sfx.done();
              store.editingTurn = -1;
              handIn({ type: 'pick', index });
            },
          },
          word,
        ),
      ),
    ),
    h('p', { class: 'sub or' }, '…or write your own'),
    h(
      'form',
      {
        class: 'guess-form',
        onsubmit: (e: Event) => {
          e.preventDefault();
          const text = sanitizeGuess(own.value);
          if (!text) return;
          sfx.done();
          store.editingTurn = -1;
          handIn({ type: 'write', text });
        },
      },
      own,
      submit,
    ),
  );
  sync();
  return { el, update: sync };
}

// ---- draw

type Draft = { game: number; turn: number; strokes: Drawing };

function loadDraft(game: number, turn: number): Drawing {
  try {
    const d = JSON.parse(saved.draft() ?? 'null') as Draft | null;
    if (d && d.game === game && d.turn === turn && Array.isArray(d.strokes)) return d.strokes;
  } catch {
    /* corrupt draft: start clean */
  }
  return [];
}

export function drawScreen(): Screen {
  const s = store.state!;
  const task = store.task;
  const word = task?.kind === 'draw' ? task.word : '';
  const from = task?.kind === 'draw' ? task.from : '';
  const ownWord = s.turn === 1;
  const pad = new DrawPad(loadDraft(s.game, s.turn));

  const pens = penTools(pad);
  const { swatches, eraser, nibs, bucket, undo, redo, clear } = pens;
  const done = h(
    'button',
    {
      class: 'btn primary done-btn',
      type: 'button',
      onclick: () => {
        if (!hasInk(pad.drawing)) return;
        sfx.done();
        store.editingTurn = -1;
        handIn({ type: 'draw', strokes: pad.drawing });
      },
    },
    'Done!',
  );

  function syncTools(): void {
    pens.sync();
    done.disabled = !hasInk(pad.drawing) || store.status !== 'connected';
  }
  pad.onChange = () => {
    saved.setDraft(JSON.stringify({ game: s.game, turn: s.turn, strokes: pad.drawing } satisfies Draft));
    syncTools();
  };
  pad.onFull = () => {
    sfx.nope();
    toast(pad.filling ? 'That is a lot of paint! Undo a fill or hand it in.' : 'This page is full! Undo something or hand it in.');
  };

  const keys = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
    e.preventDefault();
    if (e.shiftKey) pad.redo();
    else pad.undo();
  };
  window.addEventListener('keydown', keys);

  const el = h(
    'section',
    { class: 'screen draw' },
    h(
      'div',
      { class: 'prompt' },
      h('span', { class: 'prompt-label' }, ownWord ? 'Draw your word' : `${from} wrote`),
      h('span', { class: 'prompt-word', style: `--tilt:${tilt(word, 1.5)}deg` }, word),
      h('span', { class: 'prompt-rule' }, 'No letters or numbers!'),
    ),
    h('div', { class: 'pad-stage' }, pad.el),
    h(
      'div',
      { class: 'tools' },
      h('div', { class: 'swatches' }, swatches, eraser),
      h('div', { class: 'tool-row' }, nibs, bucket, h('span', { class: 'gap' }), undo, redo, clear),
    ),
    done,
  );
  syncTools();

  return {
    el,
    update: syncTools,
    destroy() {
      window.removeEventListener('keydown', keys);
      pad.destroy();
    },
  };
}

// ---- guess

export function guessScreen(): Screen {
  const task = store.task;
  const strokes = task?.kind === 'guess' ? task.strokes : [];
  const from = task?.kind === 'guess' ? task.from : '';
  const blank = !hasInk(strokes);
  const canvas = drawingCanvas([]);
  const stop = replay(canvas, strokes);
  const sync = () => (submit.disabled = !sanitizeGuess(input.value) || store.status !== 'connected');
  const input = textField({ class: 'guess-input', placeholder: 'What on earth is this?', enterKeyHint: 'send', 'aria-label': 'Your guess' }, sync);
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Guess!');

  const el = h(
    'section',
    { class: 'screen guess' },
    h('p', { class: 'prompt-label center' }, blank ? `${from} left the page blank. Guess anyway!` : h('span', null, h('b', null, from), ' drew this. What is it?')),
    h('div', { class: 'pad-stage' }, h('div', { class: 'paper-sheet', title: 'Tap to watch it again', onclick: () => replay(canvas, strokes) }, canvas)),
    h(
      'form',
      {
        class: 'guess-form',
        onsubmit: (e: Event) => {
          e.preventDefault();
          const text = sanitizeGuess(input.value);
          if (!text) return;
          sfx.done();
          store.editingTurn = -1;
          handIn({ type: 'guess', text });
        },
      },
      input,
      submit,
    ),
  );
  sync();
  if (matchMedia('(pointer: fine)').matches) setTimeout(() => input.focus(), 50);
  return { el, update: sync, destroy: stop };
}

// ---- waiting (and watching, for spectators)

const QUIPS = [
  'Great art takes time. So does this.',
  'Somewhere, an art teacher is weeping.',
  'No letters. No numbers. No mercy.',
  'It looked better in their head.',
  'Is it a horse? It is always a horse.',
  'Confidence matters more than accuracy.',
];

export function waitScreen(): Screen {
  const s0 = store.state!;
  const seated = isSeated();
  const list = h('div', { class: 'wait-list' });
  const title = h('h2', { class: 'headline' });
  const change = h(
    'button',
    {
      class: 'btn',
      type: 'button',
      onclick: () => {
        store.editingTurn = store.state!.turn;
        refresh();
      },
    },
    s0.phase === 'draw' ? 'Keep drawing' : 'Change my answer',
  );
  /** Who the big button shouts at next: it works its way round everyone still busy. */
  let nextTarget = 0;
  const slowpokes = (): string[] => {
    const s = store.state!;
    return s.seats.filter((id) => id !== s.selfId && s.players.some((p) => p.id === id && !p.done));
  };
  const restingFor = h('span', { class: 'resting-for' });
  // This button is never rebuilt, so a press survives other players' heckles changing the list above it.
  const heckleAll = h(
    'button',
    {
      class: 'btn primary heckle-all',
      type: 'button',
      onclick: () => {
        const ids = slowpokes();
        if (ids.length && heckle(ids[nextTarget % ids.length])) nextTarget++;
        rest();
      },
    },
    h('span', { class: 'ready' }, '📣 Heckle the slowpokes!'),
    restingFor,
  );
  /** Heckle buttons sit out the cooldown; the big one counts it down. */
  function rest(): void {
    const wait = heckleWait();
    const off = wait > 0 || store.status !== 'connected';
    const label = wait > 0 ? `📣 Heckle again in ${Math.ceil(wait / 1000)}…` : '';
    if (restingFor.textContent !== label) restingFor.textContent = label;
    heckleAll.classList.toggle('resting', wait > 0);
    heckleAll.disabled = off;
    for (const btn of list.querySelectorAll<HTMLButtonElement>('[data-heckle]')) btn.disabled = off;
  }
  const resting = window.setInterval(rest, 100);
  // The rows are rebuilt on every update, so a row's button reacts on press, not on release.
  list.addEventListener('pointerdown', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-heckle]');
    if (!btn) return;
    heckle(btn.dataset.heckle!);
    rest();
  });
  const el = h(
    'section',
    { class: 'screen wait' },
    h(
      'div',
      { class: 'sheet spiral' },
      title,
      h('p', { class: 'sub' }, QUIPS[(s0.turn + s0.game) % QUIPS.length]),
      list,
      seated && h('div', { class: 'row' }, heckleAll, change),
    ),
  );
  return {
    el,
    update() {
      const s = store.state!;
      const players = s.seats.map((id) => s.players.find((p) => p.id === id)!).filter(Boolean);
      const left = players.filter((p) => !p.done).length;
      const what = s.phase === 'pick' ? 'picking' : s.phase === 'draw' ? 'drawing' : 'guessing';
      title.textContent = seated ? `Page handed in! ${left} still ${what}…` : `You're watching. ${left} still ${what}…`;
      const host = isHost();
      // only those who have handed in may heckle, and only those who have not can be heckled
      const mayHeckle = seated && s.submitted;
      heckleAll.hidden = !mayHeckle || left === 0;
      list.replaceChildren(
        ...players.map((p) =>
          h(
            'div',
            { class: `wait-row${p.done ? ' done' : ''}${p.connected ? '' : ' away'}${s.heckle?.targetId === p.id && !p.done ? ' heckled' : ''}` },
            h('span', { class: 'avatar', style: `--c:${p.color}` }, p.name.slice(0, 1).toUpperCase()),
            h('span', { class: 'wait-name' }, p.name, p.id === s.selfId && h('i', { class: 'tag you' }, 'you')),
            h('span', { class: 'wait-state' }, p.done ? '✓ done' : p.connected ? h('span', { class: 'scribbling' }, '✎') : 'away'),
            mayHeckle &&
              !p.done &&
              p.id !== s.selfId &&
              h('button', { class: 'btn small heckle-one', type: 'button', title: `Heckle ${p.name}`, 'data-heckle': p.id, 'aria-label': `Heckle ${p.name}` }, '📣'),
            host &&
              !p.done &&
              p.id !== s.selfId &&
              h(
                'button',
                {
                  class: 'btn small',
                  type: 'button',
                  title: 'Hand in a blank page for them',
                  onclick: () => confirm(`Skip ${p.name}? They hand in a blank page this turn.`) && send({ type: 'skip', playerId: p.id }),
                },
                'Skip',
              ),
          ),
        ),
      );
      rest();
    },
    destroy: () => clearInterval(resting),
  };
}
