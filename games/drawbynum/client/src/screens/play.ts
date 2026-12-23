/** Colouring one picture: the board, the numbered colours under it, and the end. */
import { h } from '@tggame/base/client/dom';
import { confetti, toast } from '@tggame/base/client/fx';
import type { Screen } from '@tggame/base/party/shell';
import { toCellX, toCellY } from '../../../shared/src/camera';
import { CATALOGUE } from '../../../shared/src/catalogue';
import { noteFilled } from '../../../shared/src/daily';
import { fill, isDone, isFilled, newProgress, nextColour } from '../../../shared/src/progress';
import type { Puzzle } from '../../../shared/src/puzzle';
import { nearest, patch } from '../../../shared/src/region';
import { buzz, sfx } from '../audio';
import { attachGestures } from '../board/gestures';
import { Board } from '../board/render';
import { lightness, savePicture } from '../png';
import { lastColour, loadProgress, loadStreak, saveProgress, saveStreak, setLastColour, stageOf, today } from '../store';

/** How long after the last cell the progress is written down. */
const SAVE_AFTER_MS = 500;

export interface PlayHooks {
  /** The header's progress label. */
  setProgress(text: string): void;
  /** Buttons for the header while this screen is up. */
  setTools(tools: HTMLElement[]): void;
}

