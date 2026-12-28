import { h } from '@tggame/base/client/dom';
import { gameNightLink } from '@tggame/base/client/gameNight';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import { clamp } from '@tggame/base/shared/num';
import {
  CUSTOMERS,
  HAIR_STYLES,
  applyHairStyle,
  brushHair,
  cutHair,
  dryHair,
  dyeHair,
  washHair,
  type Customer,
  type HairState,
  type HairStyle,
} from '../../shared/src/salon';
import { ColourWheel } from './colourWheel';
import { SalonRenderer, drawStylePreview, drawToolIcon, type ScenePoint, type Station, type Tool } from './render';
import { loadCurrentCustomer, loadHair, saveCurrentCustomer, saveHair } from './store';

const app = document.getElementById('app');
if (!app) throw new Error('Hair Hut could not find its page');

let current: Customer = loadCurrentCustomer();
let hair: HairState = loadHair(current);
let station: Station = 'chair';
let tool: Tool = 'scissors';
let dyeOpen = false;
let pendingColour = '#f49ac1';
let activePointer: number | null = null;
let lastPoint: ScenePoint | null = null;
let strokeChanged = false;
let saveWorked = true;

// ---- page skeleton

const brand = h('div', { class: 'brand' }, [
  h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, '✂'),
  h('span', {}, 'Hair Hut'),
]);
const customerTabs = h('nav', { class: 'customer-tabs', 'aria-label': 'Choose a customer' });
const header = h('header', { id: 'top' }, [brand, customerTabs]);
const shelf = gameNightLink();
if (shelf) header.append(shelf.el);

const stationLabel = h('div', { class: 'station-label' });
const activeColour = h('span', { class: 'active-colour' });
const saveNote = h('span', { class: 'save-note' }, 'Saved on this device');
const statusEl = h('p', { class: 'status', 'aria-live': 'polite' });
const canvas = h('canvas', {
  class: 'scene-canvas',
  'aria-label': 'The customer in the salon chair. Swipe on the hair to use the chosen tool.',
});
const canvasWrap = h('div', { class: 'canvas-wrap' }, canvas);
const sceneCard = h('section', { class: 'scene-card' }, [
  h('div', { class: 'scene-heading' }, [stationLabel, activeColour, saveNote]),
  canvasWrap,
  statusEl,
]);

const stationTabs = h('div', { class: 'station-tabs', 'aria-label': 'Salon stations' });
const chairPanel = h('section', { class: 'panel chair-panel', 'aria-label': 'Cutting and styling' });
const washPanel = h('section', { class: 'panel station-panel', 'aria-label': 'Wash station' });
const dryPanel = h('section', { class: 'panel station-panel', 'aria-label': 'Dry station' });
const dyePanel = h('section', { class: 'panel dye-panel', 'aria-label': 'Mix a hair colour' });
const controls = h('aside', { class: 'controls' }, [stationTabs, chairPanel, washPanel, dryPanel, dyePanel]);
const layout = h('div', { class: 'salon-layout' }, [sceneCard, controls]);
const screen = h('main', { id: 'screen' }, layout);
app.replaceChildren(header, screen);

const renderer = new SalonRenderer(canvas);

// ---- customers and stations

const customerButtons = CUSTOMERS.map((customer) => {
  const button = h('button', {
    class: 'customer-tab',
    type: 'button',
    onClick: () => selectCustomer(customer),
  }, [
    h('span', { class: 'customer-dot', style: `background:${customer.hairColour}` }),
    h('span', {}, customer.name),
  ]);
  customerTabs.append(button);
  return button;
});

const stationInfo: Record<Station, { label: string; title: string; text: string }> = {
  chair: { label: 'Chair', title: 'Cut & style', text: 'Choose a tool, then swipe on the hair.' },
  wash: { label: 'Wash', title: 'Wash station', text: 'A clean rinse, whenever you want it.' },
  dry: { label: 'Dry', title: 'Dry station', text: 'Dry the hair with the dryer.' },
};
const stationButtons = (Object.keys(stationInfo) as Station[]).map((id) => {
  const button = h('button', {
    class: 'station-tab',
    type: 'button',
    onClick: () => selectStation(id),
  }, stationInfo[id].label);
  stationTabs.append(button);
  return button;
});

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function persist(): boolean {
  saveCurrentCustomer(current);
  saveWorked = saveHair(current, hair);
  saveNote.textContent = saveWorked ? 'Saved on this device' : 'Save unavailable in this browser';
  return saveWorked;
}

