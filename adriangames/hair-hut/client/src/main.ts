/**
 * Hair Hut. The salon fills the screen and the hair is what it is about: tools lie on one slim
 * table along the edge, you pick one up, and your finger is the tool until you pick another.
 */
import { createDynRes, fitDpr } from '@tggame/base/client/canvas';
import { h, reducedMotion } from '@tggame/base/client/dom';
import { downloadBlob } from '@tggame/base/client/download';
import { gameNightLink } from '@tggame/base/client/gameNight';
import { NO_GL } from '@tggame/base/client/gl/guard';
import { blockTouchZoom } from '@tggame/base/client/noZoom';
import { clamp } from '@tggame/base/shared/num';
import { DYES } from '../../shared/src/colour';
import { CUSTOMERS, type Customer } from '../../shared/src/customers';
import { SCENE_W, STYLES, type StyleId } from '../../shared/src/groom';
import { rgbOf, type CurlMode, type Hair, type Look } from '../../shared/src/hair';
import { ACCESSORIES, FACES, accessoryById, expressionKey, type AccessoryId, type FaceId } from '../../shared/src/looks';
import { HAIR_RADII } from '../../shared/src/radii';
import { buzz, isMuted, setMuted, sfx, unlockAudio } from './audio';
import { Bits, HEART, SPARKLE } from './bits';
import { SalonGl, type Shot } from './salonGl';
import { freshHair, loadAccessory, loadCustomer, loadFace, loadHair, loadMix, saveAccessory, saveCustomer, saveFace, saveHair, saveMix } from './store';
import { guideGeometry, guideRadius, guideVisible } from './guide';
import { TOOLS, toolById, wind, work, type Hold, type Station, type Tool, type ToolId } from './tools';
import { colourWheel } from './wheel';

const app = document.getElementById('app')!;
const art = (name: string): string => `./art/${name}.webp`;

// ---- what is going on

let customer: Customer = loadCustomer();
let hair: Hair = loadHair(customer);
let station: Station = 'chair';
let tool: Tool = toolById('scissors');
/** What was last held at each station: coming back finds it in your hand again. */
const lastAt: Record<Station, ToolId> = { chair: 'scissors', wash: 'shampoo', dry: 'dryer' };
let mix = loadMix();
let dyeHex: string = DYES[0].hex;
let curl: CurlMode = 'curl';
let accessory: AccessoryId = loadAccessory(customer);
let expression: FaceId = loadFace(customer);
const air = new Bits();
interface Moment {
  look: Look;
  accessory: AccessoryId;
  face: FaceId;
}
const undone: Moment[] = [];
const UNDO = 24;

// ---- the page

const canvas = h('canvas', { class: 'scene', 'aria-label': 'Your customer. Drag on the hair to use the tool you are holding.' });
const bar = h('header', { class: 'bar' });
const strip = h('div', { class: 'strip' });
const tray = h('div', { class: 'tray' });
const hint = h('p', { class: 'hint', 'aria-live': 'polite' });
const table = h('nav', { class: 'table', 'aria-label': 'Tools' });
const hand = h('div', { class: 'hand', 'aria-hidden': 'true' });
const sheet = h('div', { class: 'sheet', hidden: true });
const guide = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
guide.setAttribute('class', 'guide');
guide.setAttribute('aria-hidden', 'true');
guide.setAttribute('pointer-events', 'none');
guide.setAttribute('visibility', 'hidden');
const guideCircle = (stroke: string, dash?: string): SVGCircleElement => {
  const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  circle.setAttribute('fill', 'none');
  circle.setAttribute('stroke', stroke);
  circle.setAttribute('stroke-linecap', 'round');
  circle.setAttribute('pointer-events', 'none');
  if (dash) circle.setAttribute('stroke-dasharray', dash);
  return circle;
};
const guideCream = guideCircle('#fff6ec');
const guideLilac = guideCircle('#c9b6f4', '7 6');
guide.append(guideCream, guideLilac);
app.append(canvas, guide, bar, hint, strip, tray, table, hand, sheet);

const icon = (path: string): SVGSVGElement => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.innerHTML = `<path d="${path}"/>`;
  return svg;
};
const UNDO_ICON = 'M9 5 4 10l5 5M4.5 10H14a5.5 5.5 0 0 1 0 11h-3';
const MORE_ICON = 'M5 12h.01M12 12h.01M19 12h.01';
const BOW_ICON = 'M4 10c3.5-6 6-6 8 0 2-6 4.5-6 8 0l-3 4H7zM12 10v8';
const FACE_ICON = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8.5 10h.01M15.5 10h.01M7.5 14c2.5 2.8 6.5 2.8 9 0';
const trayAccessory = h('button', {
  class: 'round tray-btn', 'aria-label': 'Accessories', title: 'Accessories', onclick: () => openAccessories(),
}, icon(BOW_ICON));
const trayFace = h('button', {
  class: 'round tray-btn', 'aria-label': 'Faces', title: 'Faces', onclick: () => openFaces(),
}, icon(FACE_ICON));
tray.append(trayAccessory, trayFace);
trayAccessory.classList.toggle('on', accessory !== 'none');
trayFace.classList.toggle('on', expression !== 'neutral');

