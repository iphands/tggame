import { h } from '@tggame/base/client/dom';
import { gameNightLink } from '@tggame/base/client/gameNight';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import { clamp } from '@tggame/base/shared/num';
import {
  CUSTOMERS,
  HAIR_STYLES,
  brushHair,
  chooseGuide,
  cutHair,
  dryHair,
  dyeHair,
  washHair,
  type Customer,
  type HairState,
} from '../../shared/src/salon';
import { ColourWheel } from './colourWheel';
import { SalonRenderer, type ScenePoint, type Station, type Tool } from './render';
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
const saveNote = h('span', { class: 'save-note' }, 'Saved on this device');
const statusEl = h('p', { class: 'status', 'aria-live': 'polite' });
const canvas = h('canvas', {
  class: 'scene-canvas',
  'aria-label': 'The customer in the salon chair. Swipe on the hair to use the chosen tool.',
});
const canvasWrap = h('div', { class: 'canvas-wrap' }, canvas);
const sceneCard = h('section', { class: 'scene-card' }, [
  h('div', { class: 'scene-heading' }, [stationLabel, saveNote]),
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

function selectCustomer(customer: Customer): void {
  if (customer.id === current.id) return;
  persist();
  current = customer;
  hair = loadHair(current);
  station = 'chair';
  tool = 'scissors';
  dyeOpen = false;
  setStatus(`${current.name} is ready. Choose a tool and swipe the hair.`);
  persist();
  refresh();
}

function selectStation(next: Station): void {
  station = next;
  dyeOpen = false;
  setStatus(stationInfo[next].text);
  refresh();
}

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
    const selected = button.dataset.style === hair.guide;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  guideLabel.textContent = hair.guide
    ? `Guide: ${HAIR_STYLES.find((style) => style.id === hair.guide)?.name ?? hair.guide}`
    : 'No guide chosen';
  colourPreview.style.background = pendingColour;
  colourPreview.textContent = pendingColour;
  renderer.render(current, hair, station);
}

// ---- chair tools

const toolButtons = (['scissors', 'brush'] as Tool[]).map((id) => {
  const button = h('button', {
    class: 'tool-button',
    type: 'button',
    'data-tool': id,
    onClick: () => {
      tool = id;
      setStatus(id === 'scissors' ? 'Scissors in hand. Swipe across the hair to trim it.' : 'Brush in hand. Swipe to smooth the hair.');
      refresh();
    },
  }, id === 'scissors' ? '✂ Scissors' : '⌁ Brush');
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

const guideLabel = h('p', { class: 'guide-label' });
const styleStrip = h('div', { class: 'style-strip', 'aria-label': 'Ready-made hairstyles. Swipe or tap a style.' });
const styleButtons = HAIR_STYLES.map((style) => {
  const button = h('button', {
    class: 'style-card',
    type: 'button',
    'data-style': style.id,
    onClick: () => {
      hair = chooseGuide(hair, style.id);
      persist();
      setStatus(`${style.name} is your guide. Swipe the hair yourself to cut it.`);
      refresh();
    },
  }, [
    h('span', { class: 'style-icon', 'aria-hidden': 'true' }, style.id === 'curls' ? '∿' : style.id === 'pixie' ? '⌃' : '⌒'),
    h('span', {}, style.name),
  ]);
  styleStrip.append(button);
  return button;
});

const stylePrevious = h('button', { class: 'round-button', type: 'button', 'aria-label': 'Previous hairstyle' }, '‹');
const styleNext = h('button', { class: 'round-button', type: 'button', 'aria-label': 'Next hairstyle' }, '›');

function cycleGuide(direction: number): void {
  const index = HAIR_STYLES.findIndex((style) => style.id === hair.guide);
  const next = (index + direction + HAIR_STYLES.length) % HAIR_STYLES.length;
  const style = HAIR_STYLES[next];
  hair = chooseGuide(hair, style.id);
  persist();
  setStatus(`${style.name} is your guide. Swipe the hair yourself to cut it.`);
  refresh();
  styleButtons[next].scrollIntoView({ block: 'nearest', inline: 'center' });
}
stylePrevious.addEventListener('click', () => cycleGuide(-1));
styleNext.addEventListener('click', () => cycleGuide(1));
chairPanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, 'Style machine'),
    h('p', {}, 'Swipe the styles, then tap one as your guide.'),
  ]),
  h('div', { class: 'style-machine' }, [stylePrevious, styleStrip, styleNext]),
  guideLabel,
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
for (const preset of presetColours) {
  const bottle = h('button', {
    class: 'dye-bottle',
    type: 'button',
    'aria-label': `Dye hair ${preset.name}`,
    style: `--bottle:${preset.colour}`,
    onClick: () => {
      hair = dyeHair(hair, preset.colour);
      persist();
      setStatus(`${preset.name} dye applied.`);
      refresh();
    },
  }, [
    h('span', { class: 'bottle-shape', 'aria-hidden': 'true' }),
    h('span', {}, preset.name),
  ]);
  dyeShelf.append(bottle);
}
const mixButton = h('button', {
  class: 'mix-bottle',
  type: 'button',
  onClick: () => {
    dyeOpen = true;
    pendingColour = wheel.colour;
    setStatus('Turn the wheel to mix a colour, then apply it.');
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
    h('p', {}, 'Tap a bottle, or mix your own.'),
  ]),
  dyeShelf,
);