function cancelHairStroke(): void {
  if (activePointer === null) return;
  const pointer = activePointer;
  activePointer = null;
  lastPoint = null;
  if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  persist();
  strokeChanged = false;
  renderer.setHighlight(null, pendingColour);
}

function selectCustomer(customer: Customer): void {
  if (customer.id === current.id) return;
  cancelHairStroke();
  persist();
  current = customer;
  hair = loadHair(current);
  station = 'chair';
  tool = 'scissors';
  dyeOpen = false;
  renderer.setHighlight(null, pendingColour);
  setStatus(`${current.name} is ready. Choose a tool and swipe the hair.`);
  persist();
  refresh();
}

function selectStation(next: Station): void {
  cancelHairStroke();
  station = next;
  tool = 'scissors';
  dyeOpen = false;
  renderer.setHighlight(null, pendingColour);
  setStatus(stationInfo[next].text);
  refresh();
}

function selectDye(colour: string, name: string): void {
  cancelHairStroke();
  station = 'chair';
  tool = 'dye';
  pendingColour = colour;
  dyeOpen = false;
  renderer.setHighlight(null, pendingColour);
  setStatus(`${name} dye in hand. Drag on the hair to colour this section.`);
  refresh();
}

function selectTool(id: Tool): void {
  cancelHairStroke();
  station = 'chair';
  tool = id;
  dyeOpen = false;
  renderer.setHighlight(null, pendingColour);
  setStatus(id === 'scissors' ? 'Scissors in hand. Swipe across the hair to trim it.' : id === 'brush' ? 'Brush in hand. Swipe to smooth the hair.' : 'Dye in hand. Drag on the hair to colour a section.');
  refresh();
}

// ---- chair tools

const toolButtons = (['scissors', 'brush'] as Tool[]).map((id) => {
  const icon = h('canvas', { class: 'tool-icon', 'aria-hidden': 'true' });
  drawToolIcon(icon, id);
  const button = h('button', {
    class: 'tool-button',
    type: 'button',
    'data-tool': id,
    onClick: () => selectTool(id),
  }, [icon, h('span', {}, id === 'scissors' ? 'Scissors' : 'Brush')]);
  return button;
});
const toolRow = h('div', { class: 'tool-row' }, toolButtons);
chairPanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, 'On the table'),
    h('p', {}, 'Pick a tool. One finger does one thing.'),
  ]),
  toolRow,
);

// ---- the ready-made style machine

const styleLabel = h('p', { class: 'style-label' });

function applyStyle(style: HairStyle): void {
  cancelHairStroke();
  const name = HAIR_STYLES.find((item) => item.id === style)?.name ?? style;
  hair = applyHairStyle(hair, style);
  station = 'chair';
  tool = 'scissors';
  dyeOpen = false;
  renderer.setHighlight(null, pendingColour);
  persist();
  setStatus(`${name} applied as a fresh style. Scissors ready - swipe to trim.`);
  refresh();
}

const styleStrip = h('div', { class: 'style-strip', 'aria-label': 'Ready-made hairstyles. Tap a style or use the arrows to apply it.' });
const styleButtons = HAIR_STYLES.map((style) => {
  const preview = h('canvas', { class: 'style-preview', 'aria-hidden': 'true' });
  drawStylePreview(preview, style.id);
  const button = h('button', {
    class: 'style-card',
    type: 'button',
    'data-style': style.id,
    onClick: () => applyStyle(style.id),
  }, [preview, h('span', {}, style.name)]);
  styleStrip.append(button);
  return button;
});

const stylePrevious = h('button', { class: 'round-button', type: 'button', 'aria-label': 'Apply previous hairstyle' }, '‹');
const styleNext = h('button', { class: 'round-button', type: 'button', 'aria-label': 'Apply next hairstyle' }, '›');