const face = h('button', { class: 'face', 'aria-label': 'Choose a customer', onclick: () => openCustomers() });
const faceName = h('b');
const undoButton = h('button', { class: 'round undo', 'aria-label': 'Undo', onclick: () => undo() }, icon(UNDO_ICON));
const moreButton = h('button', { class: 'round', 'aria-label': 'More', onclick: () => openMore() }, icon(MORE_ICON));
const PLACES: readonly { id: Station; name: string; art: string }[] = [
  { id: 'chair', name: 'Style', art: 'chair' },
  { id: 'wash', name: 'Wash', art: 'shower' },
  { id: 'dry', name: 'Dry', art: 'dryer' },
];
const places = PLACES.map(({ id, name, art: pic }) => h('button', { class: `place ${id}`, onclick: () => goTo(id) },
  h('img', { src: art(pic), alt: '', draggable: false }), h('span', {}, name)));
bar.append(face, h('div', { class: 'places', role: 'group', 'aria-label': 'Where in the salon' }, places), undoButton, moreButton);

// ---- the picture

let gl: SalonGl | null = null;
/** Canvas pixels to a scene pixel, and where the scene's corner is, in CSS pixels. */
let scale = 1, left = 0, top = 0, dpr = 1;
const res = createDynRes();
let tall = innerHeight > innerWidth;
let from: Station | null = null;
let slide = 1;
let way = 1;
let blink = 0;
/** 0 open; while above 0 the eyes are closing, shut or opening. */
let blinking = 0;
let content = 0;

const room = (id: Station): string => `${id === 'chair' ? 'salon' : id}-${tall ? 'tall' : 'wide'}`;

const shot = (): Shot => ({
  hair, body: customer.id, eyes: `${customer.id}-eyes`, accessory, face: expression,
  blink, room: room(station), from: from && room(from), slide, way,
});

const loading = new Map<string, Promise<void>>();
function need(name: string): Promise<void> {
  let p = loading.get(name);
  if (!p) {
    p = new Promise<void>((done, failed) => {
      const img = new Image();
      img.onload = () => { gl?.picture(name, img); wake(); done(); };
      img.onerror = () => { loading.delete(name); failed(new Error(`Could not load ${name}`)); };
      img.src = art(name);
    });
    loading.set(name, p);
  }
  return p;
}

