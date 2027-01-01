/** A round being played: one canvas for the house, a few floating labels over it, one frame loop. */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h, reducedMotion } from '@tggame/base/client/dom';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { createTrace } from '@tggame/base/client/trace';
import { lerp } from '@tggame/base/client/interp';
import { createFpsLine } from '@tggame/base/client/fps';
import {
  BEAST_BOOST_COOLDOWN_MS,
  DASH_COOLDOWN_MS,
  DREAD_STEPS,
  ENERGY_MAX,
  ENERGY_TO_START,
  F_BEAST,
  F_BOOST,
  F_CONVERT,
  F_DASH,
  F_GHOST,
  F_OUT,
  F_PORTAL,
  F_SCARE_SHIFT,
  F_WINDED,
  F_WORK,
  NOISE_SHOW_MS,
  CHORE_ENERGY,
  PILL_ENERGY,
  WINDED_MS,
  PORTALS_ON,
  SCARE_MAX,
  SIGHT_R,
  SPEEDS,
  TASK_R,
  TICK_MS,
  TILE,
  tasksNeeded,
} from '../../../shared/src/constants';
import { SPIKES_UP, T_GOO, T_SPIKE, kindAt, roomAt, spikesAt } from '../../../shared/src/map';
import { MAPS } from '../../../shared/src/maps';
import { sees } from '../../../shared/src/sim';
import type { Fx } from '../../../shared/src/types';
import { PORTAL_COLORS, mapPicture, moonSpots, moonSway } from '../art';
import { buzz, sfx } from '../audio';
import { cutsceneOn, endCutscene, playCutscene } from '../cutscene';
import { createGlRenderer } from '../gl/renderer';
import { createInput } from '../input';
import { createJuice } from '../juice';
import { BEAST_LAMP, COUSIN_LAMP, type Glow } from '../light';
import { edgeNow, live, pred, roundAt, stillAt } from '../live';
import { SNAP_UNITS, type Drawn } from '../predict';
import { DID_BOOST, DID_BURST, DID_CREAK, DID_DASH, DID_EMPTY } from '../../../shared/src/body';
import { FLOAT, type After, type Float, type Scene, type SceneBody } from '../scene';
import { RAYS, castSight } from '../sight';
import { isSeated, nameOf, player, send, store } from '../store';
import type { Screen } from './index';

type BodyView = { id: string; x: number; y: number; flags: number; facing: number };

/** Fine movements of the stick are sent at most this often; a press, a stop, a start or a sharp turn goes at once. */
const SEND_EVERY_MS = 33;
/** A turn of the stick sharper than this (the cosine of 30 degrees) does not wait. */
const SHARP_TURN_DOT = 0.87;
/** Never more sends than this in a second, whatever the thumb does: the server drops what is over its own limit, silently. */
const SEND_MAX_PER_S = 90;
/** And at least this often, so a reconnected socket soon knows where the stick is. */
const RESEND_MS = 1000;
/** How far ahead of us the camera looks, the way we are running, in world units. */
const LEAN = 46;
/** How long the ! stays over our head when a Beast comes into sight. */
const ALERT_MS = 900;
/** How much larger everybody is drawn for a screen that shows the whole house. */
const WATCH_SCALE = 2.2;
/** Minimap pixels per square. */
const MINI = 4;