function cycleStyle(direction: number): void {
  const index = Math.max(0, HAIR_STYLES.findIndex((style) => style.id === hair.style));
  const next = (index + direction + HAIR_STYLES.length) % HAIR_STYLES.length;
  applyStyle(HAIR_STYLES[next].id);
  styleButtons[next].scrollIntoView({ block: 'nearest', inline: 'center' });
}
stylePrevious.addEventListener('click', () => cycleStyle(-1));
styleNext.addEventListener('click', () => cycleStyle(1));
chairPanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, 'Style machine'),
    h('p', {}, 'Swipe to browse. Tap a style or use the arrows to apply it.'),
  ]),
  h('div', { class: 'style-machine' }, [stylePrevious, styleStrip, styleNext]),
  styleLabel,
);

// ---- dye shelf and the custom colour wheel

const presetColours: readonly { colour: string; name: string }[] = [
  { colour: '#f49ac1', name: 'Pink' },
  { colour: '#b7a4ed', name: 'Lilac' },
  { colour: '#a9dfd2', name: 'Mint' },
  { colour: '#ffd58a', name: 'Peach' },
  { colour: '#f2c6a5', name: 'Sand' },
  { colour: '#6b455f', name: 'Plum' },
];
const dyeShelf = h('div', { class: 'dye-shelf' });
const dyeButtons: HTMLButtonElement[] = [];
for (const preset of presetColours) {
  const bottle = h('button', {
    class: 'dye-bottle',
    type: 'button',
    'data-colour': preset.colour,
    'aria-label': `Pick ${preset.name} dye`,
    style: `--bottle:${preset.colour}`,
    onClick: () => selectDye(preset.colour, preset.name),
  }, [
    h('span', { class: 'bottle-shape', 'aria-hidden': 'true' }),
    h('span', {}, preset.name),
  ]);
  dyeButtons.push(bottle);
  dyeShelf.append(bottle);
}
const mixButton = h('button', {
  class: 'mix-bottle',
  type: 'button',
  onClick: () => {
    cancelHairStroke();
    station = 'chair';
    tool = 'dye';
    dyeOpen = true;
    pendingColour = wheel.colour;
    setStatus('Turn the wheel to mix a colour, then use it on the hair.');
    refresh();
    wheel.refresh();
  },
}, [
  h('span', { class: 'bottle-shape', 'aria-hidden': 'true' }),
  h('span', {}, 'Mix'),
  h('span', { class: 'plus-row', 'aria-hidden': 'true' }, '+ +'),
]);
dyeShelf.append(mixButton);
chairPanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, 'Dye shelf'),
    h('p', {}, 'Pick a bottle, then drag the colour onto the hair.'),
  ]),
  dyeShelf,
);

const wheelCanvas = h('canvas', { class: 'colour-wheel', 'aria-label': 'Colour wheel. Drag to choose a colour.' });
const colourPreview = h('span', { class: 'colour-preview' });
const colourValue = h('span', { class: 'colour-value' }, pendingColour);
const wheel = new ColourWheel(wheelCanvas, (colour) => {
  pendingColour = colour;
  colourPreview.style.background = colour;
  colourValue.textContent = colour;
});
const applyColour = h('button', {
  class: 'primary-button',
  type: 'button',
  onClick: () => {
    cancelHairStroke();
    station = 'chair';
    pendingColour = wheel.colour;
    tool = 'dye';
    dyeOpen = false;
    setStatus('Custom colour in hand. Drag on the hair to apply it.');
    refresh();
  },
}, 'Use this colour');
const closeDye = h('button', {
  class: 'secondary-button',
  type: 'button',
  onClick: () => {
    cancelHairStroke();
    tool = 'scissors';
    dyeOpen = false;
    setStatus('Back to tools.');
    refresh();
  },
}, 'Back to tools');
dyePanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, 'Mix + +'),
    h('p', {}, 'Drag around the wheel, then use your colour on the hair.'),
  ]),
  h('div', { class: 'wheel-wrap' }, wheelCanvas),
  h('div', { class: 'colour-choice' }, [colourPreview, h('span', {}, 'Your colour'), colourValue]),
  h('div', { class: 'button-row' }, [applyColour, closeDye]),
);