/** Fit the customer between the bar and the table: the hair as big as there is room for. */
function layout(): void {
  const w = innerWidth, hgt = innerHeight;
  tall = hgt > w;
  const t = table.getBoundingClientRect();
  const beside = t.height > t.width;
  const right = beside ? t.left : w;
  const floor = beside ? hgt : t.top + 6;
  const ceiling = Math.min(64, hgt * 0.07);
  // From just above the tallest hair to just below the longest.
  scale = Math.min((floor - ceiling) / 1075, right / 690);
  const low = Math.min(1236, 78 + (floor - ceiling) / scale);
  left = right / 2 - 512 * scale;
  top = floor - low * scale;
  dpr = res.dpr(w, hgt, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(hgt * dpr);
  for (const place of PLACES) if (place.id === station) void need(room(place.id));
  syncRetainedPointer();
  showHand();
  wake();
}

let awake = false;
let before = 0;
let owed = 0;
let clock = 0;

function wake(): void {
  if (awake || !gl) return;
  awake = true;
  before = 0;
  requestAnimationFrame(frame);
}

function frame(now: number): void {
  const dt = before ? Math.min(100, now - before) : 16.7;
  before = now;
  res.sample(dt);
  owed = Math.min(owed + dt, 50);
  let busy = false;
  while (owed >= 16) {
    owed -= 16.67;
    busy = step() || busy;
  }
  const want = res.dpr(innerWidth, innerHeight, 2);
  if (Math.abs(want - dpr) > 0.01) layout();
  gl?.draw(shot(), air, scale * dpr, left * dpr, top * dpr);
  if (busy || hair.moving || held) requestAnimationFrame(frame);
  else awake = false;
}

/** One sixtieth of a second of everything. True while there is more to come. */
function step(): boolean {
  clock += 1 / 60;
  let busy = false;
  if (held) {
    const hold = holding();
    if (tool.id === 'clippers') {
      if (armed) clip();
    } else if (armed && tool.id !== 'scissors') {
      if (work(tool.id, hair, hold, air)) {
        changed = true;
        pleased(tool.id);
      }
    }
    spent.x = hold.x; spent.y = hold.y;
    if (!armed) arm();
    hair.step(tool.id === 'dryer' ? wind(hold, clock) : undefined);
  } else hair.step();
  if (slide < 1) {
    slide = Math.min(1, slide + 1 / 34);
    busy = true;
    if (slide >= 1) from = null;
  }
  if (blinking > 0) {
    blinking = Math.max(0, blinking - 1 / 60);
    blink = clamp(Math.min(blinking, BLINK - blinking) * 16, 0, 1);
    if (content > 0) { content -= 1 / 60; blinking = Math.max(blinking, BLINK / 2); }
    busy = true;
  } else blink = 0;
  return air.step() || busy;
}

const BLINK = 0.24;
/** Being brushed, washed or warmed is lovely: eyes close for as long as it lasts. */
function pleased(id: ToolId): void {
  if (id !== 'brush' && id !== 'shampoo' && id !== 'towel') return;
  if (blinking <= 0) blinking = BLINK;
  content = 0.5;
}

function blinkNow(): void {
  setTimeout(blinkNow, 2600 + Math.random() * 3800);
  if (document.hidden || blinking > 0 || reducedMotion()) return;
  blinking = BLINK;
  wake();
}

// ---- a tool in the hand

/** The pointer that is working, or null. */
let held: { id: number; touch: boolean } | null = null;
/** Where the working end of the tool is, on the page. */
const tip = { x: 0, y: 0 };
/** Where it was when the last step used it, in the scene. */
const spent = { x: 0, y: 0 };
/** Where the blades last cut, in the scene. */
const cutAt = { x: 0, y: 0 };
/** A tool does nothing over the table, and blades carried from it wait until you hold them still. */
let armed = true;
let still = 0;
const lastTip = { x: 0, y: 0 };
let changed = false;
let snapshot: Look | null = null;
let angle = 0;
let open = 1;
let hovering = false;
let snipped = 0;

type PointerKind = 'mouse' | 'touch' | 'pen';
/** The last raw pointer position is kept for layout and sheet changes, never for drawing the tip. */
const pointer: { x: number; y: number; kind: PointerKind; seen: boolean } = {
  x: 0, y: 0, kind: 'mouse', seen: false,
};
let pointerInside = false;
let overTable = false;

const scene = (x: number, y: number): [number, number] => [(x - left) / scale, (y - top) / scale];

/** A finger hides what is under it, so on a touch screen the working end is a little above it. */
const above = (touch: boolean): number => (touch && tool.id !== 'towel' ? 62 : 0);

/** Raw pointer hit testing is for visibility only; the guide itself is drawn at `tip`. */
function syncHit(x: number, y: number, kind: PointerKind): void {
  const under = document.elementFromPoint(x, y);
  pointerInside = under !== null && (under === canvas || canvas.contains(under));
  overTable = under !== null && table.contains(under);
  hovering = kind === 'mouse' && pointerInside;
}

function syncPointer(e: PointerEvent): void {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.kind = e.pointerType === 'mouse' ? 'mouse' : e.pointerType === 'pen' ? 'pen' : 'touch';
  pointer.seen = true;
  syncHit(pointer.x, pointer.y, pointer.kind);
}

function syncRetainedPointer(): void {
  if (!pointer.seen) {
    pointerInside = false;
    overTable = false;
    hovering = false;
    return;
  }
  syncHit(pointer.x, pointer.y, pointer.kind);
}

function clearPointer(): void {
  pointer.seen = false;
  pointerInside = false;
  overTable = false;
  hovering = false;
}

function aim(): [number, number] {
  const [x, y] = scene(tip.x, tip.y);
  const dx = customer.skull.cx - x, dy = customer.skull.cy + 90 - y;
  const d = Math.hypot(dx, dy) || 1;
  return [dx / d, dy / d];
}

function holding(): Hold {
  const [x, y] = scene(tip.x, tip.y);
  return { x, y, dx: x - spent.x, dy: y - spent.y, aim: aim(), dye: rgbOf(dyeHex), curl };
}

function arm(): void {
  const speed = Math.hypot(tip.x - lastTip.x, tip.y - lastTip.y);
  lastTip.x = tip.x; lastTip.y = tip.y;
  still = speed < 2.2 ? still + 1 : 0;
  // The working end floats above a finger: over the table it may already be in the hair.
  const under = document.elementFromPoint(tip.x, tip.y + above(!!held?.touch));
  if (under && table.contains(under)) { still = 0; return; }
  if (still < 7 && (tool.id === 'scissors' || tool.id === 'clippers')) return;
  armed = true;
  [cutAt.x, cutAt.y] = scene(tip.x, tip.y);
  open = 1;
  showHand();
}

function take(e: PointerEvent, fromTable: boolean): void {
  if (held) return;
  syncPointer(e);
  unlockAudio();
  held = { id: e.pointerId, touch: e.pointerType !== 'mouse' };
  snapshot = hair.copyLook();
  changed = false;
  armed = !fromTable;
  still = 0;
  tip.x = lastTip.x = e.clientX;
  tip.y = lastTip.y = e.clientY - above(held.touch);
  [spent.x, spent.y] = scene(tip.x, tip.y);
  [cutAt.x, cutAt.y] = [spent.x, spent.y];
  if (armed && tool.id === 'scissors') snipAlong(spent.x, spent.y);
  app.classList.add('working');
  showHand();
  wake();
}

function move(e: PointerEvent): void {
  if (!held || e.pointerId !== held.id) return;
  const lift = above(held.touch);
  const path = e.getCoalescedEvents?.() ?? [];
  for (const p of path.length ? path : [e]) {
    const x = p.clientX, y = p.clientY - lift;
    const dx = x - tip.x, dy = y - tip.y;
    tip.x = x; tip.y = y;
    if (tool.id !== 'scissors') continue;
    lean(dx, dy);
    if (armed) snipAlong(...scene(x, y));
  }
  showHand();
}

/** Turn the blades the way they are going. */
function lean(dx: number, dy: number): void {
  const d = Math.hypot(dx, dy);
  if (d < 1.2) return;
  const want = clamp((Math.atan2(dx, -dy) * 180) / Math.PI, -112, 112);
  angle += (want - angle) * Math.min(0.5, d * 0.035);
}

function snipAlong(x: number, y: number): void {
  const cuts = hair.cut(cutAt.x, cutAt.y, x, y, HAIR_RADII.scissors);
  cutAt.x = x; cutAt.y = y;
  if (!cuts) return;
  changed = true;
  snipped++;
  open = snipped % 2 ? 0.12 : 0.85;
  sfx.snip();
  if (navigator.userActivation?.hasBeenActive ?? true) buzz(6);
  wake();
}

function clip(): void {
  const [x, y] = scene(tip.x, tip.y);
  sfx.buzz();
  const steps = clamp(Math.ceil(Math.hypot(x - spent.x, y - spent.y) / 24), 1, 8);
  for (let i = 1; i <= steps; i++) {
    if (hair.shave(spent.x + ((x - spent.x) * i) / steps, spent.y + ((y - spent.y) * i) / steps, HAIR_RADII.clippers)) changed = true;
  }
}

function release(e: PointerEvent): void {
  if (held && e.pointerId !== held.id) return;
  syncPointer(e);
  const active = !!held;
  if (active) held = null;
  if (e.type === 'pointercancel') clearPointer();
  if (!active) { showHand(); return; }
  open = 1;
  app.classList.remove('working');
  syncRetainedPointer();
  if (changed && snapshot) remember(snapshot);
  if (changed) {
    if (hint.classList.contains('show')) hideHint();
    if (tool.id === 'shower' && hair.share('foam') < 0.02 && hair.share('wet') > 0.5) celebrate();
    if (tool.id === 'dryer' && hair.share('wet') < 0.03 && wasWet) { wasWet = false; celebrate(); }
    if (hair.share('wet') > 0.3) wasWet = true;
  }
  snapshot = null;
  showHand();
  wake();
}
let wasWet = false;

function celebrate(): void {
  for (let i = 0; i < 9; i++) air.add(i % 3 ? SPARKLE : HEART, customer.skull.cx, customer.skull.cy, 430, 0, -1);
  sfx.style();
  wake();
}

/** A nominal local guide, not a map of the whole stroke or every affected strand. */
function showGuide(): void {
  const radius = guideRadius(tool.id);
  const on = radius !== null && guideVisible({
    included: radius !== null,
    sheetOpen: !sheet.hidden,
    overTable,
    pointerInside,
    held: !!held,
    mouse: pointer.kind === 'mouse',
  });
  guide.setAttribute('visibility', on ? 'visible' : 'hidden');
  if (radius === null || !on) return;
  const geometry = guideGeometry(radius, scale);
  for (const circle of [guideCream, guideLilac]) {
    circle.setAttribute('cx', String(tip.x));
    circle.setAttribute('cy', String(tip.y));
    circle.setAttribute('r', String(geometry.centreline));
  }
  guideCream.setAttribute('stroke-width', String(geometry.creamWidth));
  guideLilac.setAttribute('stroke-width', String(geometry.lilacWidth));
}

/** The picture of the tool in the hand. A mouse always sees it; a finger only while it works. */
function showHand(): void {
  // DOM changes can restore a mouse hover without another move event.
  if (!held && pointer.kind === 'mouse' && pointerInside) {
    tip.x = pointer.x;
    tip.y = pointer.y;
  }
  showGuide();
  const on = !!held || hovering;
  hand.hidden = !on;
  if (!on) return;
  const px = tool.size * scale;
  let turn = tool.lean, flip = 1;
  if (tool.id === 'scissors') turn = angle;
  if (tool.id === 'dryer') {
    // Painted blowing to the left: turn it over when the customer is on the right of it.
    const [ax, ay] = aim();
    flip = ax > 0 ? -1 : 1;
    turn = clamp((Math.asin(ay) * 180) / Math.PI, -60, 60) * -flip;
  } else if (tool.id !== 'scissors' && tip.x > left + (SCENE_W / 2) * scale) {
    // Hold it from the side the customer is not on.
    turn = -turn;
  }
  hand.style.setProperty('--px', `${px}px`);
  hand.style.transform = `translate(${tip.x}px, ${tip.y}px) rotate(${turn}deg) scaleX(${flip})`;
  hand.style.setProperty('--open', String(armed ? open : 0.1));
}

function fillHand(): void {
  const [fx, fy] = tool.tip;
  hand.style.setProperty('--fx', String(fx));
  hand.style.setProperty('--fy', String(fy));
  hand.className = `hand ${tool.id}`;
  hand.replaceChildren(...(tool.id === 'scissors' ? ['scissors-back', 'scissors-front'] : [tool.art])
    .map((name) => h('img', { src: art(name), alt: '', class: name, draggable: false })));
  if (tool.id === 'dye') hand.append(h('i', { class: 'load', style: `--dye:${dyeHex}` }));
  showHand();
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  take(e, false);
});
addEventListener('pointermove', (e) => {
  if (held && e.pointerId !== held.id) return;
  syncPointer(e);
  if (held) { move(e); return; }
  if (pointer.kind !== 'mouse') { showHand(); return; }
  if (hovering) {
    if (tool.id === 'scissors') lean(e.clientX - tip.x, e.clientY - tip.y);
    tip.x = e.clientX; tip.y = e.clientY;
  }
  showHand();
});
addEventListener('pointerup', release);
// A touch only counts as asking for sound once the finger lifts.
addEventListener('pointerup', unlockAudio);
addEventListener('pointercancel', release);
document.documentElement.addEventListener('pointerleave', () => {
  clearPointer();
  showHand();
});