export function playScreen(p: Puzzle, hooks: PlayHooks): Screen {
  /** Shared with the board, so it is changed in place and never replaced. */
  const pr = loadProgress(p);
  const streak = loadStreak();
  const canvas = h('canvas', { class: 'board', 'aria-label': `${p.title}, to colour` });
  const board = new Board(canvas, p, pr);
  const palette = h('div', { class: 'palette', role: 'toolbar', 'aria-label': 'Colours' });
  const end = h('div', { class: 'sheet end', hidden: true });
  const el = h('main', { class: 'screen play' }, h('div', { class: 'board-wrap' }, canvas), palette, end);

  let bucketOn = false;
  /** Cells coloured in the stroke under way, for the climbing tick. */
  let run = 0;
  let saveTimer = 0;
  let wipeArmedAt = 0;
  let warned = false;

  // ---- the header's tools

  const tool = (label: string, glyph: string, onclick: () => void): HTMLButtonElement => h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, title: label, onclick }, glyph);
  const hintBtn = tool('Show me a cell of this colour', '💡', hint);
  const bucketBtn = tool('Bucket: fill a whole patch', '🪣', () => {
    bucketOn = !bucketOn;
    sfx.pop();
    syncTools();
    if (bucketOn) toast('Tap a cell to fill its whole patch');
  });
  const fitBtn = tool('See the whole picture', '⤢', () => board.fit());
  const wipeBtn = tool('Start this picture again', '↺', wipe);
  hooks.setTools([hintBtn, bucketBtn, fitBtn, wipeBtn]);

  function syncTools(): void {
    const done = isDone(pr);
    bucketBtn.classList.toggle('on', bucketOn);
    bucketBtn.setAttribute('aria-pressed', String(bucketOn));
    hintBtn.disabled = bucketBtn.disabled = done;
    wipeBtn.disabled = pr.filled === 0;
    canvas.classList.toggle('bucket', bucketOn);
  }

  // ---- the palette

  const chips = p.palette.map((hex, k) => {
    const n = k + 1;
    return h(
      'button',
      { class: `chip${lightness(hex) > 0.6 ? ' light' : ''}`, type: 'button', style: `--c:${hex}`, onclick: () => pick(n, true) },
      h('span', { class: 'chip-n' }, n),
      h('span', { class: 'chip-left' }),
    );
  });
  palette.append(...chips);

  function syncChip(n: number): void {
    const chip = chips[n - 1];
    const left = pr.left[n];
    chip.classList.toggle('done', left === 0);
    chip.classList.toggle('on', n === board.colour);
    chip.setAttribute('aria-pressed', String(n === board.colour));
    chip.setAttribute('aria-label', left ? `Colour ${n}, ${left} cells left` : `Colour ${n}, finished`);
    chip.lastElementChild!.textContent = left ? String(left) : '✓';
  }

  function pick(n: number, byHand: boolean): void {
    if (!n || n === board.colour) return;
    const was = board.colour;
    board.colour = n;
    board.repaint();
    if (was) syncChip(was);
    syncChip(n);
    setLastColour(p, n);
    chips[n - 1].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    if (byHand) sfx.pop();
  }

  // ---- colouring

  const label = (): string => `${Math.floor((pr.filled / pr.total) * 100)}%`;

  function save(): void {
    clearTimeout(saveTimer);
    saveTimer = 0;
    // work that will not be there tomorrow must not look saved: say so, once
    if (!saveProgress(p, pr) && !warned) {
      warned = true;
      toast('This browser is not keeping your colouring (its storage is full, or it is in private mode).');
    }
    saveStreak(streak);
  }

  /** Colours `cells` (all asking for colour `n`) and does everything that follows from it. */
  function colour(cells: number[], n: number): void {
    let did = 0;
    for (const i of cells) {
      if (!fill(p, pr, i, n)) continue;
      board.ink(i);
      did++;
    }
    if (!did) return;
    if (!saveTimer) saveTimer = window.setTimeout(save, SAVE_AFTER_MS);
    hooks.setProgress(label());
    syncChip(n);
    syncTools();

    if (noteFilled(streak, today(), did)) toast(streak.count > 1 ? `🔥 ${streak.count} days in a row!` : 'Today counts. Come back tomorrow for two in a row!');

    if (isDone(pr)) return finish(true);
    if (pr.left[n] === 0) {
      sfx.colourDone();
      buzz(30);
      pick(nextColour(pr, n), false);
    }
  }

  function hint(): void {
    if (isDone(pr)) return;
    if (!pr.left[board.colour]) pick(nextColour(pr, board.colour), false);
    const v = board.view;
    const r = canvas.getBoundingClientRect();
    const i = nearest(p, pr, board.colour, toCellX(v, r.width / 2), toCellY(v, r.height / 2));
    if (i < 0) return;
    board.pointAt(i);
    sfx.hint();
  }

  function wipe(): void {
    const now = Date.now();
    if (now - wipeArmedAt > 3000) {
      wipeArmedAt = now;
      toast('Tap again to wipe this picture and start over');
      return;
    }
    wipeArmedAt = 0;
    pr.bits.fill(0);
    pr.left.set(newProgress(p).left);
    pr.filled = 0;
    save();
    board.finished = false;
    end.hidden = true;
    palette.hidden = false;
    board.colour = 0;
    chips.forEach((_, k) => syncChip(k + 1));
    pick(1, false);
    hooks.setProgress(label());
    syncTools();
    board.fit();
  }

  // ---- the end

  function finish(justNow: boolean): void {
    save();
    bucketOn = false;
    board.finished = true;
    board.colour = 0;
    board.repaint();
    palette.hidden = true;
    const next = CATALOGUE.find((q) => q.id !== p.id && stageOf(loadProgress(q)) !== 'done');
    end.replaceChildren(
      h('h2', { class: 'headline' }, justNow ? 'Finished!' : p.title),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn primary',
            type: 'button',
            onclick: () => {
              sfx.pop();
              void savePicture(p).then((ok) => {
                if (!ok) toast('That picture would not save. Sorry!');
              });
            },
          },
          'Save picture',
        ),
        next ? h('a', { class: 'btn', href: `#p/${next.id}`, onclick: () => sfx.pop() }, 'Next picture') : null,
        h('a', { class: 'btn', href: '#', onclick: () => sfx.pop() }, 'All pictures'),
      ),
    );
    end.hidden = false;
    syncTools();
    hooks.setProgress('100%');
    if (justNow) {
      board.fit();
      board.celebrate();
      confetti();
      sfx.tada();
      buzz(120);
    }
  }

  // ---- fingers

  const detach = attachGestures(canvas, {
    view: () => board.view,
    setView: (v) => board.setView(v),
    startPaint(sx, sy) {
      if (bucketOn || isDone(pr)) return false;
      const i = board.cellAt(sx, sy);
      if (i < 0 || p.cells[i] !== board.colour || isFilled(pr, i)) return false;
      run = 0;
      this.paintAt(sx, sy);
      return true;
    },
    paintAt(sx, sy) {
      const i = board.cellAt(sx, sy);
      if (i < 0 || p.cells[i] !== board.colour || isFilled(pr, i)) return;
      sfx.fill(run++);
      buzz(6);
      colour([i], board.colour);
    },
    endPaint() {
      run = 0;
    },
    tap(sx, sy) {
      const i = board.cellAt(sx, sy);
      if (i < 0 || !p.cells[i] || isFilled(pr, i)) return;
      if (bucketOn) {
        const cells = patch(p, pr, i);
        bucketOn = false;
        // the bucket brings its own colour: the patch's
        pick(p.cells[i], false);
        sfx.pour();
        buzz(40);
        colour(cells, p.cells[i]);
        syncTools();
        return;
      }
      // not the colour in hand: say so, change nothing
      board.refuse(i);
      sfx.nope();
    },
  });

  const onHide = (): void => {
    if (document.visibilityState === 'hidden') save();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', save);

  // ---- start

  chips.forEach((_, k) => syncChip(k + 1));
  hooks.setProgress(label());
  if (isDone(pr)) finish(false);
  else {
    const start = lastColour(p);
    pick(pr.left[start] ? start : nextColour(pr, 1), false);
  }
  syncTools();

  return {
    el,
    update() {},
    destroy() {
      save();
      detach();
      board.destroy();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      hooks.setTools([]);
      hooks.setProgress('');
    },
  };
}
