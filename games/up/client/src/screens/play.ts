/**
 * The climb: one canvas, a few labels over it, one frame loop. The same screen for a cat and for a
 * TV that only watches.
 *
 * Our own cat is drawn where the predictor has it, a little ahead of the server; everybody else
 * between two snapshots, a little behind it. The tower is drawn at our own cat's tick, since it
 * stands on it and is hit by it; whoever else stands on something that moves is taken along to
 * where that is drawn.
 */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { frameGuard } from '@tggame/base/client/frame';
import { createFpsLine } from '@tggame/base/client/fps';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { isTouchDevice } from '@tggame/base/platformer/controls';
import { climb, newPlan } from '../../../shared/src/climb';
import { CATNIP, CLIMB, GLASS_IN, HEARTBEAT_MS, ITEM_NAMES, LOAF, OVER_MS, PHYS, TICK_MS, TOAST, TOWER_W, TUNA, metres } from '../../../shared/src/constants';
import { DID_AIR_JUMP, DID_BACK, DID_BISCUIT, DID_BOUNCE, DID_BOX, DID_CUCUMBER, DID_DROP, DID_DUCK, DID_JEAN, DID_JUMP, DID_LAND, DID_PAW, DID_PIGEON, DID_STOMP, DID_WATER, bitsOf, heightOf, middleOf, type Cat, type Cmd } from '../../../shared/src/sim';
import { ledgeH, ledgeX, thingH, thingX } from '../../../shared/src/tower';
import { C_AWAY, C_BOX, C_LEFT, C_LOAF, C_NAP, C_PAW, C_RUN, C_SOAKED, C_STUN, C_TOAST, C_TUNA, C_YARN, C_ZOOM, FX_BOOP, FX_GOT, FX_LOAF, FX_TOP, FX_USED, type Fx } from '../../../shared/src/types';
import { FRAMES, type Pose } from '../art/cats';
import { Pen, sticker } from '../art/pen';
import { THINGS, crumbColor } from '../art/things';
import { buzz, music, sfx } from '../audio';
import { createGlRenderer } from '../gl/renderer';
import { createInput } from '../input';
import { deckAt, edgeNow, live, pred, viewNow, type View } from '../live';
import type { Drawn } from '../predict';
import { ITEM_ART, type Bit, type Glass, type Say, type SceneCat } from '../scene';
import { isSeated, player, send, store } from '../store';
import { ITEM_HINT, ZONE_WORDS, sayOf, type Topic } from '../words';
import type { Screen } from './index';