// ---- picking things up

function choose(id: ToolId): void {
  tool = toolById(id);
  lastAt[tool.station] = id;
  angle = 0;
  open = 1;
  for (const el of table.querySelectorAll<HTMLElement>('[data-tool]')) {
    const on = el.dataset.tool === id;
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', String(on));
  }
  fillHand();
  fillStrip();
  say(tool.hint);
}

let hintTimer = 0;
function say(text: string): void {
  hint.textContent = text;
  hint.classList.add('show');
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(hideHint, 4200);
}
function hideHint(): void {
  clearTimeout(hintTimer);
  hint.classList.remove('show');
}

function fillTable(): void {
  const mine = TOOLS.filter((t) => t.station === station).map((t) => {
    const pics = t.id === 'scissors' ? ['scissors-back', 'scissors-front'] : [t.art];
    const el = h('button', { class: `tool ${t.id}`, 'data-tool': t.id, 'aria-pressed': 'false' },
      h('span', { class: 'lie' }, pics.map((p) => h('img', { src: art(p), alt: '', draggable: false }))),
      h('span', { class: 'name' }, t.name));
    // Press to pick it up; keep the finger down and it is already in your hand.
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      if (held) return;
      el.setPointerCapture(e.pointerId);
      closeSheet();
      if (tool.id !== t.id) { unlockAudio(); sfx.pick(); }
      choose(t.id);
      take(e, true);
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') choose(t.id); });
    return el;
  });
  if (station === 'chair') {
    mine.push(h('button', { class: 'tool looks', onclick: () => openStyles() },
      h('span', { class: 'lie' }, h('span', { class: 'cards' }, h('i'), h('i'), h('i'))),
      h('span', { class: 'name' }, 'Styles')));
  }
  table.replaceChildren(...mine);
}