// A compact toolbar keeps tool and colour choice above the canvas on phones.
const quickTools = h('div', { class: 'quick-tools', 'aria-label': 'Quick salon tools' });
const quickScissors = h('button', {
  class: 'quick-tool',
  type: 'button',
  'data-quick-tool': 'scissors',
  onClick: () => selectTool('scissors'),
}, 'Scissors');
const quickBrush = h('button', {
  class: 'quick-tool',
  type: 'button',
  'data-quick-tool': 'brush',
  onClick: () => selectTool('brush'),
}, 'Brush');
const quickDye = h('select', { class: 'quick-dye', 'aria-label': 'Choose dye colour' });
for (const preset of presetColours) quickDye.append(h('option', { value: preset.colour }, preset.name));
quickDye.append(h('option', { value: 'custom' }, 'Custom…'));
const chooseQuickDye = (): void => {
  if (quickDye.value === 'custom') {
    mixButton.click();
    return;
  }
  const preset = presetColours.find((colour) => colour.colour === quickDye.value);
  if (preset) selectDye(preset.colour, preset.name);
};
quickDye.addEventListener('change', chooseQuickDye);
quickDye.addEventListener('click', () => {
  if (station !== 'chair' || tool !== 'dye') chooseQuickDye();
});
quickTools.append(quickScissors, quickBrush, quickDye);
sceneCard.insertBefore(quickTools, canvasWrap);

// ---- separate wash and dry stations

const washButton = h('button', {
  class: 'primary-button',
  type: 'button',
  onClick: () => {
    hair = washHair(hair);
    persist();
    setStatus('Clean and wet. The hair is ready for the dryer.');
    refresh();
  },
}, 'Wash hair');
washPanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, stationInfo.wash.title),
    h('p', {}, stationInfo.wash.text),
  ]),
  h('div', { class: 'station-art', 'aria-hidden': 'true' }, '≈'),
  washButton,
);

const dryButton = h('button', {
  class: 'primary-button',
  type: 'button',
  onClick: () => {
    hair = dryHair(hair);
    persist();
    setStatus('Dry and fluffy. Back to the chair whenever you like.');
    refresh();
  },
}, 'Dry hair');
dryPanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, stationInfo.dry.title),
    h('p', {}, stationInfo.dry.text),
  ]),
  h('div', { class: 'station-art', 'aria-hidden': 'true' }, '≋'),
  dryButton,
);

// ---- refresh the visible controls and the painted scene

