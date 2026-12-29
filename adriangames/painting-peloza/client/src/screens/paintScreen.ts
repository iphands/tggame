/** The nail paint screen: one hand at a time, compact tools along the edge. */
import { h } from '@tggame/base/client/dom';
import { PALETTE, STENCILS, type StrokeTool } from '../../../shared/src/ops';
import {
  DEFAULT_LENGTH, DEFAULT_SHAPE, LENGTHS, SHAPES,
  type LengthId, type ShapeId,
} from '../../../shared/src/nails';
import { findPlate, PLATES, type Plate } from '../../../shared/src/surfaces';
import { sfx } from '../audio';
import { defaultState, PlateCanvas, type PaintState } from '../paint';
import { saveFrench } from '../store';

export function createPaintScreen(initial: string): { el: HTMLElement; destroy: () => void } {
  const state: PaintState = defaultState();
  let plate: Plate = findPlate(initial) ?? PLATES[0];
  let canvas: PlateCanvas | null = null;
  let clearArmed = false;
  let clearTimer = 0;
  let stencilMenuOpen = false;
  let shapeMenuOpen = false;
  let lengthMenuOpen = false;

  const refresh = (): void => {
    for (const b of toolBtns) b.classList.toggle('on', b.dataset.tool === state.tool);
    stencilsBtn.classList.toggle('on', state.tool === 'stencil');
    stencilHint.textContent = state.tool === 'stencil'
      ? `Stencil: ${STENCILS.find((s) => s.id === state.stencil)?.name ?? ''} — tap a nail`
      : '';
    for (const b of swatches) b.classList.toggle('on', b.dataset.colour === state.colour);
    for (const b of handBtns) b.classList.toggle('on', b.dataset.hand === plate.id);
    undoBtn.disabled = !canvas?.canUndo;
    redoBtn.disabled = !canvas?.canRedo;
    sizeVal.textContent = String(state.size);
    stencilMenu.hidden = !stencilMenuOpen;
    shapeMenu.hidden = !shapeMenuOpen;
    lengthMenu.hidden = !lengthMenuOpen;

    const shape = canvas?.currentShape ?? DEFAULT_SHAPE;
    const length = canvas?.currentLength ?? DEFAULT_LENGTH;
    shapeBtn.textContent = `💅 Shape: ${SHAPES.find((s) => s.id === shape)?.name ?? ''}`;
    lengthBtn.textContent = `↕ Length: ${LENGTHS.find((l) => l.id === length)?.name ?? ''}`;
    for (const b of shapeOptions) {
      const on = b.dataset.shape === shape;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    for (const b of lengthOptions) {
      const on = b.dataset.length === length;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    frenchBtn.classList.toggle('on', state.french);
    frenchBtn.setAttribute('aria-pressed', String(state.french));
    zoomOutBtn.disabled = !canvas?.canZoomOut;
    zoomInBtn.disabled = !canvas?.canZoomIn;
  };

  const show = (next: Plate): void => {
    canvas?.destroy();
    plate = next;
    canvas = new PlateCanvas(plate, state, { onEdit: refresh });
    stage.replaceChildren(h('div', { class: 'paint-col' },
      h('div', { class: 'paint-viewport' }, canvas.el),
    ));
    // the first zoom needs the layout: re-apply now that the canvas is mounted
    canvas.setZoomStep(canvas.zoomStepNow);
    refresh();
  };

  const stage = h('div', { class: 'paint-wrap' });

  const toolBtns = (['brush', 'eraser'] as StrokeTool[]).map((t) =>
    h('button', {
      class: 'tool-btn', type: 'button', 'data-tool': t, title: t, 'aria-label': t,
      onclick: () => { state.tool = t; sfx.pop(); refresh(); },
    }, t === 'brush' ? '🖌️' : '🧽'),
  );

  const stencilsBtn = h('button', {
    class: 'tool-btn', type: 'button', title: 'Stencils', 'aria-label': 'Stencils',
    onclick: () => {
      stencilMenuOpen = !stencilMenuOpen;
      shapeMenuOpen = false;
      lengthMenuOpen = false;
      sfx.pop();
      refresh();
    },
  }, '✂️');
  const stencilHint = h('div', { class: 'stencil-hint' });
  const stencilMenu = h('div', { class: 'stencil-menu', hidden: true },
    h('div', { class: 'stencil-menu-title' }, 'Stencils — pick one, then tap a nail'),
    h('div', { class: 'stencil-grid' },
      ...STENCILS.map((s) => h('button', {
        class: 'btn view-btn', type: 'button',
        onclick: () => {
          state.stencil = s.id;
          state.tool = 'stencil';
          stencilMenuOpen = false;
          sfx.pop();
          refresh();
        },
      }, s.name)),
    ),
    h('button', {
      class: 'btn view-btn', type: 'button',
      onclick: () => { stencilMenuOpen = false; sfx.pop(); refresh(); },
    }, 'Close'),
  );

  const shapeOptions: HTMLButtonElement[] = SHAPES.map((s) => h('button', {
    class: 'btn view-btn', type: 'button', 'data-shape': s.id, 'aria-pressed': 'false',
    onclick: () => {
      canvas?.setShape(s.id as ShapeId);
      shapeMenuOpen = false;
      sfx.pop();
      refresh();
    },
  }, s.name));
  const shapeBtn = h('button', {
    class: 'btn view-btn', type: 'button', title: 'Choose nail shape', 'aria-label': 'Nail shape',
    onclick: () => {
      shapeMenuOpen = !shapeMenuOpen;
      lengthMenuOpen = false;
      stencilMenuOpen = false;
      sfx.pop();
      refresh();
    },
  }, '💅 Shape');
  const shapeMenu = h('div', { class: 'stencil-menu style-menu', hidden: true },
    h('div', { class: 'stencil-menu-title' }, 'Nail shape — redraws the nail'),
    h('div', { class: 'stencil-grid' }, ...shapeOptions),
    h('button', {
      class: 'btn view-btn', type: 'button',
      onclick: () => { shapeMenuOpen = false; sfx.pop(); refresh(); },
    }, 'Close'),
  );

  const lengthOptions: HTMLButtonElement[] = LENGTHS.map((l) => h('button', {
    class: 'btn view-btn', type: 'button', 'data-length': l.id, 'aria-pressed': 'false',
    onclick: () => {
      canvas?.setLength(l.id as LengthId);
      lengthMenuOpen = false;
      sfx.pop();
      refresh();
    },
  }, l.name));
  const lengthBtn = h('button', {
    class: 'btn view-btn', type: 'button', title: 'Choose nail length', 'aria-label': 'Nail length',
    onclick: () => {
      lengthMenuOpen = !lengthMenuOpen;
      shapeMenuOpen = false;
      stencilMenuOpen = false;
      sfx.pop();
      refresh();
    },
  }, '↕ Length');
  const lengthMenu = h('div', { class: 'stencil-menu style-menu', hidden: true },
    h('div', { class: 'stencil-menu-title' }, 'Nail length — Short, Medium, or Long'),
    h('div', { class: 'stencil-grid' }, ...lengthOptions),
    h('button', {
      class: 'btn view-btn', type: 'button',
      onclick: () => { lengthMenuOpen = false; sfx.pop(); refresh(); },
    }, 'Close'),
  );

  const swatches = PALETTE.map((colour) => h('button', {
    class: 'swatch', type: 'button', 'data-colour': colour, title: colour, 'aria-label': `Colour ${colour}`,
    style: `background: ${colour}`,
    onclick: () => { state.colour = colour; sfx.pop(); refresh(); },
  }));
  const picker = h('input', {
    class: 'colour-picker', type: 'color', value: state.colour, title: 'Pick any colour', 'aria-label': 'Pick any colour',
    oninput: (e: Event) => { state.colour = (e.target as HTMLInputElement).value; refresh(); },
  });

  const sizeInput = h('input', {
    class: 'size-input', type: 'range', min: 4, max: 60, step: 1, value: state.size,
    'aria-label': 'Brush size',
    oninput: (e: Event) => { state.size = Number((e.target as HTMLInputElement).value); refresh(); },
  });
  const sizeVal = h('span', { class: 'size-val' }, String(state.size));

  const handBtns = PLATES.map((p) => h('button', {
    class: 'btn small hand-btn', type: 'button', 'data-hand': p.id,
    title: p.title, 'aria-label': p.title,
    onclick: () => { if (p.id !== plate.id) { sfx.pop(); show(p); } },
  }, p.title.replace(' Hand', '')));

  const frenchBtn = h('button', {
    class: 'btn view-btn french-toggle', type: 'button', 'aria-pressed': 'false',
    onclick: () => {
      state.french = !state.french;
      saveFrench(state.french);
      canvas?.setFrench(state.french);
      sfx.pop();
      refresh();
    },
  }, 'French tips');

  const zoomOutBtn = h('button', {
    class: 'btn view-btn step-btn', type: 'button', title: 'Zoom out', 'aria-label': 'Zoom out',
    onclick: () => { canvas?.stepZoom(-1); sfx.pop(); refresh(); },
  }, '−');
  const zoomInBtn = h('button', {
    class: 'btn view-btn step-btn', type: 'button', title: 'Zoom in', 'aria-label': 'Zoom in',
    onclick: () => { canvas?.stepZoom(1); sfx.pop(); refresh(); },
  }, '+');
  const prevNailBtn = h('button', {
    class: 'btn view-btn step-btn', type: 'button', title: 'Previous nail', 'aria-label': 'Previous nail',
    onclick: () => { canvas?.stepNail(-1); sfx.pop(); },
  }, '← Prev');
  const nextNailBtn = h('button', {
    class: 'btn view-btn step-btn', type: 'button', title: 'Next nail', 'aria-label': 'Next nail',
    onclick: () => { canvas?.stepNail(1); sfx.pop(); },
  }, 'Next →');

  const undoBtn = h('button', {
    class: 'btn small compact-btn', type: 'button', title: 'Undo', 'aria-label': 'Undo',
    onclick: () => { if (canvas?.undo()) sfx.pop(); },
  }, '↩ Undo');
  const redoBtn = h('button', {
    class: 'btn small compact-btn', type: 'button', title: 'Redo', 'aria-label': 'Redo',
    onclick: () => { if (canvas?.redo()) sfx.pop(); },
  }, '↪ Redo');
  const clearBtn = h('button', {
    class: 'btn small danger compact-btn', type: 'button',
    onclick: () => {
      if (!clearArmed) {
        clearArmed = true;
        clearBtn.textContent = 'Tap again';
        window.clearTimeout(clearTimer);
        clearTimer = window.setTimeout(() => { clearArmed = false; clearBtn.textContent = 'Clear'; }, 2500);
        return;
      }
      clearArmed = false;
      clearBtn.textContent = 'Clear';
      canvas?.clear();
      sfx.nope();
    },
  }, 'Clear');
  const saveBtn = h('button', {
    class: 'btn small primary compact-btn', type: 'button', title: 'Save picture',
    onclick: () => { canvas?.download(); sfx.tada(); },
  }, '⬇ Save');

  const el = h('div', { class: 'screen paint' },
    stage,
    h('div', { class: 'toolbar' },
      h('div', { class: 'tool-row primary' },
        ...toolBtns, stencilsBtn, ...handBtns, zoomOutBtn, zoomInBtn, frenchBtn,
      ),
      stencilHint,
      stencilMenu,
      h('div', { class: 'view-grid' }, shapeBtn, lengthBtn, prevNailBtn, nextNailBtn),
      shapeMenu,
      lengthMenu,
      h('div', { class: 'tool-row palette' }, [...swatches, picker]),
      h('div', { class: 'tool-row actions' },
        h('label', { class: 'size-label' }, 'Size', sizeInput, sizeVal),
        undoBtn, redoBtn, clearBtn, saveBtn,
      ),
    ),
  );
  show(plate);
  return { el, destroy: () => { window.clearTimeout(clearTimer); canvas?.destroy(); } };
}