/** The shelf over the table: dye bottles, or what the tongs are set to. */
function fillStrip(): void {
  strip.className = `strip ${tool.id}`;
  if (tool.id === 'dye') {
    const bottle = (name: string, hex: string, isMix = false): HTMLElement => h('button', {
      class: `bottle${dyeHex === hex ? ' on' : ''}${isMix ? ' mix' : ''}`,
      style: `--dye:${hex}`,
      'aria-label': isMix ? 'Mix your own colour' : name,
      onclick: () => {
        dyeHex = hex;
        sfx.pick();
        fillStrip();
        fillHand();
        if (isMix) openWheel();
      },
    }, h('i'));
    strip.replaceChildren(...DYES.map((d) => bottle(d.name, d.hex)), bottle('Mix', mix, true));
  } else if (tool.id === 'tongs') {
    const modes: [CurlMode, string, string][] = [
      ['curl', 'Curls', 'M8 3c8 3-6 5 2 8s-6 5 2 8M15 3c8 3-6 5 2 8s-6 5 2 8'],
      ['wave', 'Waves', 'M8 3c5 5-5 9 0 18M15 3c5 5-5 9 0 18'],
      ['straight', 'Straight', 'M8 3v18M12 3v18M16 3v18'],
    ];
    strip.replaceChildren(...modes.map(([id, name, path]) => h('button', {
      class: `mode${curl === id ? ' on' : ''}`,
      'aria-pressed': String(curl === id),
      onclick: () => { curl = id; sfx.pick(); fillStrip(); },
    }, icon(path), name)));
  } else strip.replaceChildren();
  syncRetainedPointer();
  showHand();
}