const wheelCanvas = h('canvas', { class: 'colour-wheel', 'aria-label': 'Colour wheel. Drag to choose a colour.' });
const colourPreview = h('span', { class: 'colour-preview' });
const wheel = new ColourWheel(wheelCanvas, (colour) => {
  pendingColour = colour;
  colourPreview.style.background = colour;
  colourPreview.textContent = colour;
});
const applyColour = h('button', {
  class: 'primary-button',
  type: 'button',
  onClick: () => {
    hair = dyeHair(hair, pendingColour);
    dyeOpen = false;
    persist();
    setStatus('Your custom colour is in the hair.');
    refresh();
  },
}, 'Apply colour');
const closeDye = h('button', {
  class: 'secondary-button',
  type: 'button',
  onClick: () => {
    dyeOpen = false;
    setStatus('Back to the chair.');
    refresh();
  },
}, 'Back to tools');
dyePanel.append(
  h('div', { class: 'panel-heading' }, [
    h('h2', {}, 'Mix + +'),
    h('p', {}, 'Drag around the wheel for your own colour.'),
  ]),
  h('div', { class: 'wheel-wrap' }, wheelCanvas),
  h('div', { class: 'colour-choice' }, [colourPreview, h('span', {}, 'Your colour')]),
  h('div', { class: 'button-row' }, [applyColour, closeDye]),
);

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

// ---- one finger on the hair: cut or brush, never both

canvas.addEventListener('pointerdown', (event) => {
  if (station !== 'chair' || dyeOpen || activePointer !== null) return;
  const point = renderer.toScene(event);
  if (!renderer.isHairPoint(point)) {
    setStatus(tool === 'scissors' ? 'Start the swipe on the hair.' : 'Start the brush swipe on the hair.');
    return;
  }
  event.preventDefault();
  activePointer = event.pointerId;
  lastPoint = point;
  canvas.setPointerCapture(event.pointerId);
  if (tool === 'brush') {
    hair = brushHair(hair);
    persist();
    setStatus('Brushing smooth…');
    refresh();
  }
});

canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId !== activePointer || station !== 'chair') return;
  event.preventDefault();
  const point = renderer.toScene(event);
  if (tool === 'scissors') {
    const distance = lastPoint ? Math.hypot(point.x - lastPoint.x, point.y - lastPoint.y) : 0;
    hair = cutHair(hair, renderer.hairIndexAt(point), clamp(0.035 + distance / 500, 0.035, 0.14));
    setStatus('Snip, snip… keep swiping.');
    renderer.render(current, hair, station);
  } else {
    hair = brushHair(hair);
    setStatus('Brushing smooth…');
    renderer.render(current, hair, station);
  }
  lastPoint = point;
});

const finishHairStroke = (event: PointerEvent): void => {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  lastPoint = null;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  persist();
  setStatus(tool === 'scissors' ? 'A fresh trim. Swipe again whenever you like.' : 'Brushed smooth.');
  refresh();
};
canvas.addEventListener('pointerup', finishHairStroke);
canvas.addEventListener('pointercancel', finishHairStroke);

blockTouchZoom();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') renderer.render(current, hair, station);
});

setStatus('Welcome to Hair Hut. Choose a tool and swipe the hair.');
persist();
refresh();