export function playScreen(): Screen {
  /** The map this round is played on. A new round is a new play screen, so it never changes under us. */
  const MAP = MAPS[store.state?.round?.map ?? 0] ?? MAPS[0];
  /** The round's speed setting: what everybody's speed is multiplied by. */
  const PACE = SPEEDS[store.state?.round?.speed ?? 0]?.x ?? 1;
  /** The two ways out, in the order they open: the first with one chore to spare, the second with the last chore. */
  const firstExit = (store.state?.round?.exit ?? 0) % Math.max(1, MAP.exits.length);
  const exitSpots = MAP.exits.length ? [MAP.exits[firstExit], ...MAP.exits.filter((_, i) => i !== firstExit)] : [];
  // the GPU draws the house; a screen without one is told it cannot show the game
  const made = createGlRenderer(MAP);
  if (!made) return noGlScreen();
  const renderer = made;
  const clock = h('div', { class: 'clock' }, '');
  const sides = h('div', { class: 'sides' });
  const role = h('div', { class: 'role' });
  const chores = h('div', { class: 'chores' });
  /** The count before the Beast is let loose: big, faint, and on every screen. */
  const count = h('div', { class: 'count' });
  /** That the Beast is winded, and for how much longer: on every screen, whether she is in sight or not. */
  const windedText = h('span');
  const windedBar = h('i');
  const windedSign = h('div', { class: 'winded', hidden: true }, windedText, windedBar);
  const watching = h('div', { class: 'watching', hidden: true });
  const boostFill = h('i');
  const boostPad = h('button', { class: 'pad boost', type: 'button' }, boostFill, h('span', null, 'BOOST'), h('small', null, 'Space'));
  const actFill = h('i');
  const actText = h('span', null, 'DASH');
  const actPad = h('button', { class: 'pad act', type: 'button' }, actFill, actText, h('small', null, 'E'));
  const mini = h('canvas', { class: 'minimap', width: MAP.cols * MINI, height: MAP.lines * MINI });
  const hud = h('div', { class: 'hud' }, sides, clock, role, windedSign, chores, count, watching, mini, boostPad, actPad);
  const el = h('section', { class: 'screen play' }, renderer.canvas, hud);
  // `?bare`: the picture with nothing laid over it, to tell what the words and the edges cost a slow screen
  if (new URLSearchParams(location.search).has('bare')) el.classList.add('bare');
  const draw = guardDrawing(renderer, el);

  const input = createInput(el, boostPad, actPad, () => pushControls(performance.now()));
  /** `want` is the scale the camera is easing to; `sx`, `sy` are this frame's shake, in CSS pixels. */
  const view = { x: MAP.w / 2, y: MAP.h / 2, scale: 1, want: 1, cw: 1, ch: 1, sx: 0, sy: 0 };
  /** Where our own body is drawn: carried ahead of the server (`predict.ts`), so it answers the thumb at once. */
  const self = { x: 0, y: 0, ready: false };
  /** Our own body as the predictor has it this frame, or null with none of ours to steer. */
  let own: Drawn | null = null;
  /**
   * The round's own time at the moment this frame is drawn at, in ms, and how long it still stands
   * (a catch being shown). On our own body's clock when we have one: the round clock, the spikes
   * and the end of a catch's picture all go by it, so they agree with where our body is.
   */
  let roundMs = 0;
  let stillMs = 0;
  /** The round has been seen standing still since the catch being shown began. */
  let stoodStill = false;
  const sent = { x: 0, y: 0, boost: false, act: false, at: 0 };
  /** When the last sends went, for the limit on them. */
  const sentAt: number[] = [];
  const floats: Float[] = [];
  /** How brightly each Beast door is flaring, 0 to 1. */
  const flares = MAP.portals.map(() => 0);
  let bodies: BodyView[] = [];
  let raf = 0;
  let last = performance.now();
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  /** Frames since the last heartbeat with a catch showing over the house, and the time between them. */
  const under = { n: 0, ms: 0 };
  /** The house has been drawn once under the catch showing now: it stands still, and is not drawn again till the catch goes. */
  let drawnUnder = false;
  /** The heartbeat the log catcher reads while debug mode is on: frames, pixels, step, line. */
  const trace = createTrace(() => {
    const baked = renderer.baked();
    // the frames a catch was showing over, apart: its picture is the page's own, not the house's
    const caught = under.n ? ` · catch ${Math.round((1000 * under.n) / under.ms)} fps` : '';
    under.n = under.ms = 0;
    return { canvas: `${renderer.canvas.width}×${renderer.canvas.height} ${renderer.info()}${baked ? ` · ${baked}` : ''}${caught}`, tier: dynRes.tier() };
  });
  let camReady = false;
  let shownSecond = -1;
  let shownCount = -1;
  /** The news showing in the one line of words at the top, what kind it is, and until when. */
  let news = '';
  let newsKind = 'news';
  let newsUntil = 0;
  let heartAt = 0;
  let heartStep = 0;
  /** How near a Beast feels, 0 to 1: eased toward what the server says, so the red creeps rather than steps. */
  let dread = 0;
  let shownDread = -1;
  let crankAt = 0;
  let miniAt = 0;
  let hudAt = 0;
  let shake = 0;
  /** The camera's own scale, before the heart thumps it. */
  let camScale = 1;
  /** How far the camera is looking ahead of us, eased. */
  const lean = { x: 0, y: 0 };
  /** Where the stick is this frame: the camera leans that way. */
  const pushed = { x: 0, y: 0 };
  /** The heart's last thump, 1 fading to 0: the edge of the screen and the camera both go by it. */
  let beat = 0;
  /** How far we can see along each ray this frame, when the house is dark to us. */
  const rays = new Float32Array(RAYS);
  const juice = createJuice();
  /** Was a Beast in sight last frame, and when one last came into sight. */
  let sawBeast = false;
  let alertAt = -1e9;
  /** Which pills were there last frame (-1 before the first), and how far into the round that frame was. */
  let pillsWas = -1;
  let timeWas = 0;

  // the walls and traps of the minimap never change: draw them once
  const miniWalls = mapPicture(MAP, MINI);
  /** A font that arrives late would leave the room names and the labels in the wrong hand: they are drawn again. */
  /** Which of the hands the pictures are written in have arrived, as a word that changes when one does. */
  const hands = (): string => ['Chewy', '"Patrick Hand"'].map((f) => (document.fonts?.check(`16px ${f}`) ? '1' : '0')).join('');
  let handsWere = hands();
  // (and only then: any other font arriving, a weight the page had not used yet, is no reason to bake a house again in the middle of a round)
  const floorStale = (): void => {
    const now = hands();
    if (now === handsWere) return;
    handsWere = now;
    renderer.stale();
  };
  document.fonts?.addEventListener('loadingdone', floorStale);
  const moons = moonSpots(MAP);
  /** How far each chore was a frame ago. */
  const progressWas: number[] = [];
  const spikeSquares: [number, number][] = [];
  const gooSquares: [number, number][] = [];
  MAP.kind.forEach((kind, i) => {
    if (kind === T_SPIKE) spikeSquares.push([i % MAP.cols, Math.floor(i / MAP.cols)]);
    else if (kind === T_GOO) gooSquares.push([i % MAP.cols, Math.floor(i / MAP.cols)]);
  });

  // ---- what we know

  const selfId = (): string => store.state?.selfId ?? '';
  const colorOf = (id: string): string => player(id)?.color ?? '#fff';
  const sideOf = (id: string): string | undefined => store.state?.round?.sides[id];
  const who = (id: string): string => (id === selfId() ? 'You' : nameOf(id));
  const escape = (): boolean => store.state?.round?.mode === 'escape';
  const choresDone = (): number => live.tasks.filter((p) => p >= 100).length;
  /** All but one of the chores will do: see `tasksNeeded`. */
  /** How many exits are open: 0, 1 (all but one chore done) or 2 (every chore done). */
  const openCount = (): number => (!live.tasks.length ? 0 : choresDone() >= live.tasks.length ? 2 : choresDone() >= tasksNeeded(live.tasks.length) ? 1 : 0);

  /** Text is only touched when it changes: this runs every frame. */
  function setText(node: HTMLElement, text: string): void {
    if (node.textContent !== text) node.textContent = text;
  }

  /**
   * Put a piece of news in the line of words at the top. There is only the one line: news takes
   * the place of whatever was there, and when it has had its time the line goes back to saying
   * what you are. Nothing is ever written over the middle of the screen.
   */
  function say(text: string, ms = 3500, kind = 'news'): void {
    news = text;
    newsKind = kind;
    newsUntil = performance.now() + ms;
  }

  // ---- things that happen in the house

  function onEvent(e: Fx): void {
    const me = selfId();
    switch (e[0]) {
      case 'c': {
        const mine = e[2] === me;
        // a catch by a Beast stops the round and is shown to everyone; the sounds are the cutscene's
        if (e[1]) {
          playCutscene(el, {
            beast: who(e[1]),
            victim: who(e[2]),
            beastColor: colorOf(e[1]),
            victimColor: colorOf(e[2]),
            ghost: escape(),
            seed: e[3] * 31 + e[4] * 17 + (store.state?.round?.seq ?? 0),
            mine,
          });
        } else sfx.caught(mine);
        say(e[1] ? `${who(e[2])} ${mine ? 'were' : 'was'} caught by ${who(e[1]).replace(/^You$/, 'you')}!` : `${who(e[2])} turned into a Beast!`);
        if (mine) {
          buzz(250);
          if (!reducedMotion()) shake = 1;
          say(escape() ? 'Caught! You are a ghost now: roam and watch' : 'Caught! You are a Hilder Beast now', 3000, escape() ? 'news' : 'beast');
        } else if (e[1] === me) buzz(60);
        break;
      }
      case 'b':
        if (e[1] === me) {
          sfx.turned();
          say('Go and catch your cousins!');
        }
        break;
      case 'l':
        // our own we heard when we began it
        if (e[1] !== me) sfx.lunge(false);
        break;
      case 'p':
        if (e[2] === me) {
          sfx.pill();
          buzz(10);
          if (self.ready) floats.push({ x: self.x, y: self.y - 26, at: performance.now(), text: `+${PILL_ENERGY}`, color: '#ffd23f' });
        }
        break;
      case 'e':
        // (told to us alone: a chore we were at is done)
        buzz(10);
        if (self.ready) floats.push({ x: self.x, y: self.y - 26, at: performance.now(), text: `+${CHORE_ENERGY}`, color: '#ffd23f' });
        break;
      case 't':
        flares[e[2]] = flares[e[3]] = 1;
        if (e[1] === me || sideOf(me) !== 'b') sfx.portal();
        break;
      case 'n':
        sfx.noise();
        say(`A noise from the ${roomAt(MAP, e[1], e[2]).name}…`, NOISE_SHOW_MS);
        break;
      case 'h':
        sfx.heard();
        say('The Beasts heard that!', 2000);
        break;
      case 'd': {
        sfx.done();
        say(`A chore is done: ${choresDone()} of ${live.tasks.length}`);
        break;
      }
      case 'o':
        sfx.doors();
        if (e[1] === 0 && live.tasks.length > 1) say(sideOf(me) === 'b' ? 'An exit is open! One chore left opens the other' : 'An exit is open! Get out, or do the last chore for the other', 4500, 'open');
        else say(sideOf(me) === 'b' ? 'Both exits are open!' : 'Both exits are open. Get out!', 4000, 'open');
        break;
      case 'x':
        say(`${who(e[1])} got out!`);
        break;
      case 'g': {
        // a ghost bumped a Beast: everybody sees the bump, though the living never see the ghost
        sfx.boo();
        floats.push({ x: e[3], y: e[4] - 30, at: performance.now(), text: 'Boo!' });
        if (e[2] === me) {
          buzz(80);
          if (!reducedMotion()) shake = 0.5;
          say(`${who(e[1])} bumped you from beyond!`, 2200);
        } else if (e[1] === me) say('Boo! And back you go…', 2200);
        break;
      }
      case 'k':
        // a ghost ran into her dash: it is the one sent flying
        sfx.bonk();
        floats.push({ x: e[3], y: e[4] - 30, at: performance.now(), text: 'Bonk!' });
        if (e[2] === me) {
          buzz(30);
          say(`${who(e[1])} bounced off your dash!`, 2200);
        } else if (e[1] === me) {
          buzz(80);
          say('Bonk! You cannot bump her in her dash', 2200);
        }
        break;
      case 's':
        sfx.ouch(e[1] === me);
        floats.push({ x: e[2], y: e[3] - 24, at: performance.now(), text: 'Ouch!' });
        if (e[1] === me) {
          buzz(120);
          if (!reducedMotion()) shake = 0.6;
          say('Spikes! You are limping', 1600);
        }
        break;
    }
  }
  live.onEvent = onEvent;
  /** What our own body does is heard the moment it does it here, not a round trip later. */
  const onDid = (did: number): void => {
    if (did & DID_DASH) sfx.lunge(true);
    if (did & DID_BURST) sfx.burst();
    if (did & DID_BOOST) sfx.dash();
    if (did & DID_EMPTY) sfx.empty();
    if (did & DID_CREAK) {
      sfx.creak();
      buzz(30);
      floats.push({ x: self.x, y: self.y - 26, at: performance.now(), text: 'Creak!' });
      say('The Beasts heard that!', 2000);
    }
  };
  live.onDid = onDid;
  pred.setRound(MAP, PACE, exitSpots);
  // (the quickest of the last pings: a stall among them says nothing of the line)
  pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);

  // ---- one frame

  function bodiesNow(now: number): BodyView[] {
    const br = live.buffer.bracket(now);
    if (!br) return [];
    return br.b.bodies.map(([id, x, y, flags, facing]) => {
      const a = br.a.bodies.find((o) => o[0] === id);
      // a big jump is a trip through a Beast door: do not smear it across the house
      const near = a && Math.abs(a[1] - x) < SNAP_UNITS && Math.abs(a[2] - y) < SNAP_UNITS;
      return near ? { id, x: lerp(a[1], x, br.alpha), y: lerp(a[2], y, br.alpha), flags, facing: facing / 100 } : { id, x, y, flags, facing: facing / 100 };
    });
  }

  /**
   * Send the controls if they have changed, stamped for the tick our own body takes them on.
   * Called from the handler of every key and finger, so a press goes the moment it is made, and
   * once a frame for what was held back (a stick still moving) and the occasional resend.
   */
  function pushControls(now: number): void {
    const edge = edgeNow(now);
    if (edge === null || !live.me || store.status !== 'connected') return;
    const ctl = input.read();
    const buttons = ctl.boost !== sent.boost || ctl.act !== sent.act;
    const stick = ctl.x !== sent.x || ctl.y !== sent.y;
    // starting, stopping and turning sharply are what a body is seen to do late; the rest is fine aim
    const rest = (ctl.x === 0 && ctl.y === 0) !== (sent.x === 0 && sent.y === 0);
    const sharp = stick && ctl.x * sent.x + ctl.y * sent.y < SHARP_TURN_DOT * Math.hypot(ctl.x, ctl.y) * Math.hypot(sent.x, sent.y);
    if (!(buttons || rest || sharp || live.resend || (stick && now - sent.at >= SEND_EVERY_MS) || now - sent.at >= RESEND_MS)) return;
    while (sentAt.length && sentAt[0] <= now - 1000) sentAt.shift();
    if (sentAt.length >= SEND_MAX_PER_S) return;
    sentAt.push(now);
    live.resend = false;
    Object.assign(sent, ctl, { at: now });
    send({ type: 'in', x: ctl.x, y: ctl.y, b: ctl.boost ? 1 : 0, a: ctl.act ? 1 : 0, ...pred.press(ctl, edge) });
  }

  /** Draw our own body where the predictor has it. */
  function steer(now: number): void {
    const id = selfId();
    pushed.x = pushed.y = 0;
    const edge = edgeNow(now);
    if (edge === null || !live.me) {
      own = null;
      self.ready = live.own.ready = false;
      return;
    }
    pushControls(now);
    const ctl = input.read();
    own = pred.advance(edge, now);
    if (!own) {
      self.ready = live.own.ready = false;
      return;
    }
    // a correction is taken at once by the body and eased away in the drawing only
    self.x = own.x + own.errX;
    self.y = own.y + own.errY;
    self.ready = true;
    Object.assign(live.own, { x: self.x, y: self.y, ready: true });
    let shown = bodies.find((o) => o.id === id);
    if (!shown) bodies.push((shown = { id, x: 0, y: 0, flags: 0, facing: 0 }));
    Object.assign(shown, { x: self.x, y: self.y, flags: own.flags, facing: own.facing });
    if (own.free) {
      pushed.x = ctl.x;
      pushed.y = ctl.y;
    }
    if (netMeterShown()) {
      const n = pred.net;
      setNetExtra('body', `lead ${pred.leadMs.toFixed(0)} ms · late ${pred.late}× · put right ${n.corrections}× (last ${n.last.toFixed(1)}, worst ${n.worst.toFixed(1)}, cut ${n.cuts}×)`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
    }
  }

  /** Left of the Beast being winded at the moment this frame is drawn at, in ms: it runs down with the round's own time. */
  const windedLeft = (): number => (live.w > 0 ? Math.max(0, live.w - Math.max(0, roundMs - live.rt * TICK_MS)) : 0);

  function aimCamera(dt: number): void {
    let scale: number;
    let x: number;
    let y: number;
    if (self.ready) {
      // enough to see as far as the eye does along the long side of the screen
      scale = Math.max(view.cw, view.ch) / (SIGHT_R * 2.3);
      // the camera looks a little ahead, the way we are running: only the picture moves, we are where we are
      const still = reducedMotion();
      lean.x += ((still ? 0 : pushed.x * LEAN) - lean.x) * Math.min(1, dt * 2.2);
      lean.y += ((still ? 0 : pushed.y * LEAN) - lean.y) * Math.min(1, dt * 2.2);
      x = self.x + lean.x;
      y = self.y + lean.y;
    } else {
      scale = Math.min(view.cw / MAP.w, view.ch / MAP.h);
      x = MAP.w / 2;
      y = MAP.h / 2;
    }
    view.want = scale;
    if (!camReady) {
      camScale = scale;
      camReady = true;
    } else camScale += (scale - camScale) * Math.min(1, dt * 3);
    // and thumps with the heart when a Beast is near
    view.scale = camScale * (1 + (self.ready ? 0.022 * beat * dread : 0));
    // at the edge of the house the camera stops short, so the screen shows house rather than night
    const halfW = view.cw / 2 / view.scale;
    const halfH = view.ch / 2 / view.scale;
    view.x = MAP.w > 2 * halfW ? Math.min(MAP.w - halfW, Math.max(halfW, x)) : MAP.w / 2;
    view.y = MAP.h > 2 * halfH ? Math.min(MAP.h - halfH, Math.max(halfH, y)) : MAP.h / 2;
  }

  /** This frame's shake of the camera, which dies away. */
  function shakeCamera(dt: number): void {
    view.sx = view.sy = 0;
    if (shake > 0) {
      view.sx = (Math.random() - 0.5) * 14 * shake;
      view.sy = (Math.random() - 0.5) * 14 * shake;
      shake = Math.max(0, shake - dt * 3);
    }
  }

  /**
   * This frame as plain facts, for whichever renderer draws it (`scene.ts`). Everything that
   * changes as a frame goes by is done here and nowhere else: the shake dies away, dust is kicked
   * up, a pill that has gone bursts, a noise that has had its time is forgotten. A renderer only
   * draws what it is handed, so the two of them can never disagree about what happened.
   */
  function scene(now: number, dt: number): Scene {
    const { cw, ch, scale } = view;
    const s = store.state!;
    /** The extra motion, for everyone who has not asked for less. */
    const lively = !reducedMotion();
    /** And less still when the machine had to step its picture down: the decoration goes, the rules and the walking do not. */
    const trim = !dynRes.slow();
    shakeCamera(dt);
    const x0 = view.x - cw / 2 / scale - 20;
    const x1 = view.x + cw / 2 / scale + 20;
    const y0 = view.y - ch / 2 / scale - 20;
    const y1 = view.y + ch / 2 / scale + 20;
    const inView = (x: number, y: number, pad: number): boolean => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad;
    // how far into the round we are: the spikes go by it, here just as on the server
    const timeMs = roundMs;

    const portals = (PORTALS_ON ? MAP.portals : []).map((p, i) => {
      if (flares[i] > 0) flares[i] = Math.max(0, flares[i] - dt * 1.6);
      return { x: p.x, y: p.y, flare: flares[i], pair: i >> 1 };
    });
    const round = escape() ? s.round : undefined;
    const open = round ? openCount() : 0;
    const tasks = (round?.tasks ?? []).map((spot, i) => {
      const t = MAP.tasks[spot];
      return { x: t.x, y: t.y, progress: live.tasks[i] ?? 0, busy: bodies.some((b) => b.flags & F_WORK && Math.hypot(b.x - t.x, b.y - t.y) <= TASK_R + 4) };
    });
    const exits = round ? exitSpots.map((e, i) => ({ x: e.x, y: e.y, open: i < open })) : [];
    // a pill that was there a frame ago and is not now was taken: it bursts
    if (pillsWas >= 0 && lively && trim) {
      MAP.pills.forEach((p, i) => {
        if (!((live.pills >> i) & 1) && (pillsWas >> i) & 1) juice.burst(p.x, p.y);
      });
    }
    pillsWas = live.pills;

    const me = bodies.find((b) => b.id === s.selfId);
    // a ghost sees the whole house: the dark is for the living
    const lit = self.ready && !!me && !(me.flags & F_GHOST);
    // how far we can see each way from where we stand: worked out once a frame, used by everything that goes by sight
    if (lit) castSight(MAP, self.x, self.y, rays);
    const sorted = bodies.filter((b) => !(b.flags & (F_PORTAL | F_OUT))).sort((a, b) => a.y - b.y);
    // our own side is always sent, wall or no wall: those out of sight are drawn over the dark, as markers
    const hidden = lit ? sorted.filter((b) => b.id !== s.selfId && !sees(MAP, self.x, self.y, b.x, b.y, SIGHT_R * 0.9)) : [];
    const seen = sorted.filter((b) => !hidden.includes(b));
    // with the whole house on screen (a TV, or anyone only watching) everybody is drawn larger, to be seen across a room
    const big = self.ready ? 1 : WATCH_SCALE;

    // the little things: spikes spark as they come up, the goo bubbles
    if (lively && trim) {
      if (Math.abs(timeMs - timeWas) < 500) {
        for (const [c, r] of spikeSquares) {
          const sx = (c + 0.5) * TILE;
          const sy = (r + 0.5) * TILE;
          if (inView(sx, sy, 0) && spikesAt(timeMs, c, r) === SPIKES_UP && spikesAt(timeWas, c, r) !== SPIKES_UP) juice.sparks(sx, sy);
        }
      }
      if (gooSquares.length && Math.random() < dt * 5) {
        const [c, r] = gooSquares[Math.floor(Math.random() * gooSquares.length)];
        const gx = (c + 0.2 + Math.random() * 0.6) * TILE;
        const gy = (r + 0.2 + Math.random() * 0.6) * TILE;
        if (inView(gx, gy, 0)) juice.bubble(gx, gy);
      }
      for (const t of tasks) if (t.busy && t.progress < 100 && inView(t.x, t.y, 0) && Math.random() < dt * 9) juice.chip(t.x, t.y);
    }
    // a chore finished since the last frame
    tasks.forEach((t, i) => {
      if (lively && trim && t.progress >= 100 && (progressWas[i] ?? 100) < 100) juice.done(t.x, t.y);
      progressWas[i] = t.progress;
    });
    timeWas = timeMs;
    juice.step(dt, now);

    const shown = seen.map((b): SceneBody => {
      const wades = !(b.flags & (F_BEAST | F_GHOST)) && kindAt(MAP, b.x, b.y) === T_GOO;
      const trail = juice.follow(b.id, b.x, b.y, b.facing, b.flags, now, wades, lively && trim && !(b.flags & F_GHOST));
      const after: After[] = [];
      // at a boost or a dash: where they were a moment ago, fading
      if (lively && trim && b.flags & (F_BOOST | F_DASH)) {
        for (let k = 4; k >= 1; k--) {
          const was = trail.was[trail.was.length - 1 - k * 2];
          if (was) after.push({ x: was.x, y: was.y, facing: was.facing, flags: was.flags & ~(SCARE_MAX << F_SCARE_SHIFT), alpha: 0.34 - k * 0.07 });
        }
      }
      return { ...b, color: colorOf(b.id), name: nameOf(b.id), self: b.id === s.selfId, walk: lively && juice.moving(trail, now) ? trail.walk : -1, winded: b.flags & F_WINDED ? Math.min(1, windedLeft() / WINDED_MS) : 0, after };
    });
    const unseen = hidden.map((b): SceneBody => ({ ...b, color: colorOf(b.id), name: nameOf(b.id), self: false, walk: -1, winded: 0, after: [] }));

    // the lesser lights in the dark
    const glows: Glow[] = [];
    const sway = [0, 0, 1];
    if (lit) {
      MAP.pills.forEach((p, i) => (live.pills >> i) & 1 && inView(p.x, p.y, 60) && glows.push({ x: p.x, y: p.y, r: 54, rgb: '120,96,30', a: 0.9 }));
      exitSpots.forEach((e, i) => i < open && inView(e.x, e.y, 100) && glows.push({ x: e.x, y: e.y, r: 96, rgb: '40,150,100', a: 0.8 }));
      moons.forEach((m, i) => {
        if (!inView(m.x, m.y, 80)) return;
        // (still, for whoever asked for less motion)
        if (lively && trim) moonSway(i, now, sway);
        glows.push({ x: m.x + sway[0], y: m.y + sway[1], r: 78, rgb: '70,95,160', a: 0.85 * sway[2] });
      });
      // a Beast in sight is given away by her ears
      for (const b of shown) if (b.flags & F_BEAST && !(b.flags & F_CONVERT) && !b.self) glows.push({ x: b.x, y: b.y - 58, r: 74, rgb: '80,170,110', a: 0.7 });
    }

    // a Beast has just come into sight of us, a Cousin: an ! over our head
    const beastSeen = lit && sideOf(s.selfId) === 'c' && shown.some((b) => b.flags & F_BEAST && !(b.flags & F_CONVERT));
    if (beastSeen && !sawBeast) alertAt = now;
    sawBeast = beastSeen;
    const since = (now - alertAt) / ALERT_MS;

    // what has had its time is let go of: the rings of a noise, the words that rise
    for (let i = live.noises.length - 1; i >= 0; i--) if (now - live.noises[i].at >= NOISE_SHOW_MS) live.noises.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].at >= FLOAT.ms) floats.splice(i, 1);

    return {
      now, dt, timeMs, view, dpr: dynRes.dpr(cw, ch), x0, y0, x1, y1, lively, trim, big,
      pills: live.pills, tasks, exits, portals, shown, unseen, parts: juice.parts,
      lit, eye: self, rays, lamp: me && me.flags & F_BEAST ? BEAST_LAMP : COUSIN_LAMP, glows,
      alert: lively && lit && since < 1 ? since : -1,
      noises: live.noises, floats, dread: Math.max(0, shownDread) / 100,
    };
  }

  function drawMini(now: number): void {
    const s = store.state!;
    const m = mini.getContext('2d')!;
    m.clearRect(0, 0, mini.width, mini.height);
    m.drawImage(miniWalls, 0, 0);
    const k = MINI / TILE;
    const dot = (x: number, y: number, r: number, color: string): void => {
      m.fillStyle = color;
      m.beginPath();
      m.arc(x * k, y * k, r, 0, Math.PI * 2);
      m.fill();
    };
    MAP.pills.forEach((p, i) => (live.pills >> i) & 1 && dot(p.x, p.y, 1.5, '#ffd23f'));
    if (PORTALS_ON) MAP.portals.forEach((p, i) => dot(p.x, p.y, 2.5, PORTAL_COLORS[(i >> 1) % PORTAL_COLORS.length].bright));
    if (escape() && s.round) {
      s.round.tasks.forEach((spot, i) => {
        const t = MAP.tasks[spot];
        m.fillStyle = (live.tasks[i] ?? 0) >= 100 ? '#3ddc97' : '#c98b5b';
        m.fillRect(t.x * k - 3, t.y * k - 3, 6, 6);
      });
      exitSpots.forEach((e, i) => {
        m.strokeStyle = i < openCount() ? '#3ddc97' : '#8a8298';
        m.lineWidth = 2;
        m.strokeRect(e.x * k - 3.5, e.y * k - 3.5, 7, 7);
      });
    }
    for (const n of live.noises) {
      m.strokeStyle = '#ffd23f';
      m.lineWidth = 1.5;
      m.beginPath();
      m.arc(n.x * k, n.y * k, 4 + ((now / 60) % 6), 0, Math.PI * 2);
      m.stroke();
    }
    for (const b of bodies) {
      if (b.flags & (F_PORTAL | F_OUT)) continue;
      // Beasts are diamonds and Cousins dots: shape, not only colour
      if (b.flags & F_BEAST) {
        m.fillStyle = b.id === s.selfId ? '#fff' : colorOf(b.id);
        m.beginPath();
        m.moveTo(b.x * k, b.y * k - 4.5);
        m.lineTo(b.x * k + 4.5, b.y * k);
        m.lineTo(b.x * k, b.y * k + 4.5);
        m.lineTo(b.x * k - 4.5, b.y * k);
        m.fill();
      } else dot(b.x, b.y, b.id === s.selfId ? 3.5 : 3, b.id === s.selfId ? '#fff' : colorOf(b.id));
    }
  }

  /** What a ghost is told of itself: whether it can bump her, and if not, how long until it can (that runs down with the round's own time). */
  function ghostWords(): string {
    const left = Math.ceil(((live.me?.bw ?? 0) - Math.max(0, roundMs - live.rt * TICK_MS)) / 1000);
    return left > 0 ? `Ghost · next bump in ${left}` : 'Ghost · go and bump Hilder!';
  }

  function labels(now: number): void {
    const s = store.state!;
    const mine = live.buffer.latest?.bodies.find((o) => o[0] === s.selfId);
    const flags = mine?.[3] ?? 0;
    const beast = (flags & F_BEAST) !== 0;
    const out = sideOf(s.selfId) === 'x';
    const ghost = sideOf(s.selfId) === 'g';

    // the count to the Beast being let loose: the Cousins are already running
    // (the Beast's wait runs down with the round's own time)
    const goLeft = live.go > 0 ? Math.max(0, live.go - (roundMs - live.rt * TICK_MS)) : 0;
    const cd = s.phase === 'play' || s.phase === 'countdown' ? Math.ceil(goLeft / 1000) : 0;
    if (cd !== shownCount) {
      if (cd > 0) sfx.count();
      else if (shownCount > 0) sfx.go();
      count.textContent = cd > 0 ? String(cd) : '';
      // the number pops in afresh each second
      count.classList.remove('tick');
      void count.offsetWidth;
      if (cd > 0) count.classList.add('tick');
      shownCount = cd;
    }

    // the one line of words: the countdown, then news while it is fresh, otherwise what you are
    let words: string;
    const winded = !!own && (own.flags & F_WINDED) !== 0;
    // (not under the picture of the catch: it begins to run down when the round goes on)
    const breath = s.phase === 'play' && stillMs <= 0 ? windedLeft() : 0;
    windedSign.hidden = breath <= 0;
    if (breath > 0) {
      const left = Math.ceil(breath / 1000);
      setText(windedText, beast ? `You are winded: no catching! ${left}` : sideOf(s.selfId) === 'c' ? `Hilder is winded: run! ${left}` : `Hilder is winded! ${left}`);
      windedBar.style.transform = `scaleX(${Math.min(1, breath / WINDED_MS).toFixed(3)})`;
    }
    let kind = beast ? 'beast' : 'cousin';
    if (cd > 0) words = !mine ? `Hilder is loose in ${cd}` : beast ? `You are the Hilder Beast · loose in ${cd}` : `You are a Cousin · run! Hilder is loose in ${cd}`;
    else if (performance.now() < newsUntil) {
      words = news;
      kind = newsKind;
    } else words = !mine ? '' : out ? 'You got out!' : ghost ? ghostWords() : beast ? 'Hilder Beast' : 'Cousin';
    setText(role, words);
    if (role.className !== `role ${kind}`) role.className = `role ${kind}`;

    const ms = Math.max(0, (s.round?.clockMs ?? 0) - roundMs);
    const second = Math.ceil(ms / 1000);
    if (second !== shownSecond) {
      shownSecond = second;
      clock.textContent = `${Math.floor(second / 60)}:${String(second % 60).padStart(2, '0')}`;
      const low = second <= 10 && live.cd === 0;
      clock.classList.toggle('low', low);
      if (low && second > 0 && s.phase === 'play') sfx.tick();
    }

    // a heart that beats faster the nearer a Beast is
    if (mine && !beast && !out && self.ready) {
      // the music of a Beast somewhere near: faster and louder the nearer it is, and never says where
      // from a slow heartbeat (about one a second) to a frantic 240 a minute when she is nearly on us
      const beatMs = 1000 - 750 * Math.pow(dread, 0.8);
      if (dread > 0.04 && now - heartAt > beatMs) {
        heartAt = now;
        sfx.dread(dread, heartStep++, beatMs / 1000);
      }
      if (flags & F_WORK && now - crankAt > 260) {
        crankAt = now;
        sfx.crank();
      }
    }

    if (now - hudAt < 100) return;
    hudAt = now;
    const round = s.round;
    const all = Object.values(round?.sides ?? {});
    const ghosts = all.filter((x) => x === 'g').length;
    const outs = all.filter((x) => x === 'x').length;
    setText(sides, `Cousins ${all.filter((x) => x === 'c').length} · Beasts ${all.filter((x) => x === 'b').length}${outs ? ` · Out ${outs}` : ''}${ghosts ? ` · Ghosts ${ghosts}` : ''}`);
    chores.hidden = !escape();
    if (escape()) {
      const open = openCount();
      setText(chores, open >= 2 ? 'Both exits open!' : `${open ? '1 exit open · ' : ''}Chores ${choresDone()} of ${live.tasks.length}`);
      chores.classList.toggle('open', open > 0);
    }
    watching.hidden = isSeated() && !out;
    setText(watching, out ? 'You are out and safe. Watching the rest.' : player(s.selfId)?.watcher ? 'Watching' : 'Watching. You are in the next round.');
    // with the whole house on screen there is nothing for the little map to add
    mini.hidden = !mine || out;

    // the two pads
    const playing = !!mine && !out && !ghost && s.phase === 'play';
    boostPad.hidden = !playing;
    if (playing && own) {
      const { energy, boostWaitMs: boostWait, dashWaitMs: dashWait } = own;
      boostFill.style.height = `${Math.round(100 * (beast ? 1 - boostWait / BEAST_BOOST_COOLDOWN_MS : energy / ENERGY_MAX))}%`;
      boostPad.classList.toggle('off', beast ? boostWait > 0 || winded : energy < ENERGY_TO_START && !(own.flags & F_BOOST));
      let act = '';
      if (beast) act = 'DASH';
      else if (escape() && round && self.ready) {
        if (round.tasks.some((spot, i) => (live.tasks[i] ?? 0) < 100 && Math.hypot(MAP.tasks[spot].x - self.x, MAP.tasks[spot].y - self.y) <= TASK_R)) act = 'WORK';
      }
      actPad.hidden = !act;
      setText(actText, act);
      actFill.style.height = `${beast ? Math.round(100 * (1 - dashWait / DASH_COOLDOWN_MS)) : 100}%`;
      actPad.classList.toggle('off', beast && (dashWait > 0 || winded));
    } else actPad.hidden = true;

    // (not for a screen that is not shown it: a picture nobody sees still costs its drawing)
    if (!mini.hidden && now - miniAt > 120) {
      miniAt = now;
      drawMini(now);
    }
  }

  /** The red at the edge of the screen: how near a Beast is to us as a Cousin, and nothing about where. */
  function feel(now: number, dt: number): void {
    const s = store.state!;
    const cousin = s.phase === 'play' && sideOf(s.selfId) === 'c';
    const want = cousin ? (live.me?.dread ?? 0) / DREAD_STEPS : 0;
    dread += (want - dread) * Math.min(1, dt * (want > dread ? 5 : 2));
    // it throbs with the heartbeat, unless the player has asked for less motion
    beat = reducedMotion() ? 0 : Math.max(0, 1 - (now - heartAt) / 260);
    shownDread = Math.round(Math.min(1, dread + beat * 0.12 * dread) * 100);
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const rawMs = now - last;
    const dt = Math.min(0.1, rawMs / 1000);
    last = now;
    // (the picture of a catch is the page's own, and slow on a slow screen: a smaller canvas would not hurry it)
    if (!cutsceneOn()) dynRes.sample(rawMs);
    trace.feed(rawMs);
    const began = performance.now();
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch || !store.state) return;
    const dpr = dynRes.dpr(cw, ch);
    const canvas = renderer.canvas;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      setNetExtra('canvas', `${canvas.width}×${canvas.height}`);
    }
    view.cw = cw;
    view.ch = ch;
    if (netMeterShown()) setNetExtra('fps', fpsLine(rawMs));
    bodies = bodiesNow(now);
    feel(now, dt);
    steer(now);
    const edge = edgeNow(now) ?? 0;
    roundMs = own ? own.roundMs : roundAt(edge);
    stillMs = own ? own.stillMs : stillAt(edge);
    // the picture of a catch comes down when the round goes on, by the clock our body moves by
    if (!cutsceneOn()) stoodStill = false;
    else if (stillMs > 0) stoodStill = true;
    else if (stoodStill) endCutscene();
    aimCamera(dt);
    const sc = scene(now, dt);
    // a catch holds the round still and its picture covers the house: the house under it is drawn
    // once and left, so a slow screen spends its frames on the catch
    const covered = cutsceneOn();
    if (covered && rawMs > 0 && rawMs < 2000) {
      under.n += 1;
      under.ms += rawMs;
    }
    if (!covered || !drawnUnder) draw(sc);
    drawnUnder = covered;
    if (netMeterShown()) setNetExtra('draw', renderer.info());
    labels(now);
    // how long all of that took us: the heartbeat sets it beside the gap between frames, and the rest is the browser's
    trace.work(performance.now() - began);
  }
  raf = requestAnimationFrame(frame);

  return {
    el,
    update() {},
    /**
     * A hidden tab is not a player: its frames stop, so nothing more would be sent and the body
     * would run on with the stick where it was. Let go of everything (which is sent at once); and
     * on the way back start the body and its clocks afresh from the next snapshot.
     */
    visible(on) {
      if (!on) return input.reset();
      pred.reset();
      pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
      live.resend = true;
      last = performance.now();
    },
    destroy() {
      cancelAnimationFrame(raf);
      trace.stop();
      document.fonts?.removeEventListener('loadingdone', floorStale);
      endCutscene();
      input.destroy();
      if (live.onEvent === onEvent) live.onEvent = null;
      if (live.onDid === onDid) live.onDid = null;
    },
  };
}