// ---- going about the salon

function goTo(next: Station): void {
  closeSheet();
  if (next !== station) {
    const order: Station[] = ['chair', 'wash', 'dry'];
    way = order.indexOf(next) > order.indexOf(station) ? 1 : -1;
    from = station;
    station = next;
    slide = reducedMotion() ? 1 : 0;
    if (slide) from = null;
    void need(room(next));
    unlockAudio();
    sfx.roll();
    // The chair rolls over there, and the hair follows a moment later.
    if (!reducedMotion()) for (let k = 0; k < hair.pos.length; k += 2) hair.pos[k] += way * 10 * Math.min(1, (k % 44) / 16);
    hair.moving = true;
    fillTable();
  }
  PLACES.forEach((place, i) => {
    places[i].classList.toggle('on', place.id === station);
    places[i].setAttribute('aria-pressed', String(place.id === station));
  });
  choose(lastAt[station]);
  wake();
}

function remember(look: Look): void {
  undone.push({ look, accessory, face: expression });
  if (undone.length > UNDO) undone.shift();
  undoButton.toggleAttribute('disabled', false);
  save();
}

function undo(): void {
  const was = undone.pop();
  if (!was) return;
  hair.setLook(was.look);
  hair.offcuts.clear();
  accessory = was.accessory;
  expression = was.face;
  trayAccessory.classList.toggle('on', accessory !== 'none');
  trayFace.classList.toggle('on', expression !== 'neutral');
  sfx.undo();
  undoButton.toggleAttribute('disabled', !undone.length);
  save();
  wake();
}

let saveTimer = 0;
function save(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 500);
}
function saveNow(): void {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  saveHair(customer, hair);
  saveAccessory(customer, accessory);
  saveFace(customer, expression);
  showFace();
}
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

// ---- cards and sheets

/** A painted portrait of someone with some hair, framed like the salon's style cards. */
function portrait(
  who: Customer, theirs: Hair, width: number,
  options: { accessory?: AccessoryId; face?: FaceId } = {},
): HTMLCanvasElement {
  const px = fitDpr(width, width * 1.18);
  const w = Math.round(width * px), hgt = Math.round(w * 1.18), s = w / 830;
  return gl!.portrait({
    hair: theirs, body: who.id, eyes: '',
    accessory: options.accessory ?? 'none', face: options.face ?? 'neutral',
    blink: 0, room: '', from: null, slide: 1, way: 1,
  }, w, hgt, s, (415 - 512) * s, -62 * s);
}

function showFace(): void {
  if (!gl?.has(customer.id)) return;
  faceName.textContent = customer.name;
  face.replaceChildren(portrait(customer, hair, 60, { accessory, face: expression }), faceName);
}

function openSheet(kind: string, title: string, ...inside: Node[]): void {
  sheet.className = `sheet ${kind}`;
  sheet.replaceChildren(
    h('div', { class: 'sheet-top' }, h('h2', {}, title), h('button', { class: 'round', 'aria-label': 'Close', onclick: closeSheet }, icon('M6 6l12 12M18 6 6 18'))),
    ...inside,
  );
  // A mouse wheel turns the cards over too.
  sheet.onwheel = (e) => sheet.querySelector('.cards-row')?.scrollBy({ left: e.deltaY || e.deltaX });
  sheet.hidden = false;
  app.classList.add('sheeted');
  syncRetainedPointer();
  showHand();
}
function closeSheet(): void {
  sheet.hidden = true;
  app.classList.remove('sheeted');
  syncRetainedPointer();
  showHand();
}

