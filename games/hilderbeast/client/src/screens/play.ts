/** A round being played: one canvas for the house, a few floating labels over it, one frame loop. */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h, reducedMotion } from '@tggame/base/client/dom';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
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
  F_WORK,
  NOISE_SHOW_MS,
  PILL_ENERGY,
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
import { rayDist, sees } from '../../../shared/src/sim';
import type { Fx } from '../../../shared/src/types';
import { INK, NIGHT, PORTAL_COLORS, WALL_MARGIN, drawBody, drawCastShadow, drawExit, drawLantern, drawPill, drawPillGlow, drawPortal, drawTask, drawTraps, housePicture, mapPicture, moonSpots, wallPicture } from '../art';
import { buzz, sfx } from '../audio';
import { cutsceneOn, endCutscene, playCutscene } from '../cutscene';
import { WALL_H } from '../dressing';
import { createInput } from '../input';
import { createJuice } from '../juice';
import { BEAST_LAMP, COUSIN_LAMP, createLamp, type Glow } from '../light';
import { edgeNow, live, pred, roundAt, stillAt } from '../live';
import { SNAP_UNITS, type Drawn } from '../predict';
import { DID_BOOST, DID_BURST, DID_CREAK, DID_DASH, DID_EMPTY } from '../../../shared/src/body';
import { isSeated, nameOf, player, send, store } from '../store';
import type { Screen } from './index';

type BodyView = { id: string; x: number; y: number; flags: number; facing: number };
type Float = { x: number; y: number; at: number; text: string; color?: string };

/** Fine movements of the stick are sent at most this often; a press, a stop, a start or a sharp turn goes at once. */
const SEND_EVERY_MS = 33;
/** A turn of the stick sharper than this (the cosine of 30 degrees) does not wait. */
const SHARP_TURN_DOT = 0.87;
/** Never more sends than this in a second, whatever the thumb does: the server drops what is over its own limit, silently. */
const SEND_MAX_PER_S = 90;
/** And at least this often, so a reconnected socket soon knows where the stick is. */
const RESEND_MS = 1000;
/** Rays cast for the edge of what we can see. */
const RAYS = 360;
/** How far light spills into a wall, so its face is lit. */
const WALL_GLOW = 9;
const COS = Float32Array.from({ length: RAYS }, (_, i) => Math.cos((i / RAYS) * Math.PI * 2));
const SIN = Float32Array.from({ length: RAYS }, (_, i) => Math.sin((i / RAYS) * Math.PI * 2));
/** How far ahead of us the camera looks, the way we are running, in world units. */
const LEAN = 46;
/** The floor of the house is kept as one picture, of no more than this many pixels. */
const FLOOR_PIXELS = 8_000_000;
/** The walls are kept as one picture too, of no more than this many: flat fills and straight lines,
 * so they stand a shade softer than the floor's and cost half the memory. */