/** The camera sees at least this much of the tower, across and up, and all of its width where a cat is still big enough then. */
const LEAST_W = 600;
const LEAST_H = 560;
const MOST_H = 760;
const SMALLEST = 0.68;
/** The end of a round, in seconds: the winner moves the glass, and again, and it goes; and here it lands. */
const NUDGES = [1.1, 1.6] as const;
const GOES = 1.75;
const LANDS = 4.3;
/** Somebody is at the top: a screen that follows them stays this long (ms) before it goes to look at whoever still climbs. */
const BASK = 3200;
const ORDINAL = ['th', 'st', 'nd', 'rd'];
const nth = (n: number): string => `${n}${ORDINAL[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
const minutes = (ms: number): string => `${Math.floor(Math.ceil(ms / 1000) / 60)}:${String(Math.ceil(ms / 1000) % 60).padStart(2, '0')}`;
const PASTEL = ['#ff5d73', '#ffd23f', '#3ddc97', '#4da3ff', '#b36bff'];

/** What the page remembers of a cat from frame to frame, to draw it by. */
type Body = { x: number; y: number; far: number; from: number; up: boolean; squash: number; dq: number; spin: number; talk: number };

export function playScreen(): Screen {
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;

  const clockEl = h('span');
  const heightEl = h('span');
  const placeEl = h('span', { class: 'place' });
  const ladder = h('div', { class: 'ladder' });
  const count = h('div', { class: 'count' });
  const zoneEl = h('div', { class: 'zone', hidden: true }, h('b'), h('span'));
  const hint = h('div', { class: 'hint' });
  const watching = h('div', { class: 'watching', hidden: true });
  const feed = h('ol', { class: 'feed' });
  const jumpBtn = h('div', { class: 'jump' }, 'JUMP');
  const itemPic = h('canvas', { width: 160, height: 160 }) as HTMLCanvasElement;
  const itemName = h('b');
  const pawBtn = h('div', { class: 'paw' }, itemPic, itemName, h('kbd', null, 'E'));
  const score = h('div', { class: 'score' }, placeEl, heightEl, clockEl);
  const hud = h('div', { class: 'hud' }, score, feed, ladder, count, zoneEl, hint, watching, pawBtn, jumpBtn);
  const el = h('section', { class: `screen play${isTouchDevice() ? ' touch' : ''}` }, renderer.canvas, hud);
  const draw = guardDrawing(renderer, el);

  let view: View | null = null;
  let own: Drawn | null = null;
  /** Our cat's middle and feet, as drawn. */
  const me = { x: 0, y: 0 };
  const cam = { x: TOWER_W / 2, y: 0, scale: 0, shake: 0 };
  let bits: Bit[] = [];
  /** Who or what is speaking: a bubble follows them. */
  const talk = new Map<string, Say & { at0: () => { x: number; y: number } | null }>();
  const bodies = new Map<string, Body>();
  const dots = new Map<string, HTMLElement>();
  const broken = new Set<number>();
  const sent = { b: 0, at: -1e9 };
  let raf = 0;
  let last = performance.now();
  let hudAt = 0;
  let shown = '';
  /** When the count was last above nought: `UP!` stays for a moment after. */
  let countedAt = -1e9;
  let zoneIn = -1;
  let zoneUntil = 0;
  let itemShown = -1;
  let feedAt = 0;
  /** When the round was decided, by our own clock; and how far its ending has got. */
  let overAt = 0;
  let nudged = 0;
  let landed = false;
  let victim = '';
  /** Who the camera is on when it is not on us, and until when it stays with somebody who has just got there. */
  let followed = '';
  let basking = { id: '', until: 0 };
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  const selfId = (): string => store.state?.selfId ?? '';
  const atTop = (id: string): boolean => !!store.state?.tops.includes(id);
  /** Is this screen about our own cat? Not for a TV, nor once we are at the top and look on. */
  const mineOn = (): boolean => !!own && !atTop(selfId());
  const nameOf = (id: string): string => (id === selfId() ? 'You' : (player(id)?.name ?? 'Somebody'));

  const fontsIn = (): void => {
    renderer.stale();
    itemShown = -1;
  };
  document.fonts?.addEventListener('loadingdone', fontsIn);

  // ---- commands: each stamped for the tick our cat does it on, and sent from the handler

  function act(cmd: Cmd): void {
    const edge = edgeNow(performance.now());
    if (edge === null || !live.snap?.me || store.status !== 'connected') return;
    const stamp = pred.press(cmd, edge);
    if (cmd.k === 'in') send({ type: 'in', b: cmd.b, ...stamp });
    else if (cmd.k === 'drop') send({ type: 'drop', ...stamp });
    else send({ type: 'paw', ...(cmd.seen === undefined ? {} : { seen: cmd.seen }), ...stamp });
  }
  function push(now: number): void {
    if (!live.snap?.me || store.status !== 'connected') return;
    const b = input.bits();
    if (live.resend) sent.at = -1e9;
    if (b === sent.b && now - sent.at < HEARTBEAT_MS) return;
    live.resend = false;
    Object.assign(sent, { b, at: now });
    act({ k: 'in', b });
  }
  const input = createInput(el, jumpBtn, pawBtn, {
    changed: () => push(performance.now()),
    drop: () => act({ k: 'drop' }),
    // a boop is meant for whoever is there on this screen, which is a little while ago
    paw: () => act({ k: 'paw', ...(view ? { seen: Math.max(0, Math.round(view.tick)) } : {}) }),
  });

  // ---- mess and noise

  const any = (from: number, to: number): number => from + Math.random() * (to - from);
  function burst(n: number, x: number, y: number, o: { kind?: Bit['kind']; colors: readonly string[]; speed?: number; up?: number; size?: number; life?: number; g?: number }): void {
    const at = performance.now();
    if (bits.length > 260) return;
    for (let i = 0; i < n; i++) {
      const a = any(0, Math.PI * 2);
      const v = any(0.3, 1) * (o.speed ?? 220);
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up ?? 0), g: o.g ?? 900, at, life: any(0.6, 1) * (o.life ?? 700), size: any(0.6, 1.2) * (o.size ?? 5), color: o.colors[i % o.colors.length], kind: o.kind ?? 'dot', spin: any(-9, 9) });
    }
  }
  function puff(x: number, y: number, wide: boolean): void {
    const at = performance.now();
    for (const s of wide ? [-1, -0.6, -0.25, 0.25, 0.6, 1] : [-0.7, 0, 0.7]) bits.push({ x: x + s * 8, y: y - 4, vx: s * (wide ? 110 : 55), vy: -any(8, 40), g: 0, at, life: 340, size: wide ? 8 : 6, color: '#fff6e8', kind: 'puff', spin: 0 });
  }
  const where = (id: string): { x: number; y: number } | null => {
    if (id === selfId() && own) return { x: me.x, y: me.y };
    const b = bodies.get(id);
    return b ? { x: b.x, y: b.y } : null;
  };
  const near = (p: { y: number } | null): boolean => !!p && Math.abs(p.y - cam.y) < el.clientHeight / 2 / cam.scale + 60;
  /** `id` says something, over its head. One thing at a time, and not too often. */
  function say(id: string, topic: Topic, ms = 1500, at0?: () => { x: number; y: number } | null): void {
    const now = performance.now();
    if (now < (talk.get(id)?.until ?? 0) - 300) return;
    const where0 = at0 ?? ((): { x: number; y: number } | null => {
      const p = where(id);
      return p && { x: p.x, y: p.y - (id === selfId() && own ? 118 : 106) };
    });
    talk.set(id, { text: sayOf(topic, Math.random() * 97), x: 0, y: 0, at: now, until: now + ms, at0: where0 });
  }
  /** The nearest duck, pigeon or Jean to a cat has its say as well. */
  function answer(kind: 'duck' | 'pigeon' | 'jean', id: string, topic: Topic): void {
    const p = where(id);
    if (!p) return;
    const { tower } = live.deck;
    const tick = own?.tick ?? view?.tick ?? 0;
    if (kind === 'jean') {
      const i = tower.ledges.findIndex((l) => l.kind === 'jean' && Math.abs(-l.h - p.y) < 160);
      if (i >= 0) say(`l${i}`, topic, 1400, () => ({ x: tower.ledges[i].x + tower.ledges[i].w - 40, y: -tower.ledges[i].h - 14 }));
      return;
    }
    let best = -1;
    let d = 260;
    tower.things.forEach((t, i) => {
      const far = Math.hypot(thingX(t, tick) - p.x, -thingH(t, tick) - p.y);
      if (t.kind === kind && far < d) [best, d] = [i, far];
    });
    const t = tower.things[best];
    if (t) say(`t${best}`, topic, 1500, () => ({ x: thingX(t, own?.tick ?? view?.tick ?? tick), y: -thingH(t, own?.tick ?? view?.tick ?? tick) - 62 }));
  }
  const kick = (id: string, dq: number): void => {
    const b = bodies.get(id);
    if (b) b.dq += dq;
  };

  /** Something the tower did to a cat: ours as it is predicted, or somebody else's as we hear of it. */
  function happened(id: string, did: number): void {
    const p = where(id);
    if (!p || !near(p)) return;
    const mine = id === selfId();
    const loud = mine || !mineOn();
    const hurt = (n: number): void => {
      if (!mine) return;
      cam.shake = n;
      buzz(30);
    };
    if (did & DID_BOUNCE) {
      if (loud) sfx.boing();
      kick(id, -9);
      puff(p.x, p.y, true);
    }
    if (did & DID_JEAN) {
      if (loud) sfx.mrrp();
      kick(id, -9);
      answer('jean', id, 'jean');
      burst(3, p.x, p.y, { kind: 'heart', colors: ['#ff6b9d'], speed: 70, up: 90, g: -40, size: 6, life: 900 });
    }
    if (did & DID_STOMP) {
      const duck = live.deck.tower.things.some((t, i) => t.kind === 'duck' && i >= 0 && Math.hypot(thingX(t, own?.tick ?? view!.tick) - p.x, -t.h - p.y) < 130);
      if (loud) (duck ? sfx.quack : sfx.coo)();
      answer(duck ? 'duck' : 'pigeon', id, duck ? 'quack' : 'coo');
      kick(id, -8);
      burst(6, p.x, p.y, { kind: 'chip', colors: duck ? ['#ffd23f'] : ['#99a3bb', '#ffffff'], speed: 170, up: 60, g: 300, life: 900 });
    }
    if (did & DID_DUCK) {
      if (loud) sfx.quack();
      hurt(9);
      answer('duck', id, 'quack');
      say(id, 'duck');
      burst(8, p.x, p.y - 20, { kind: 'star', colors: ['#ffd23f', '#ffffff'], speed: 260, size: 9, g: 200 });
    }
    if (did & DID_PIGEON) {
      if (loud) sfx.coo();
      hurt(8);
      answer('pigeon', id, 'coo');
      burst(9, p.x, p.y - 20, { kind: 'chip', colors: ['#ffffff', '#f0ead8'], speed: 230, up: 120, g: 260, size: 9, life: 1500 }); // (there go his papers)
    }
    if (did & DID_CUCUMBER) {
      if (loud) sfx.yowl();
      hurt(12);
      say(id, 'cucumber', 1300);
      kick(id, -12);
      burst(10, p.x, p.y, { kind: 'star', colors: ['#a8e06b', '#ffffff', '#3fa34d'], speed: 320, size: 9, g: 300 });
    }
    if (did & DID_WATER) {
      if (loud) sfx.splash();
      hurt(8);
      say(id, 'water');
      burst(16, p.x, p.y - 20, { colors: ['#4db4ff', '#bfe9ff'], speed: 320, up: 120, size: 5 });
    }
    if (did & DID_BACK) {
      if (loud) sfx.back();
      say(id, 'back', 1700);
      puff(p.x, p.y, true);
    }
  }

  live.onDid = (did) => {
    const c = pred.now.cat;
    if (!c) return;
    const x = middleOf(c);
    const y = c.y + PHYS.playerH;
    const id = selfId();
    if (did & DID_JUMP) {
      sfx.jump();
      kick(id, -4.5);
    }
    if (did & DID_AIR_JUMP) {
      sfx.airJump();
      kick(id, -4.5);
      puff(x, y, false);
    }
    if (did & DID_LAND) {
      sfx.land();
      buzz(8);
      kick(id, 7);
      puff(x, y, true);
    }
    if (did & DID_DROP) sfx.drop();
    if (did & DID_PAW) sfx.swipe();
    if (did & DID_BISCUIT) {
      sfx.crunch();
      burst(5, x, y, { kind: 'chip', colors: [crumbColor, '#5c3423'], speed: 120, up: 40, size: 4 });
    }
    if (did & DID_BOX && live.deck.boxes) {
      sfx.box();
      burst(7, x, y - 20, { kind: 'star', colors: ['#3ddc97', '#ffd23f'], speed: 180, up: 80, size: 7 });
    }
    happened(id, did);
  };

  /** A line in the news. What bots do to each other is only told when there is nothing better. */
  function tell(text: string, matters: boolean): void {
    const now = performance.now();
    if (!matters && now - feedAt < 1600) return;
    feedAt = now;
    const li = h('li', { class: matters ? 'me' : '' }, text);
    feed.append(li);
    while (feed.children.length > 4) feed.firstElementChild!.remove();
    window.setTimeout(() => li.remove(), 4200);
  }

  /** Somebody is at the top. The first of them is worth stopping for, and so are we. */
  function arrived(id: string, place: number): void {
    const mine = id === selfId();
    const now = performance.now();
    tell(`${nameOf(id)} made it to the top!`, true);
    const p = where(id);
    if (p && near(p)) burst(26, p.x, p.y - 40, { kind: 'chip', colors: PASTEL, speed: 380, up: 220, size: 7, life: 1500 });
    if (store.state?.phase !== 'play') return; // (nobody left to climb: the glass goes at once)
    if (mine) sfx.tada();
    else sfx.zone();
    if (!mine && place > 1) return;
    zoneEl.children[0].textContent = `${nameOf(id)} made it!`;
    zoneEl.children[1].textContent = mine ? (place === 1 ? 'first! now watch the others suffer' : `${nth(place)}, and very dignified about it`) : `${minutes(live.snap?.left ?? 0)} left: you can still make it`;
    zoneUntil = now + 2600;
  }

  function news(fx: Fx): void {
    const [what, id, more] = fx;
    const mine = id === selfId();
    const p = where(id);
    const name = nameOf(id);
    if (what === FX_BOOP) {
      const whom = String(more);
      const hit = where(whom);
      const us = mine || whom === selfId();
      if (hit && near(hit)) {
        if (us || !mineOn()) (whom === selfId() ? sfx.booped : sfx.boop)();
        burst(8, hit.x, hit.y - 24, { kind: 'star', colors: ['#ffffff', '#ffd23f', '#ff6b9d'], speed: 260, size: 9, g: 100, life: 500 });
        say(whom, 'booped', 1300);
        say(id, 'boop', 1000);
      }
      if (whom === selfId()) {
        cam.shake = 11;
        buzz(50);
      }
      return tell(`${name} booped ${whom === selfId() ? 'you' : nameOf(whom)}`, us);
    }
    if (what === FX_LOAF) {
      if (near(p)) {
        sfx.boing();
        say(String(more), 'loaf', 1500);
      }
      return tell(`${name} tried to boop a loaf`, mine || more === selfId());
    }
    if (what === FX_GOT) {
      if (mine) {
        sfx.got();
        if (p) burst(10, p.x, p.y - 30, { kind: 'chip', colors: PASTEL, speed: 230, up: 90, size: 5 });
      }
      return;
    }
    if (what === FX_USED) {
      if (near(p) && (mine || !mineOn())) [null, sfx.zoom, sfx.tuna, sfx.toast, sfx.loaf, sfx.yarn][Number(more)]?.();
      return tell(more === TUNA ? `${name} left by tuna` : more === CATNIP ? `${name} ${mine ? 'have' : 'has'} the zoomies` : more === TOAST ? `${name} buttered the wrong side` : more === LOAF ? `${name} ${mine ? 'are' : 'is'} bread now` : `${name} let down some yarn`, mine);
    }
    if (what === FX_TOP) return arrived(id, Number(more));
    if (what & DID_CUCUMBER) tell(`${name} met a cucumber`, mine);
    else if (what & DID_DUCK) tell(`${name} ${mine ? 'were' : 'was'} run over by a duck`, mine);
    else if (what & DID_WATER) tell(`${name} ${mine ? 'are' : 'is'} wet and furious`, mine);
    else if (what & DID_PIGEON) tell(`${name} interrupted a pigeon`, mine);
    else if (what & DID_BACK) tell(`${name} ${mine ? 'are' : 'is'} back in the box`, mine);
    if (!mine) happened(id, what);
  }

  // ---- one frame

  const flagsOf = (c: Readonly<Cat>, k: number): number =>
    (c.face < 0 ? C_LEFT : 0) | (Math.abs(c.vx) > 30 ? C_RUN : 0) | (k < c.stun && c.stun < k + 1000 ? C_STUN : 0) | (k < c.soaked ? C_SOAKED : 0) | (k < c.zoom ? C_ZOOM : 0) | (k < c.tuna ? C_TUNA : 0) | (k < c.toast ? C_TOAST : 0) | (k < c.loaf ? C_LOAF : 0) | (k < c.pull ? C_YARN : 0) | (k < c.paw ? C_PAW : 0) | (k < c.inBox ? C_BOX : 0);

  function catAt(id: string, x: number, feet: number, vy: number, flags: number, grounded: boolean, item: number, now: number, dt: number): SceneCat {
    let b = bodies.get(id);
    if (!b) bodies.set(id, (b = { x, y: feet, far: 0, from: feet, up: false, squash: 0, dq: 0, spin: 0, talk: 0 }));
    const moved = Math.abs(x - b.x);
    b.far += Math.min(40, moved);
    // down with a bump
    if (grounded && b.up) {
      if (id !== selfId()) b.dq += 5;
      if (feet - b.from > CLIMB.fallH && !(flags & C_BOX) && near({ y: feet })) say(id, 'fell', 1900);
    } else if (!grounded && !b.up && id !== selfId()) b.dq -= 4;
    if (grounded || feet < b.from || flags & (C_STUN | C_TUNA | C_TOAST | C_YARN)) b.from = feet;
    b.up = !grounded;
    b.x = x;
    b.y = feet;
    const s = Math.min(0.033, dt / 1000);
    b.dq += (-b.squash * 420 - b.dq * 15) * s;
    b.squash = Math.max(-0.3, Math.min(0.34, b.squash + b.dq * s));
    b.spin = flags & C_STUN ? b.spin + (flags & C_LEFT ? 11 : -11) * s : flags & C_TOAST ? b.spin + 7 * s : 0;
    if (flags & C_ZOOM && Math.random() < dt / 90) burst(1, x, feet - 20, { kind: 'heart', colors: ['#66c95b'], speed: 30, up: 40, g: -30, size: 4 });
    if (flags & C_TUNA) burst(1, x + any(-8, 8), feet + 12, { kind: 'puff', colors: ['#ffe04d', '#ff9f43', '#ffffff'], speed: 40, g: 200, size: 11, life: 480 });

    const run = !!(flags & C_RUN);
    const pose: Pose =
      flags & C_BOX ? 'idle'
      : flags & (C_LOAF | C_NAP) ? 'loaf'
      : flags & C_STUN ? 'fly'
      : flags & C_PAW ? 'paw'
      : flags & (C_TUNA | C_TOAST | C_YARN) ? 'jump'
      : !grounded ? (vy > 0 && feet - b.from > 190 ? 'fall' : 'jump')
      : run ? 'run' : 'idle';
    const p = player(id);
    return {
      id, x, y: feet, left: !!(flags & C_LEFT), pose, frame: pose === 'run' ? Math.floor(b.far / 21) % FRAMES.run : pose === 'idle' ? Math.floor(now / 620 + id.charCodeAt(id.length - 1) / 3) % FRAMES.idle : 0,
      look: p?.look ?? 0, color: p?.color ?? '#cccccc', name: p?.name ?? '', self: id === selfId() && !!own, away: !!(flags & C_AWAY), flags, item, rot: b.spin, squash: b.squash,
    };
  }

  /** Where the camera looks: at us, or whoever is highest. */
  function look(cw: number, ch: number, dt: number, at: { x: number; y: number } | null, quick: boolean): void {
    const full = Math.min(cw / (TOWER_W + 70), ch / MOST_H);
    const want = Math.max(full, Math.min(SMALLEST, cw / LEAST_W, ch / LEAST_H));
    const first = cam.scale === 0;
    cam.scale = want;
    const touch = el.classList.contains('touch');
    const x = at?.x ?? TOWER_W / 2;
    const feet = at?.y ?? 0;
    const hw = cw / 2 / want;
    const hh = ch / 2 / want;
    const toX = hw >= TOWER_W / 2 + 34 ? TOWER_W / 2 : Math.max(hw - 34, Math.min(TOWER_W + 34 - hw, x));
    // more of what is above than of what is below, but the ground never higher than it need be (thumbs go under it)
    const toY = Math.min(feet - hh * 0.24, (touch ? 150 / want : 70) - hh);
    cam.x += (toX - cam.x) * (first ? 1 : 1 - Math.exp(-dt / 170));
    const far = Math.abs(toY - cam.y);
    // (falling fast, it keeps up)
    cam.y += (toY - cam.y) * (first || (far > hh * 5 && !quick) ? 1 : 1 - Math.exp(-dt / (quick ? 150 : far > hh * 0.5 ? 70 : 150)));
    cam.shake *= Math.exp(-dt / 110);
  }

  /** The end: up to the top, where somebody is looking at a glass of water, and then down with it. */
  function ending(now: number, cats: SceneCat[], cw: number, ch: number, dt: number): Glass | null {
    const t = (now - overAt) / 1000;
    const { tower } = live.deck;
    const top = tower.ledges[tower.goal];
    const winner = store.state?.tops[0] ?? '';
    const from = { x: top.x + top.w - GLASS_IN, y: -top.h };
    const cat = cats.find((c) => c.id === winner);
    if (cat) {
      cat.pose = NUDGES.some((n) => t > n - 0.12 && t < n + 0.14) ? 'paw' : 'idle';
      cat.frame = 0;
    }
    if (!victim) {
      // it lands on us; or if we are up there (or only watch), on whoever was next; or if everybody is, on the ground
      const next = cats.filter((c) => !atTop(c.id)).sort((a, b) => a.y - b.y)[0];
      victim = mineOn() ? selfId() : (next?.id ?? '-');
    }
    if (nudged < NUDGES.length && t > NUDGES[nudged]) {
      nudged++;
      sfx.nudge();
      if (nudged === 1) say(winner, 'top', 1300);
      if (nudged === NUDGES.length) window.setTimeout(sfx.whistle, 120);
    }
    if (t < GOES) {
      look(cw, ch, dt, { x: from.x - 60, y: from.y + 60 }, true);
      const slid = Math.min(1, Math.max(0, (t - NUDGES[0]) * 9)) * 13 + Math.min(1, Math.max(0, (t - NUDGES[1]) * 9)) * 26;
      return { x: from.x + slid, y: from.y, turn: t > NUDGES[1] ? Math.min(0.6, (t - NUDGES[1]) * 4) : 0 };
    }
    const hit = cats.find((c) => c.id === victim);
    const to = hit ? { x: hit.x, y: hit.y - 44 } : { x: from.x + 60, y: 0 };
    const u = Math.min(1, (t - GOES) / (LANDS - GOES));
    const e = u < 1 ? u * u * (1.5 - 0.5 * u) : 1;
    const glass = { x: from.x + 39 + (to.x - from.x - 39) * Math.min(1, u * 1.6 - 0.6 > 0 ? u * 1.6 - 0.6 : 0), y: from.y + (to.y - from.y) * e, turn: t * 7 };
    if (u < 1) {
      look(cw, ch, dt, { x: glass.x, y: glass.y }, false);
      cam.y = glass.y - 40;
      if (Math.random() < dt / 40) burst(1, glass.x, glass.y, { colors: ['#4db4ff'], speed: 60, size: 4, g: 300 });
      return glass;
    }
    if (!landed) {
      landed = true;
      sfx.smash();
      sfx.splash();
      cam.shake = 14;
      burst(34, to.x, to.y, { colors: ['#4db4ff', '#bfe9ff', '#ffffff'], speed: 460, up: 200, size: 7, life: 1100 });
      burst(12, to.x, to.y, { kind: 'chip', colors: ['#e2f5ff'], speed: 380, up: 160, size: 6, life: 1000 });
      if (hit) say(victim, 'splash', 2200);
      if (victim === selfId()) buzz(80);
    }
    if (hit) {
      hit.flags |= C_SOAKED;
      hit.pose = 'idle';
    }
    look(cw, ch, dt, hit ? { x: hit.x, y: hit.y } : { x: to.x, y: 0 }, false);
    return { x: -1e6, y: 0, turn: 0 };
  }

  /** Who a screen that is not about its own cat looks at: whoever is highest of those still climbing, and people rather than bots once there is somebody at the top. */
  function toFollow(cats: SceneCat[], now: number): SceneCat | null {
    if (followed && atTop(followed) && basking.id !== followed) basking = { id: followed, until: now + BASK };
    const stay = now < basking.until && cats.find((c) => c.id === basking.id);
    if (stay) return stay;
    const still = cats.filter((c) => !atTop(c.id));
    const people = store.state?.tops.length ? still.filter((c) => !c.away && !player(c.id)?.bot) : [];
    const of = people.length ? people : still.length ? still : cats;
    return of.length ? of.reduce((a, b) => (b.y < a.y ? b : a)) : null;
  }

  function hintFor(k: number): string {
    if (!own || own.count > 0 || store.state?.phase !== 'play' || atTop(selfId())) return '';
    const { cat } = own;
    const touch = el.classList.contains('touch');
    if (cat.item) return touch ? '' : `E: ${ITEM_NAMES[cat.item]}`;
    if (heightOf(cat) < 60 && k > 0) return touch ? 'Slide a thumb anywhere to run. JUMP, and JUMP again in the air' : 'Arrows to run, Space to jump (twice!), E to boop';
    return '';
  }

  function showItem(item: number): void {
    if (item === itemShown) return;
    itemShown = item;
    const g = itemPic.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 160, 160);
    const art = ITEM_ART[item];
    if (art) {
      const T = THINGS[art];
      const s = 1.75;
      g.setTransform(s, 0, 0, s, 80 - ((T.b.x0 + T.b.x1) / 2) * s, 80 - ((T.b.y0 + T.b.y1) / 2) * s);
      sticker(g, (p) => T.d(p, 0));
    } else {
      // a paw
      g.setTransform(1.7, 0, 0, 1.7, 80, 88);
      sticker(g, (p: Pen) => {
        p.shape([[-20, 14], [-14, -2], [0, -9], [14, -2], [20, 14], [10, 22], [0, 18], [-10, 22]], '#ffb3b5');
        for (const [x, y] of [[-23, -8], [-9, -21], [9, -21], [23, -8]]) p.shape(Array.from({ length: 14 }, (_, i) => [x + Math.cos((i / 14) * 6.283) * 7, y + Math.sin((i / 14) * 6.283) * 8.5] as [number, number]), '#ffb3b5');
      });
    }
    itemName.textContent = ITEM_HINT[item];
    pawBtn.classList.toggle('full', item > 0);
  }

  function labels(now: number, tick: number): void {
    const { snap } = live;
    if (!snap || !view) return;
    const s = store.state!;
    // (whoever only watches sees a moment ago: the count was that much higher then, if there was one)
    const left = own ? own.count : snap.cd > 0 ? snap.cd + snap.k - view.tick : 0;
    if (left > 0) countedAt = now;
    const secs = Math.ceil((left * TICK_MS) / 1000);
    const t = overAt ? (now - overAt) / 1000 : 0;
    const text =
      s.phase === 'over' ? (s.tops.length ? (t < GOES + 0.2 ? (s.tops[0] === selfId() ? 'You win!' : `${player(s.tops[0])?.name ?? 'Somebody'} wins!`) : '') : 'Time!')
      : secs > 0 && secs <= 3 ? String(secs) : secs > 3 ? 'Ready…' : now - countedAt < 800 ? 'UP!' : '';
    if (text !== shown) {
      if (/^\d$/.test(text)) sfx.count();
      else if (/^\d$/.test(shown)) {
        sfx.go();
        sfx.meow(1.1);
      }
      if (s.phase === 'over' && text) (atTop(selfId()) ? sfx.tada : sfx.lose)();
      shown = count.textContent = text;
      count.classList.toggle('word', text.length > 3);
    }
    // a new zone, the first time we are in it
    const { floors } = live.deck.tower;
    const high = mineOn() ? -me.y : -(cam.y + 60);
    const z = high >= floors[2] - 30 ? 2 : high >= floors[1] - 30 ? 1 : 0;
    if (left <= 0 && s.phase === 'play' && z !== zoneIn) {
      music.zone(z);
      if (z > zoneIn && now - countedAt > 900) {
        zoneEl.children[0].textContent = ZONE_WORDS[z][0];
        zoneEl.children[1].textContent = ZONE_WORDS[z][1];
        zoneUntil = now + 2600;
        if (z) sfx.zone();
      }
      if (z > zoneIn && now - countedAt > 900) zoneIn = z;
    }
    zoneEl.hidden = now > zoneUntil || s.phase === 'over';
    if (own) showItem(own.cat.item);

    if (now - hudAt < 100) return;
    hudAt = now;
    clockEl.textContent = minutes(snap.left);
    clockEl.classList.toggle('late', snap.left <= 30_000);
    const up0 = !!own && atTop(selfId());
    el.classList.toggle('attop', up0);
    watching.hidden = s.phase === 'over' || (isSeated() && !up0);
    watching.textContent = up0 ? (followed && followed !== selfId() ? `Watching ${nameOf(followed)}` : 'You are at the top') : player(selfId())?.watcher ? (followed && s.tops.length ? `Watching ${nameOf(followed)}` : 'Watching the leader') : 'The tower is full: you are next in.';
    heightEl.textContent = own ? `${metres(-me.y)} m` : '';
    const up = (id: string, y: number): number => (id === selfId() && own ? -me.y : -(y + PHYS.playerH));
    const place = up0 ? 1 + s.tops.indexOf(selfId()) : 1 + view.cats.filter((c) => c.id !== selfId() && up(c.id, c.y) > -me.y + 10).length;
    placeEl.textContent = own && view.cats.length > 1 ? nth(place) : '';
    const say0 = hintFor(tick);
    if (hint.textContent !== say0) hint.textContent = say0;
    const here = new Set<string>();
    for (const c of view.cats) {
      here.add(c.id);
      let dot = dots.get(c.id);
      if (!dot) {
        dot = h('i', { class: c.id === selfId() ? 'me' : '', style: `--c:${player(c.id)?.color ?? '#ccc'}` });
        dots.set(c.id, dot);
        ladder.append(dot);
      }
      dot.style.bottom = `${Math.max(0, Math.min(100, (up(c.id, c.y) / live.deck.tower.height) * 100)).toFixed(1)}%`;
    }
    for (const [id, dot] of dots) {
      if (here.has(id)) continue;
      dot.remove();
      dots.delete(id);
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(guarded);
    const rawMs = now - last;
    last = now;
    const dt = Math.min(100, Math.max(0, rawMs));
    dynRes.sample(rawMs);
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) return;
    const dpr = dynRes.dpr(cw, ch);
    const { canvas } = renderer;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    view = viewNow(now);
    if (!view || !store.state || !live.snap) return;
    push(now);
    const edge = edgeNow(now);
    own = edge !== null ? pred.advance(edge, now) : null;
    if (own) {
      me.x = own.x + own.errX + PHYS.playerW / 2;
      me.y = own.y + own.errY + PHYS.playerH;
    }

    // (looking on, we see everything as it was for those we look at)
    const climbs = own && mineOn() ? own : null;
    const tick = climbs ? climbs.tick : view.tick;
    const deck = climbs ? pred.now.deck : deckAt(tick);
    const { ledges } = deck.tower;
    const cats: SceneCat[] = [];
    for (const c of view.cats) {
      if (own && c.id === selfId()) continue;
      const on = ledges[c.on];
      const dx = on?.moves ? ledgeX(on, tick) - ledgeX(on, view.tick) : 0;
      const dy = on?.moves ? ledgeH(on, view.tick) - ledgeH(on, tick) : 0;
      cats.push(catAt(c.id, c.x + PHYS.playerW / 2 + dx, c.y + PHYS.playerH + dy, c.vy, c.flags, c.on >= 0, c.item, now, dt));
    }
    if (own) cats.push(catAt(selfId(), me.x, me.y, own.cat.vy, flagsOf(own.cat, tick), own.cat.grounded, own.cat.item, now, dt));
    while (live.news.length && (live.news[0].k <= view.tick || live.news[0].fx[1] === selfId() || live.news[0].fx[2] === selfId())) news(live.news.shift()!.fx);

    // biscuits that have just gone
    for (const [i, at] of deck.crumbs) {
      if (tick < at) broken.delete(i);
      else if (!broken.has(i)) {
        broken.add(i);
        const l = ledges[i];
        if (tick - at < 20 && near({ y: -l.h })) {
          sfx.crumble();
          for (let n = 0; n < 4; n++) burst(4, l.x + ((n + 0.5) * l.w) / 4, -l.h + 10, { kind: 'chip', colors: ['#dd9e52', '#c98a42', '#5c3423'], speed: 90, size: 8, life: 900 });
        }
      }
    }

    let glass: Glass | null = null;
    if (live.snap.out >= 0 && !overAt) {
      overAt = now - live.snap.out * TICK_MS;
      music.stop();
    }
    if (overAt && store.state.tops.length && now - overAt < OVER_MS + 3000) glass = ending(now, cats, cw, ch, dt);
    else {
      const other = mineOn() ? null : toFollow(cats, now);
      followed = other?.id ?? (own ? selfId() : '');
      look(cw, ch, dt, other ?? (own ? me : null), false);
    }

    bits = bits.filter((b) => now - b.at < b.life);
    const says: Say[] = [];
    for (const [id, t] of talk) {
      const p = t.at0();
      if (now > t.until || !p) talk.delete(id);
      else if (near(p)) says.push({ ...t, ...p });
    }
    const shake = cam.shake > 0.4 ? cam.shake : 0;
    draw({ now, view: { cw, ch, scale: cam.scale, x: cam.x + Math.sin(now * 0.09) * shake, y: cam.y + Math.cos(now * 0.11) * shake }, dpr, deck, tick, cats, gone: new Set(live.snap.gone), box: own?.cat.box ?? -1, bits, says, glass });
    labels(now, tick);
    if (netMeterShown()) {
      const n = pred.net;
      setNetExtra('fps', fpsLine(rawMs));
      setNetExtra('cat', `lead ${pred.leadMs.toFixed(0)} ms · late ${pred.late}× · put right ${n.corrections}× (last ${n.last.toFixed(1)}, worst ${n.worst.toFixed(1)}, big ${n.big}×) · booped ${n.hits}×`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
      setNetExtra('draw', `${renderer.info()} · ${canvas.width}×${canvas.height}`);
    }
  }
  const guarded = frameGuard(frame);
  raf = requestAnimationFrame(guarded);
  pred.reset();
  pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
  showItem(0);

  // what the lag run reads (see scripts/lagcheck.mjs), when the page was asked for it
  if (new URLSearchParams(location.search).has('debug')) {
    const plan = newPlan();
    (window as unknown as Record<string, unknown>).up = {
      get look() {
        const { deck, cat } = pred.now;
        const on = !!own && own.count <= 0;
        const phase = store.state?.phase ?? '';
        return { phase, riding: on && !atTop(selfId()) && (phase === 'play' || phase === 'countdown'), round: store.state?.game ?? 0, height: cat ? Math.round(heightOf(cat)) : 0, item: cat?.item ?? 0, b: on && cat ? bitsOf(climb(deck, cat, plan)) : 0, net: { ...pred.net, late: pred.late, lead: Math.round(pred.leadMs) }, draw: renderer.info() };
      },
    };
  }

  return {
    el,
    update() {
      const seated = isSeated();
      el.classList.toggle('watcher', !seated);
      el.classList.toggle('done', store.state?.phase === 'over');
      hudAt = 0;
    },
    visible(on: boolean) {
      // a hidden tab is not a player: let go of everything, and start again from the newest snapshot
      if (!on) return input.release();
      pred.reset();
      pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
      live.resend = true;
      last = performance.now();
    },
    destroy() {
      cancelAnimationFrame(raf);
      music.stop();
      document.fonts?.removeEventListener('loadingdone', fontsIn);
      input.destroy();
      live.onDid = null;
    },
  };
}