function openStyles(): void {
  if (!sheet.hidden && sheet.classList.contains('styles')) return closeSheet();
  unlockAudio();
  sfx.pick();
  const pics = STYLES.map(() => h('span', { class: 'pic' }));
  openSheet('styles', 'Hairstyle machine', h('div', { class: 'cards-row' }, STYLES.map((style, i) =>
    h('button', { class: 'card', onclick: () => applyStyle(style.id) }, pics[i], h('b', {}, style.name)))));
  // In the colours they have now, on their own head: what you see is what you will get. Combing a
  // whole head takes a moment, so the cards are there at once and fill in one a frame.
  const theirs = freshHair(customer);
  theirs.col.set(hair.col);
  const fill = (i: number): void => {
    if (i >= pics.length || !pics[i].isConnected || sheet.hidden) return;
    theirs.restyle(STYLES[i].id);
    theirs.settle();
    pics[i].replaceWith(portrait(customer, theirs, 124, { accessory, face: expression }));
    requestAnimationFrame(() => fill(i + 1));
  };
  requestAnimationFrame(() => fill(0));
}

function applyStyle(id: StyleId): void {
  const was = hair.copyLook();
  hair.restyle(id);
  remember(was);
  sfx.style();
  for (let i = 0; i < 14; i++) air.add(SPARKLE, customer.skull.cx, customer.skull.cy, 520);
  closeSheet();
  if (tool.id !== 'scissors') choose('scissors');
  say('All yours: snip away!');
  wake();
}

function openAccessories(): void {
  if (!sheet.hidden && sheet.classList.contains('accessories')) return closeSheet();
  unlockAudio();
  sfx.pick();
  void Promise.all(ACCESSORIES.map((item) => item.art ? need(item.art) : Promise.resolve())).then(() => {
    if (!sheet.hidden) return;
    openSheet('accessories', 'Accessories', h('div', { class: 'cards-row' }, ACCESSORIES.map((item) =>
      h('button', {
        class: `card${item.id === accessory ? ' on' : ''}`,
        onclick: () => setAccessory(item.id),
      }, portrait(customer, hair, 124, { accessory: item.id, face: expression }), h('b', {}, item.name)))));
  });
}

function setAccessory(id: AccessoryId): void {
  if (id === accessory) return closeSheet();
  remember(hair.copyLook());
  accessory = id;
  trayAccessory.classList.toggle('on', id !== 'none');
  sfx.pick();
  closeSheet();
  wake();
}

function openFaces(): void {
  if (!sheet.hidden && sheet.classList.contains('faces')) return closeSheet();
  unlockAudio();
  sfx.pick();
  const keys = FACES.filter((item) => item.id !== 'neutral').map((item) => expressionKey(customer.id, item.id));
  void Promise.all(keys.map(need)).then(() => {
    if (!sheet.hidden) return;
    openSheet('faces', 'Faces', h('div', { class: 'cards-row' }, FACES.map((item) =>
      h('button', {
        class: `card${item.id === expression ? ' on' : ''}`,
        onclick: () => setFace(item.id),
      }, portrait(customer, hair, 124, { accessory, face: item.id }), h('b', {}, item.name)))));
  });
}

function setFace(id: FaceId): void {
  if (id === expression) return closeSheet();
  remember(hair.copyLook());
  expression = id;
  trayFace.classList.toggle('on', id !== 'neutral');
  sfx.pick();
  closeSheet();
  wake();
}

function openCustomers(): void {
  if (!sheet.hidden && sheet.classList.contains('people')) return closeSheet();
  saveNow();
  unlockAudio();
  sfx.pick();
  void Promise.all(CUSTOMERS.map((c) => need(c.id))).then(() => {
    openSheet('people', 'Who is next?', h('div', { class: 'cards-row' }, CUSTOMERS.map((c) => h('button', {
      class: `card${c.id === customer.id ? ' on' : ''}`,
      onclick: () => seat(c),
    }, portrait(c, c.id === customer.id ? hair : loadHair(c), 150), h('b', {}, c.name)))));
  });
}

function seat(next: Customer): void {
  closeSheet();
  if (next.id === customer.id) return;
  saveNow();
  customer = next;
  saveCustomer(next);
  hair = loadHair(next);
  accessory = loadAccessory(next);
  expression = loadFace(next);
  trayAccessory.classList.toggle('on', accessory !== 'none');
  trayFace.classList.toggle('on', expression !== 'neutral');
  undone.length = 0;
  undoButton.toggleAttribute('disabled', true);
  wasWet = false;
  sfx.style();
  void need(`${next.id}-eyes`);
  if (expression !== 'neutral') void need(expressionKey(next.id, expression)).then(showFace);
  showFace();
  if (station === 'chair') choose('scissors');
  else goTo('chair');
  wake();
}