const WALL_PIXELS = 4_000_000;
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
  const canvas = h('canvas');
  const ctx = canvas.getContext('2d')!;
  const clock = h('div', { class: 'clock' }, '');
  const sides = h('div', { class: 'sides' });
  const role = h('div', { class: 'role' });
  const chores = h('div', { class: 'chores' });
  /** A red edge to the screen that closes in as a Beast nears a Cousin. */
  const dreadEl = h('div', { class: 'dread' });
  /** The count before the Beast is let loose: big, faint, and on every screen. */
  const count = h('div', { class: 'count' });
  const watching = h('div', { class: 'watching', hidden: true });
  const boostFill = h('i');
  const boostPad = h('button', { class: 'pad boost', type: 'button' }, boostFill, h('span', null, 'BOOST'), h('small', null, 'Space'));
  const actFill = h('i');
  const actText = h('span', null, 'DASH');
  const actPad = h('button', { class: 'pad act', type: 'button' }, actFill, actText, h('small', null, 'E'));
  const mini = h('canvas', { class: 'minimap', width: MAP.cols * MINI, height: MAP.lines * MINI });
  const hud = h('div', { class: 'hud' }, dreadEl, sides, clock, role, chores, count, watching, mini, boostPad, actPad);
  const el = h('section', { class: 'screen play' }, canvas, hud);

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
  /** Where each frame's milliseconds go: timed per phase in `draw`, averaged over the beat and reset by it. */
  const ph = { floor: 0, traps: 0, walls: 0, rays: 0, bodies: 0, juice: 0, lamp: 0 };
  let phN = 0;
  /** The whole frame loop's milliseconds, the `draw` inside it, and how many frames were lit: the
   * beat reports these too, so the log can tell our JS from the browser's paint, and tell a dark
   * house (no lamp, no rays) from a fast one. */
  let jsMs = 0;
  let drawMs = 0;
  let litN = 0;
  let frameN = 0;
  /** The heartbeat the log catcher reads while the DEBUG switch is on: frames, pixels, step, line, and where the ms went. */
  const trace = createTrace(() => {
    const n = Math.max(1, phN);
    const parts: string[] = [];
    for (const k of Object.keys(ph) as (keyof typeof ph)[]) {
      const ms = ph[k] / n;
      if (ms >= 1) parts.push(`${k} ${ms.toFixed(0)}`);
      ph[k] = 0;
    }
    phN = 0;
    const f = Math.max(1, frameN);
    parts.push(`js ${(jsMs / f).toFixed(0)}`, `draw ${(drawMs / f).toFixed(0)}`, `lit ${litN > 0 ? 1 : 0}`);
    jsMs = 0;
    drawMs = 0;
    litN = 0;
    frameN = 0;
    return { canvas: `${canvas.width}×${canvas.height}`, tier: dynRes.tier(), phases: parts.join(' · ') };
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
  const lamp = createLamp();
  const juice = createJuice();
  /** Was a Beast in sight last frame, and when one last came into sight. */
  let sawBeast = false;
  let alertAt = -1e9;
  /** Which pills were there last frame (-1 before the first), and how far into the round that frame was. */
  let pillsWas = -1;
  let timeWas = 0;

  // the walls and traps of the minimap never change: draw them once
  const miniWalls = mapPicture(MAP, MINI);
  // nor does the floor of the house: it is drawn once, at the size the screen needs, and again only if that changes
  let floorPic: HTMLCanvasElement | null = null;
  let floorK = 0;
  // nor the walls standing on it: every face and top of the house baked once, and blitted where the strokes went
  let wallPic: HTMLCanvasElement | null = null;
  let wallK = 0;
  /** A font that arrives late would leave the room names in the wrong hand: draw the floor again. */
  const floorStale = (): void => {
    floorPic = null;
  };
  document.fonts?.addEventListener('loadingdone', floorStale);
  const moons = moonSpots(MAP);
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

  /** How far we can see each way from where we stand: worked out once a frame, used by everything that goes by sight. */
  function castRays(): void {
    for (let i = 0; i < RAYS; i++) rays[i] = rayDist(MAP, self.x, self.y, COS[i], SIN[i], SIGHT_R);
  }

  /** The outline of everything in sight, as a path on `c`. Light spills a little way into a wall, so its top is lit. */
  function sightPath(c: CanvasRenderingContext2D): void {
    for (let i = 0; i < RAYS; i++) {
      const d = Math.min(SIGHT_R, rays[i] + WALL_GLOW);
      if (i) c.lineTo(self.x + COS[i] * d, self.y + SIN[i] * d);
      else c.moveTo(self.x + COS[i] * d, self.y + SIN[i] * d);
    }
    c.closePath();
  }

  /** Set a canvas to draw in world units through the camera, `px` pixels to the CSS pixel. */
  function aim(c: CanvasRenderingContext2D, px: number): void {
    const k = px * view.scale;
    c.setTransform(k, 0, 0, k, px * (view.cw / 2 + view.sx) - view.x * k, px * (view.ch / 2 + view.sy) - view.y * k);
  }

  /** The floor of the house as a picture sharp enough for this screen. */
  function floor(dpr: number): HTMLCanvasElement {
    const want = Math.min(2, Math.sqrt(FLOOR_PIXELS / (MAP.w * MAP.h)), Math.ceil(view.want * dpr * 4) / 4);
    if (!floorPic || want > floorK || want < floorK * 0.5) {
      floorPic = housePicture(MAP, want);
      floorK = want;
    }
    return floorPic;
  }

  /** The walls of the house as a picture sharp enough for this screen, baked like the floor. */
  function walls(dpr: number): HTMLCanvasElement {
    const want = Math.min(2, Math.sqrt(WALL_PIXELS / (MAP.w * (MAP.h + WALL_H))), Math.ceil(view.want * dpr * 4) / 4);
    if (!wallPic || want > wallK || want < wallK * 0.5) {
      wallPic = wallPicture(MAP, want);
      wallK = want;
    }
    return wallPic;
  }

  /**
   * Name labels, baked once and blitted after: a stroked webfont glyph per label per frame is the
   * most expensive thing an old engine does — a TV software-paints every glyph path every frame —
   * so each word is rasterised once at the camera's current sharpness instead. The key carries the
   * colour and the sharpness quantised, so the cache is as small as the table is, and a camera
   * that zooms re-bakes only when it crosses a bucket.
   */
  const labelCache = new Map<string, { c: HTMLCanvasElement; base: number; kb: number }>();

  function bakeLabel(text: string, color: string, kb: number): { c: HTMLCanvasElement; base: number; kb: number } {
    // never smaller than 13 pixels on the screen, however far out the camera is (a TV shows the whole house)
    const fs = Math.max(12, 13 / view.scale); // world units, the size a label always was
    const font = `${fs.toFixed(1)}px "Patrick Hand", sans-serif`;
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    g.font = font;
    const w = g.measureText(text).width;
    const pad = 3; // world units: the stroke spills half its width, and a hair besides
    const base = pad + fs * 1.2; // room above the baseline for ascenders
    c.width = Math.max(1, Math.ceil((w + pad * 2) * kb));
    c.height = Math.max(1, Math.ceil((base + fs * 0.55 + pad) * kb));
    g.setTransform(kb, 0, 0, kb, 0, 0);
    g.font = font; // sizing the canvas cleared it
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.strokeText(text, (w + pad * 2) / 2, base);
    g.fillStyle = color;
    g.fillText(text, (w + pad * 2) / 2, base);
    return { c, base, kb };
  }

  function label(text: string, x: number, y: number, color: string, dpr: number): void {
    const k = dpr * view.scale; // device pixels per world unit, right now
    const key = `${text}|${color}|${Math.round(k * 8) / 8}`;
    let spr = labelCache.get(key);
    if (!spr) {
      spr = bakeLabel(text, color, k);
      if (labelCache.size > 120) labelCache.delete(labelCache.keys().next().value!);
      labelCache.set(key, spr);
    }
    // blitted at its baked device pixels: the baseline lands on y, the word centred on x
    ctx.drawImage(spr.c, x - spr.c.width / (2 * k), y - (spr.base * spr.kb) / k);
  }

  function draw(now: number, dt: number): void {
    const { cw, ch, scale } = view;
    const dpr = dynRes.dpr(cw, ch);
    const s = store.state!;
    /** The extra motion, for everyone who has not asked for less. */
    const lively = !reducedMotion();
    /** And less still when the machine had to step its picture down: the decoration goes, the rules and the walking do not. */
    const trim = !dynRes.slow();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, cw, ch);
    view.sx = view.sy = 0;
    if (shake > 0) {
      view.sx = (Math.random() - 0.5) * 14 * shake;
      view.sy = (Math.random() - 0.5) * 14 * shake;
      shake = Math.max(0, shake - dt * 3);
    }
    aim(ctx, dpr);
    const x0 = view.x - cw / 2 / scale - 20;
    const x1 = view.x + cw / 2 / scale + 20;
    const y0 = view.y - ch / 2 / scale - 20;
    const y1 = view.y + ch / 2 / scale + 20;
    const inView = (x: number, y: number, pad: number): boolean => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad;
    // how far into the round we are: the spikes go by it, here just as on the server
    const timeMs = roundMs;
    let pt = performance.now();
    phN++;
    const mark = (k: keyof typeof ph): void => {
      ph[k] += performance.now() - pt;
    };
    pt = performance.now();
    ctx.drawImage(floor(dpr), 0, 0, MAP.w, MAP.h);
    mark('floor');
    pt = performance.now();
    drawTraps(ctx, MAP, x0, y0, x1, y1, timeMs, now);
    mark('traps');
    pt = performance.now();
    const wp = walls(dpr);
    ctx.drawImage(wp, -WALL_MARGIN, -WALL_MARGIN, wp.width / wallK, wp.height / wallK);
    mark('walls');

    (PORTALS_ON ? MAP.portals : []).forEach((p, i) => {
      if (flares[i] > 0) flares[i] = Math.max(0, flares[i] - dt * 1.6);
      drawPortal(ctx, p.x, p.y, now, flares[i], i >> 1);
    });
    const open = escape() && s.round ? openCount() : 0;
    if (escape() && s.round) {
      s.round.tasks.forEach((spot, i) => {
        const t = MAP.tasks[spot];
        const busy = bodies.some((b) => b.flags & F_WORK && Math.hypot(b.x - t.x, b.y - t.y) <= TASK_R + 4);
        drawTask(ctx, t.x, t.y, live.tasks[i] ?? 0, now, busy);
      });
      exitSpots.forEach((e, i) => drawExit(ctx, e.x, e.y, i < open, now));
    }
    MAP.pills.forEach((p, i) => {
      const there = ((live.pills >> i) & 1) === 1;
      if (there && lively && trim && inView(p.x, p.y, 40)) drawPillGlow(ctx, p.x, p.y, now, i);
      drawPill(ctx, p.x, p.y, now, there);
      // a pill that was there a frame ago and is not now was taken: it bursts
      if (!there && pillsWas >= 0 && (pillsWas >> i) & 1 && lively && trim) juice.burst(p.x, p.y);
    });
    pillsWas = live.pills;

    const me = bodies.find((b) => b.id === s.selfId);
    // a ghost sees the whole house: the dark is for the living
    const lit = self.ready && !!me && !(me.flags & F_GHOST);
    if (lit) litN++;
    if (lit) {
      pt = performance.now();
      castRays();
      mark('rays');
    }
    const sorted = bodies.filter((b) => !(b.flags & (F_PORTAL | F_OUT))).sort((a, b) => a.y - b.y);
    // our own side is always sent, wall or no wall: those out of sight are drawn over the dark, as markers
    const unseen = lit ? sorted.filter((b) => b.id !== s.selfId && !sees(MAP, self.x, self.y, b.x, b.y, SIGHT_R * 0.9)) : [];
    const shown = sorted.filter((b) => !unseen.includes(b));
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
    }
    timeWas = timeMs;
    juice.step(dt, now);

    // everybody but us throws a shadow away from our light
    if (lit) for (const b of shown) if (b.id !== s.selfId && !(b.flags & F_GHOST)) drawCastShadow(ctx, self.x, self.y, b.x, b.y, (b.flags & F_BEAST) !== 0);

    const body = (b: BodyView): void => {
      const beast = (b.flags & F_BEAST) !== 0;
      const wades = !beast && !(b.flags & F_GHOST) && kindAt(MAP, b.x, b.y) === T_GOO;
      const trail = juice.follow(b.id, b.x, b.y, b.facing, b.flags, now, wades, lively && trim && !(b.flags & F_GHOST));
      const color = colorOf(b.id);
      if (big !== 1) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(big, big);
        ctx.translate(-b.x, -b.y);
      }
      // at a boost or a dash: where they were a moment ago, fading
      if (lively && trim && b.flags & (F_BOOST | F_DASH)) {
        for (let k = 4; k >= 1; k--) {
          const was = trail.was[trail.was.length - 1 - k * 2];
          if (!was) continue;
          ctx.globalAlpha = 0.34 - k * 0.07;
          drawBody(ctx, was.x, was.y, color, was.facing, was.flags & ~(SCARE_MAX << F_SCARE_SHIFT), now);
        }
        ctx.globalAlpha = 1;
      }
      drawBody(ctx, b.x, b.y, color, b.facing, b.flags, now, lively && juice.moving(trail, now) ? trail.walk : -1);
      // the lamp we see by: a Cousin carries one, a Beast has her ears
      if (lit && b.id === s.selfId && !(b.flags & (F_BEAST | F_CONVERT))) drawLantern(ctx, b.x, b.y, b.facing, now);
      if (big !== 1) ctx.restore();
      if (b.id !== s.selfId) label(nameOf(b.id), b.x, b.y - 26 * big - (beast ? 14 * big : 0), '#f4ecd8', dpr);
    };
    pt = performance.now();
    shown.forEach(body);
    mark('bodies');

    // dust, drops and sparks: only what is in sight, or a Beast round the corner would give herself away
    pt = performance.now();
    ctx.save();
    if (lit) {
      ctx.beginPath();
      sightPath(ctx);
      ctx.clip();
    }
    juice.draw(ctx);
    ctx.restore();
    mark('juice');

    // the dark: we see by our own light, as far as our eyes reach and no further; the rest is moonlight
    if (lit) {
      const glows: Glow[] = [];
      MAP.pills.forEach((p, i) => (live.pills >> i) & 1 && inView(p.x, p.y, 60) && glows.push({ x: p.x, y: p.y, r: 54, rgb: '120,96,30', a: 0.9 }));
      exitSpots.forEach((e, i) => i < open && inView(e.x, e.y, 100) && glows.push({ x: e.x, y: e.y, r: 96, rgb: '40,150,100', a: 0.8 }));
      for (const m of moons) if (inView(m.x, m.y, 80)) glows.push({ x: m.x, y: m.y, r: 78, rgb: '70,95,160', a: 0.85 });
      // a Beast in sight is given away by her ears
      for (const b of shown) if (b.flags & F_BEAST && !(b.flags & F_CONVERT) && b.id !== s.selfId) glows.push({ x: b.x, y: b.y - 58, r: 74, rgb: '80,170,110', a: 0.7 });
      pt = performance.now();
      lamp(ctx, { cw, ch, dpr, aim, path: sightPath, x: self.x, y: self.y, r: SIGHT_R, look: me.flags & F_BEAST ? BEAST_LAMP : COUSIN_LAMP, glows, motes: lively && trim, warm: trim, small: trim ? 0.25 : 0.125, now });
      mark('lamp');
      aim(ctx, dpr);
      for (const b of unseen) {
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = colorOf(b.id);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (b.flags & F_BEAST) {
          ctx.moveTo(b.x, b.y - 9);
          ctx.lineTo(b.x + 9, b.y);
          ctx.lineTo(b.x, b.y + 9);
          ctx.lineTo(b.x - 9, b.y);
          ctx.closePath();
        } else ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        label(nameOf(b.id), b.x, b.y - 13, '#f4ecd8', dpr);
        ctx.globalAlpha = 1;
      }
    }

    // a Beast has just come into sight of us, a Cousin: an ! over our head
    const beastSeen = lit && sideOf(s.selfId) === 'c' && shown.some((b) => b.flags & F_BEAST && !(b.flags & F_CONVERT));
    if (beastSeen && !sawBeast) alertAt = now;
    sawBeast = beastSeen;
    const since = (now - alertAt) / ALERT_MS;
    if (lively && lit && since < 1) {
      const pop = 1 + (since < 0.15 ? 1 - since / 0.15 : 0) * 0.8 + Math.sin(since * 30) * 0.04;
      ctx.save();
      ctx.translate(self.x, self.y - 44);
      ctx.scale(pop, pop);
      ctx.globalAlpha = since > 0.75 ? (1 - since) * 4 : 1;
      ctx.font = '34px Chewy, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.strokeText('!', 0, 0);
      ctx.fillStyle = '#ff5d73';
      ctx.fillText('!', 0, 0);
      ctx.restore();
    }

    // what a Beast heard: rings that spread and fade
    for (let i = live.noises.length - 1; i >= 0; i--) {
      const n = live.noises[i];
      const t = (now - n.at) / NOISE_SHOW_MS;
      if (t >= 1) {
        live.noises.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(255,210,63,${0.9 * (1 - t)})`;
      ctx.lineWidth = 3;
      for (let k = 0; k < Math.min(3, n.k + 1); k++) {
        const r = 20 + ((now / 14 + k * 26) % 78);
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      const t = (now - f.at) / 1200;
      if (t >= 1) {
        floats.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = 1 - t;
      ctx.font = '22px Chewy, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.strokeText(f.text, f.x, f.y - t * 30);
      ctx.fillStyle = f.color ?? '#ff5d73';
      ctx.fillText(f.text, f.x, f.y - t * 30);
      ctx.globalAlpha = 1;
    }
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
    let kind = beast ? 'beast' : 'cousin';
    if (cd > 0) words = !mine ? `Hilder is loose in ${cd}` : beast ? `You are the Hilder Beast · loose in ${cd}` : `You are a Cousin · run! Hilder is loose in ${cd}`;
    else if (performance.now() < newsUntil) {
      words = news;
      kind = newsKind;
    } else words = !mine ? '' : out ? 'You got out!' : ghost ? 'Ghost · roam and watch' : beast ? 'Hilder Beast' : 'Cousin';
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
      boostPad.classList.toggle('off', beast ? boostWait > 0 : energy < ENERGY_TO_START && !(own.flags & F_BOOST));
      let act = '';
      if (beast) act = 'DASH';
      else if (escape() && round && self.ready) {
        if (round.tasks.some((spot, i) => (live.tasks[i] ?? 0) < 100 && Math.hypot(MAP.tasks[spot].x - self.x, MAP.tasks[spot].y - self.y) <= TASK_R)) act = 'WORK';
      }
      actPad.hidden = !act;
      setText(actText, act);
      actFill.style.height = `${beast ? Math.round(100 * (1 - dashWait / DASH_COOLDOWN_MS)) : 100}%`;
      actPad.classList.toggle('off', beast && dashWait > 0);
    } else actPad.hidden = true;

    if (now - miniAt > 120) {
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
    const shown = Math.round(Math.min(1, dread + beat * 0.12 * dread) * 100);
    if (shown !== shownDread) {
      shownDread = shown;
      dreadEl.style.opacity = String(shown / 100);
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const rawMs = now - last;
    const dt = Math.min(0.1, rawMs / 1000);
    last = now;
    frameN++;
    const t0 = performance.now();
    dynRes.sample(rawMs);
    trace.feed(rawMs);
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch || !store.state) {
      jsMs += performance.now() - t0;
      return;
    }
    const dpr = dynRes.dpr(cw, ch);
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
    const td = performance.now();
    draw(now, dt);
    drawMs += performance.now() - td;
    labels(now);
    jsMs += performance.now() - t0;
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