function refresh(): void {
  customerButtons.forEach((button, index) => {
    const selected = CUSTOMERS[index].id === current.id;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  stationButtons.forEach((button, index) => {
    const id = (Object.keys(stationInfo) as Station[])[index];
    const selected = id === station;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  stationLabel.textContent = `${stationInfo[station].title} · ${current.name}`;
  const dyeActive = station === 'chair' && tool === 'dye';
  activeColour.style.setProperty('--active', pendingColour);
  activeColour.textContent = station !== 'chair'
    ? `${stationInfo[station].label} station`
    : dyeActive ? 'Dye in hand' : tool === 'brush' ? 'Brush' : 'Scissors';
  activeColour.classList.toggle('dye', dyeActive);
  activeColour.title = dyeActive ? `Dye colour ${pendingColour}` : '';
  chairPanel.hidden = station !== 'chair' || dyeOpen;
  washPanel.hidden = station !== 'wash' || dyeOpen;
  dryPanel.hidden = station !== 'dry' || dyeOpen;
  dyePanel.hidden = !dyeOpen;
  toolButtons.forEach((button) => {
    const selected = button.dataset.tool === tool;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  styleButtons.forEach((button) => {
    const selected = button.dataset.style === hair.style;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  styleLabel.textContent = `Style: ${HAIR_STYLES.find((style) => style.id === hair.style)?.name ?? hair.style}`;
  const presetSelected = dyeButtons.some((button) => button.dataset.colour === pendingColour);
  dyeButtons.forEach((button) => {
    const selected = dyeActive && button.dataset.colour === pendingColour;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const mixSelected = dyeActive && !presetSelected;
  mixButton.classList.toggle('selected', mixSelected);
  mixButton.setAttribute('aria-pressed', String(mixSelected));
  const quickScissorsSelected = station === 'chair' && tool === 'scissors';
  const quickBrushSelected = station === 'chair' && tool === 'brush';
  quickScissors.classList.toggle('selected', quickScissorsSelected);
  quickScissors.setAttribute('aria-pressed', String(quickScissorsSelected));
  quickBrush.classList.toggle('selected', quickBrushSelected);
  quickBrush.setAttribute('aria-pressed', String(quickBrushSelected));
  quickDye.classList.toggle('selected', dyeActive);
  quickDye.value = presetColours.some((colour) => colour.colour === pendingColour) ? pendingColour : 'custom';
  colourPreview.style.background = pendingColour;
  colourValue.textContent = pendingColour;
  renderer.render(current, hair, station);
}

// ---- one finger on the hair: cut, brush, or drag dye

/** Sample a pointer segment so a fast drag cannot skip a lock. */
function dyeStroke(from: ScenePoint, to: ScenePoint): void {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(distance / 10));
  let changed = false;
  for (let step = 0; step <= steps; step++) {
    const t = step / steps;
    const point = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    const part = renderer.hairPartAt(point);
    if (!part) continue;
    const next = dyeHair(hair, pendingColour, part.index);
    if (next !== hair) {
      hair = next;
      changed = true;
    }
  }
  if (!changed) return;
  strokeChanged = true;
  setStatus('Dyeing this section… drag to colour more.');
  renderer.render(current, hair, station);
}

/** Cut along the segment with a bounded amount at each sample. */
function cutStroke(from: ScenePoint, to: ScenePoint): void {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(distance / 10));
  const amount = clamp(0.025 + distance / 1000, 0.025, 0.08);
  let changed = false;
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const point = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    const part = renderer.hairPartAt(point);
    if (!part) continue;
    const next = cutHair(hair, part.index, amount);
    if (next.strands.some((length, index) => length !== hair.strands[index]) || next.brushed !== hair.brushed) {
      hair = next;
      changed = true;
    }
  }
  if (!changed) return;
  strokeChanged = true;
  setStatus('Snip, snip… keep swiping.');
  renderer.render(current, hair, station);
}

canvas.addEventListener('pointerdown', (event) => {
  if (station !== 'chair' || dyeOpen || activePointer !== null) return;
  const point = renderer.toScene(event);
  if (!renderer.hairPartAt(point)) {
    setStatus(tool === 'dye' ? 'Start the dye drag on the hair.' : 'Start the swipe on the hair.');
    return;
  }
  event.preventDefault();
  activePointer = event.pointerId;
  lastPoint = point;
  strokeChanged = false;
  canvas.setPointerCapture(event.pointerId);
  renderer.setHighlight(point, tool === 'dye' ? pendingColour : '#674b63', tool);
  if (tool === 'brush') {
    hair = brushHair(hair);
    strokeChanged = true;
    persist();
    setStatus('Brushing smooth…');
    refresh();
  } else if (tool === 'dye') {
    setStatus('Drag across the hair to apply the dye.');
  } else {
    setStatus('Swipe across the hair to trim it.');
  }
});

canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId !== activePointer || station !== 'chair') return;
  event.preventDefault();
  const point = renderer.toScene(event);
  renderer.setHighlight(point, tool === 'dye' ? pendingColour : '#674b63', tool);
  if (tool === 'scissors') {
    cutStroke(lastPoint ?? point, point);
  } else if (tool === 'brush') {
    hair = brushHair(hair);
    strokeChanged = true;
    setStatus('Brushing smooth…');
    renderer.render(current, hair, station);
  } else if (tool === 'dye' && lastPoint && (point.x !== lastPoint.x || point.y !== lastPoint.y)) {
    dyeStroke(lastPoint, point);
  }
  lastPoint = point;
});

const finishHairStroke = (event: PointerEvent): void => {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  lastPoint = null;
  renderer.setHighlight(null, pendingColour);
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  persist();
  if (!strokeChanged) {
    setStatus(tool === 'dye' ? 'Drag across the hair to apply the dye.' : 'Swipe on the hair to use the tool.');
  } else {
    setStatus(tool === 'scissors' ? 'A fresh trim. Swipe again whenever you like.' : tool === 'brush' ? 'Brushed smooth.' : 'Dye applied to this section. Drag again for more.');
  }
  refresh();
};
canvas.addEventListener('pointerup', finishHairStroke);
canvas.addEventListener('pointercancel', finishHairStroke);
canvas.addEventListener('pointerleave', () => {
  if (activePointer === null) renderer.setHighlight(null, pendingColour);
});

blockTouchZoom();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') renderer.render(current, hair, station);
});

setStatus('Welcome to Hair Hut. Choose a tool and swipe the hair.');
persist();
refresh();