function openWheel(): void {
  const preview = h('span', { class: 'bottle mix on', style: `--dye:${mix}` }, h('i'));
  openSheet('mixer', 'Mix a colour', h('div', { class: 'mixing' }, preview, colourWheel(mix, (hex) => {
    mix = hex;
    dyeHex = hex;
    preview.style.setProperty('--dye', hex);
    saveMix(hex);
    fillStrip();
    fillHand();
  })), h('button', { class: 'done', onclick: () => { sfx.style(); closeSheet(); } }, 'Use this colour'));
}

function openMore(): void {
  if (!sheet.hidden && sheet.classList.contains('more')) return closeSheet();
  const sound = h('button', { class: 'row', onclick: () => {
    setMuted(!isMuted());
    unlockAudio();
    sound.textContent = isMuted() ? 'Turn sound on' : 'Turn sound off';
    sfx.pick();
  } }, isMuted() ? 'Turn sound on' : 'Turn sound off');
  let sure = false;
  const again = h('button', { class: 'row', onclick: () => {
    if (!sure) { sure = true; again.textContent = `Really? ${customer.name}'s hair goes back to the start`; return; }
    const was = hair.copyLook();
    hair.setLook(freshHair(customer).copyLook());
    remember(was);
    closeSheet();
    sfx.style();
    wake();
  } }, 'Start this customer again');
  const shelf = gameNightLink();
  openSheet('more', 'Hair Hut', h('button', { class: 'row', onclick: photo }, 'Take a photo'), sound, again, ...(shelf ? [shelf.el] : []));
}

/** The finished look, framed like the cards, as a picture to keep. */
function photo(): void {
  if (!gl) return;
  closeSheet();
  gl.draw({ ...shot(), blink: 0 }, air, scale * dpr, left * dpr, top * dpr);
  // Read back at once: the browser clears a WebGL canvas as soon as it has been shown.
  const wide = Math.min(canvas.width, 860 * scale * dpr), high = Math.min(canvas.height, 1080 * scale * dpr);
  const x = clamp((left + 512 * scale) * dpr - wide / 2, 0, canvas.width - wide);
  const y = clamp((top + 80 * scale) * dpr, 0, canvas.height - high);
  const w = 1000, tallness = Math.round((w * high) / wide), edge = 44, foot = 150;
  const out = h('canvas', { width: w + edge * 2, height: tallness + edge + foot });
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff6ec';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, x, y, wide, high, edge, edge, w, tallness);
  ctx.fillStyle = '#7a4a58';
  ctx.font = '700 58px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${customer.name} at Hair Hut`, out.width / 2, tallness + edge + 96);
  out.toBlob((blob) => { if (blob) downloadBlob(blob, `hair-hut-${customer.id}.png`); }, 'image/png');
  sfx.photo();
  app.classList.remove('flash');
  void app.offsetWidth;
  app.classList.add('flash');
}

// ---- keys, for a laptop

addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.key === 'Escape') closeSheet();
  if (e.ctrlKey || e.metaKey || e.altKey || held) return;
  const mine = TOOLS.filter((t) => t.station === station);
  const n = Number(e.key);
  if (n >= 1 && n <= mine.length) { sfx.pick(); choose(mine[n - 1].id); }
});

// ---- open the door

async function start(): Promise<void> {
  gl = SalonGl.create(canvas, wake);
  if (!gl) {
    app.replaceChildren(h('p', { class: 'no-gl' }, NO_GL));
    return;
  }
  blockTouchZoom();
  undoButton.toggleAttribute('disabled', true);
  fillTable();
  goTo('chair');
  layout();
  addEventListener('resize', layout);
  const initial = ['chair', customer.id, room('chair')];
  const worn = accessoryById(accessory).art;
  if (worn) initial.push(worn);
  if (expression !== 'neutral') initial.push(expressionKey(customer.id, expression));
  await Promise.all(initial.map(need));
  app.classList.add('ready');
  setTimeout(() => document.querySelector('.opening')?.remove(), 500);
  showFace();
  wake();
  setTimeout(blinkNow, 2500);
  // The rest while nobody is waiting for it.
  const rest = [
    `${customer.id}-eyes`, room('wash'), room('dry'), ...CUSTOMERS.map((c) => c.id),
    ...ACCESSORIES.map((item) => item.art).filter((artName): artName is string => !!artName),
    ...FACES.filter((item) => item.id !== 'neutral').map((item) => expressionKey(customer.id, item.id)),
  ];
  await Promise.allSettled(rest.map(need));
}

start().catch((e: unknown) => {
  console.error(e);
  app.append(h('p', { class: 'no-gl' }, 'The salon could not open. Reload the page to try again.'));
});
