/** A picture from a photo: choose it, frame it in the square, say how hard, and colour it. */
import { fitDpr } from '@tggame/base/client/canvas';
import { h } from '@tggame/base/client/dom';
import { toast } from '@tggame/base/client/fx';
import type { Screen } from '@tggame/base/party/shell';
import type { View } from '../../../shared/src/camera';
import type { Puzzle } from '../../../shared/src/puzzle';
import { quantize, type Quantized } from '../../../shared/src/quantize';
import { sfx } from '../audio';
import { attachGestures } from '../board/gestures';
import { loadPhoto, sample } from '../photo';
import { rgbOf } from '../png';
import { MAX_CUSTOM, addCustom, customPuzzles } from '../store';

/** How hard: cells along a side, and the most colours. */
const LEVELS = [
  { name: 'Easy', side: 24, colours: 8 },
  { name: 'Medium', side: 40, colours: 12 },
  { name: 'Hard', side: 64, colours: 18 },
  { name: 'Very hard', side: 96, colours: 24 },
];
/** How long the frame must sit still before the cells are worked out again. */
const SETTLE_MS = 140;

export function createScreen(): Screen {
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const frame = h('canvas', { class: 'frame', 'aria-label': 'Your photo. Drag and pinch to frame it.' });
  const facts = h('p', { class: 'sub' });
  const levels = h('div', { class: 'row levels', role: 'radiogroup', 'aria-label': 'How hard' });
  const make = h('button', { class: 'btn primary big', type: 'button', onclick: finish }, 'Colour it!');
  const choose = (label: string, big: boolean): HTMLButtonElement =>
    h('button', { class: `btn${big ? ' primary big' : ' small'}`, type: 'button', onclick: () => input.click() }, label);
  const start = h(
    'div',
    { class: 'sheet create-start' },
    h('h2', { class: 'headline' }, 'A picture from a photo'),
    h('p', null, 'Pick a photo or take one, and it becomes a picture to colour by number.'),
    choose('Choose a photo', true),
    h('p', { class: 'sub' }, 'Your photo stays on this device. It is never sent anywhere.'),
  );
  const studio = h(
    'div',
    { class: 'sheet studio', hidden: true },
    h('div', { class: 'frame-wrap' }, frame),
    h('p', { class: 'sub' }, 'Drag to move, pinch or scroll to zoom.'),
    levels,
    facts,
    h('div', { class: 'row' }, choose('Another photo', false), make),
  );
  const el = h('main', { class: 'screen create' }, input, start, studio);

  let photo: HTMLCanvasElement | null = null;
  /** Where the photo sits in the frame: `k` is frame pixels per photo pixel. */
  let view: View = { x: 0, y: 0, k: 1 };
  let level = 1;
  let result: Quantized | null = null;
  let settleTimer = 0;
  let size = 1;
  const ctx = frame.getContext('2d')!;

  const levelBtns = LEVELS.map((l, i) =>
    h(
      'button',
      {
        class: 'btn small',
        type: 'button',
        role: 'radio',
        onclick: () => {
          level = i;
          sfx.pop();
          syncLevels();
          settle();
        },
      },
      l.name,
    ),
  );
  levels.append(...levelBtns);

  function syncLevels(): void {
    levelBtns.forEach((b, i) => {
      b.classList.toggle('primary', i === level);
      b.setAttribute('aria-checked', String(i === level));
    });
  }

  /** The frame is always covered by the photo, and the photo cannot be zoomed past its own pixels by much. */
  function clamp(v: View): View {
    if (!photo) return v;
    const cover = Math.max(size / photo.width, size / photo.height);
    const k = Math.min(Math.max(v.k, cover), cover * 8);
    const shown = size / k;
    return { k, x: Math.min(Math.max(v.x, 0), photo.width - shown), y: Math.min(Math.max(v.y, 0), photo.height - shown) };
  }

  function resize(): void {
    const r = frame.getBoundingClientRect();
    if (!r.width) return;
    // the same part of the photo stays framed
    const scale = r.width / size;
    size = r.width;
    const dpr = fitDpr(size, size);
    frame.width = frame.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = clamp({ ...view, k: view.k * scale });
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(frame);

  /** The photo itself while it is being moved; the cells once it has settled. */
  function draw(): void {
    if (!photo) return;
    ctx.clearRect(0, 0, size, size);
    if (!result) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(photo, view.x, view.y, size / view.k, size / view.k, 0, 0, size, size);
      return;
    }
    const n = LEVELS[level].side;
    const img = new ImageData(n, n);
    const rgb = result.palette.map(rgbOf);
    result.cells.forEach((c, i) => {
      if (!c) return;
      img.data.set(rgb[c - 1], i * 4);
      img.data[i * 4 + 3] = 255;
    });
    const small = document.createElement('canvas');
    small.width = small.height = n;
    small.getContext('2d')!.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, size, size);
  }

  function work(): void {
    settleTimer = 0;
    if (!photo) return;
    const l = LEVELS[level];
    const img = sample(photo, view.x, view.y, size / view.k, l.side);
    result = quantize(img.data, l.side, l.side, l.colours);
    const cells = result.cells.reduce((sum, c) => sum + (c ? 1 : 0), 0);
    facts.textContent = `${result.palette.length} colours, ${cells} cells`;
    make.disabled = result.palette.length < 2;
    draw();
  }

  /** Something changed: show the photo now, the cells once it stops changing. */
  function settle(): void {
    result = null;
    make.disabled = true;
    draw();
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(work, SETTLE_MS);
  }

  const detach = attachGestures(frame, {
    view: () => view,
    setView(v) {
      view = clamp(v);
      settle();
    },
    startPaint: () => false,
    paintAt() {},
    endPaint() {},
    tap() {},
  });

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    loadPhoto(file).then(
      (canvas) => {
        photo = canvas;
        start.hidden = true;
        studio.hidden = false;
        size = frame.getBoundingClientRect().width || size;
        const k = Math.max(size / canvas.width, size / canvas.height);
        // start on the middle of the photo
        view = clamp({ k, x: (canvas.width - size / k) / 2, y: (canvas.height - size / k) / 2 });
        resize();
        syncLevels();
        settle();
      },
      () => toast('That file is not a picture this browser can open.'),
    );
  });

  function finish(): void {
    if (!result || result.palette.length < 2) return;
    if (customPuzzles().length >= MAX_CUSTOM) {
      toast(`There is room for ${MAX_CUSTOM} of your own pictures. Throw one away first.`);
      return;
    }
    const n = LEVELS[level].side;
    const stamp = new Date();
    const p: Puzzle = {
      id: `c${stamp.getTime().toString(36)}`,
      title: `Photo, ${stamp.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`,
      w: n,
      h: n,
      palette: result.palette,
      cells: result.cells,
    };
    if (!addCustom(p)) {
      toast('This browser would not keep the picture (its storage is full, or it is in private mode).');
      return;
    }
    sfx.pop();
    location.hash = `#p/${p.id}`;
  }

  return {
    el,
    update() {},
    destroy() {
      clearTimeout(settleTimer);
      observer.disconnect();
      detach();
    },
  };
}
