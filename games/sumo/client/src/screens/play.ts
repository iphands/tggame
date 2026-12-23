/** A round being played: one canvas for the whole ring, a few floating labels over it, one frame loop. */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { lerp } from '@tggame/base/client/interp';
import { frameGuard } from '@tggame/base/client/frame';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { createJolt, createMotes, decorated } from '@tggame/base/client/gl/motes';
import { createSteer, type SteerView } from '@tggame/base/client/steer';
import { createTrace } from '@tggame/base/client/trace';
import { AIM_LEASH, ARENA, BODY_R, DASH_CD_MS, DEFAULT_KNOCKBACK, FLAG_FEATHER, FLAG_GREASE, FLAG_HEAVY, FLAG_OVER, KNOCKBACK_LABEL, PRINT_FADE_MS, PRINT_STEP_UNITS, PUFF_COOLDOWN_MS, PUFF_FADE_MS, PUFF_MIN_SPEED, RING_R, ROUNDS_TO_WIN } from '../../../shared/src/constants';
import { applyDash, bodyRadius, dashMult, stepBody } from '../../../shared/src/sim';
import { PAPER, POWER_NAMES, SUN, type Print, type Puff } from '../art';
import { crowd } from '../hall';
import { buzz, sfx } from '../audio';
import { makeOut, outFrame, type OutInstance } from '../outs';
import { countdownLeft, live, type LiveEvent } from '../live';
import { noteEvent, predictBody, type SentEvent } from '../predict';
import { createGlRenderer } from '../gl/renderer';
import { FLOAT_MS, SPARK_MS, type Float, type Scene, type SceneBody, type SceneBumper, type SceneOut, type ScenePower, type Spark } from '../scene';
import { isSeated, player, send, store } from '../store';
import { pips, type Screen } from './index';

type BodyView = { id: string; x: number; y: number; vx: number; vy: number; r: number; flags: number; fdx: number; fdy: number };
/** A body that went out, playing the sequence the server picked for it. */
type Out = { inst: OutInstance; x: number; y: number; dir: { x: number; y: number }; at: number; color: string; mine: boolean };

/** The drawn body jumps to the forecast when it is this far from it (a shove, a new round). */
const SNAP_UNITS = 160;
/** Aim is sent at most this often. */
const AIM_EVERY_MS = 33;
/** How much clay the camera shows beyond the ring's start, in world units. */
const EDGE_VIEW = 70;
/** The tiny note for a player who joined mid-match and is waiting for a seat at the next round. */
const NEXT_ROUND_WAITING = "You're up next — you get a body when the next round starts.";

export function playScreen(): Screen {
  // the GPU draws the ring; a screen without one is told it cannot show the game
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;
  const team = h('div', { class: 'team' });
  const roundLabel = h('div', { class: 'roundlabel' });
  const alive = h('div', { class: 'alive' });
  const count = h('div', { class: 'count' });
  const watching = h('div', { class: 'watching' }, NEXT_ROUND_WAITING);
  const effects = h('div', { class: 'effects' });
  // the dash: pressed, not clicked, so it answers at once — and the press must not steer the body
  const cdFill = h('i', { class: 'cdfill' });
  const dashBtn = h('button', { class: 'btn dash', type: 'button', hidden: true }, h('small', null, 'DASH'), cdFill);
  dashBtn.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    tryDash();
  });
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space' || ev.code === 'Enter') {
      ev.preventDefault();
      tryDash();
    }
  };
  window.addEventListener('keydown', onKey);
  const hud = h('div', { class: 'hud' }, team, roundLabel, alive, count, effects, dashBtn, watching);
  const el = h('section', { class: 'screen play' }, renderer.canvas, hud);
  const draw = guardDrawing(renderer, el);

  const input = createSteer(el, { leash: AIM_LEASH });
  const view: SteerView = { x: ARENA / 2, y: ARENA / 2, scale: 1, cw: 1, ch: 1 };
  /** Our own body, moved here ahead of the server so it answers the finger at once. */
  const self = { x: 0, y: 0, vx: 0, vy: 0, r: BODY_R, ready: false };
  const lastAim = { x: 0, y: 0 };
  let selfFlags = 0;
  let bodies: BodyView[] = [];
  const pulses = new Map<string, number>();
  /** When each bumper last fired, for its flash. */
  const bumperHits = new Map<number, number>();
  const sparks: Spark[] = [];
  const floats: Float[] = [];
  const outs: Out[] = [];
  const motes = createMotes(150);
  const jolt = createJolt();
  let lively = true;
  /** Flashes go off in the crowd: at anybody of it who is on the screen. */
  function flashes(n: number): void {
    if (!lively) return;
    const seats = (crowds[view.ch > view.cw ? 1 : 0] ??= crowd(view.ch > view.cw));
    for (let i = 0; i < n; i++) {
      const o = seats[Math.floor(Math.random() * seats.length)];
      motes.add(o.x, o.y - 14, { kind: 'glow', color: '#fff7e0', life: 160 + Math.random() * 700, r0: 6, r1: 52 + Math.random() * 40, alpha: 0.95 });
    }
  }
  const crowds: (ReturnType<typeof crowd> | undefined)[] = [undefined, undefined];
  const sentEvents: SentEvent[] = [];
  /** Clay memory: the footprints and dust every body leaves on the clay. */
  const prints: Print[] = [];
  const puffs: Puff[] = [];
  /** Per body: where it last printed, how far it has walked since, which foot is next, when it last puffed. */
  const strides = new Map<string, { x: number; y: number; acc: number; all: number; rock: number; side: number; puffAt: number }>();
  let raf = 0;
  let last = performance.now();
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  /** The heartbeat the log catcher reads while the DEBUG switch is on: frames, pixels, step, line. */
  const trace = createTrace(() => ({ canvas: `${renderer.canvas.width}×${renderer.canvas.height} ${renderer.info()}`, tier: dynRes.tier() }));
  /** Which of the hands the names and words are written in have arrived: a late one means they are baked again. */
  const hands = (): string => ['Chewy', '"Patrick Hand"'].map((f) => (document.fonts?.check(`16px ${f}`) ? '1' : '0')).join('');
  let handsWere = hands();
  const fontsIn = (): void => {
    const got = hands();
    if (got === handsWere) return;
    handsWere = got;
    renderer.stale();
  };
  document.fonts?.addEventListener('loadingdone', fontsIn);
  let lastAimAt = 0;
  let sentX = Infinity;
  let sentY = Infinity;
  /** Local guess at when our dash is ready again: only guards a double press before the server's word arrives. */
  let dashReadyAt = 0;
  /** Times the drawn body had to be put right, for the net graph. */
  let corrections = 0;
  let offBy = 0;
  let shownCount = -1;
  let shownFlags = -1;
  let goTimer = 0;
  let teamAt = 0;

  // ---- things that happen on the ring

  const selfId = (): string => store.state?.selfId ?? '';
  const colorOf = (id: string): string => player(id)?.color ?? '#fff';

  function onEvent(e: LiveEvent): void {
    const mine = (id: string): boolean => id === selfId();
    if (e.kind === 'hit') {
      const k = Math.min(1, e.speed / 900);
      pulses.set(e.a, 1);
      pulses.set(e.b, 1);
      sfx.thud(e.speed, mine(e.a) || mine(e.b));
      if (mine(e.a) || mine(e.b)) buzz(Math.round(15 + k * 60));
      if (lively) {
        motes.burst(e.x, e.y - 24, 3 + Math.round(k * 9), 120 + k * 190, { kind: 'ink', color: '#cdefff', vy: -80, fall: 520, life: 520, r0: 4.2, r1: 2 });
        if (k > 0.35) motes.add(e.x, e.y, { kind: 'ring', color: '#ffffff', life: 300, r0: 16, r1: 60 + k * 90, alpha: 0.85 });
        if (k > 0.6) flashes(3);
      }
      if ((mine(e.a) || mine(e.b)) && k > 0.3) jolt.hit(performance.now(), 2 + k * 5, 220);
      const n = 3 + Math.round(k * 6);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 70 + Math.random() * 150 * (0.5 + k);
        sparks.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: performance.now(), color: colorOf(Math.random() < 0.5 ? e.a : e.b) });
      }
    } else if (e.kind === 'ko') {
      // the server picked which way this fall goes out, so every client draws the same one
      outs.push({ inst: makeOut(e.variant), x: e.x, y: e.y, dir: { x: e.x - ARENA / 2, y: e.y - ARENA / 2 }, at: performance.now(), color: colorOf(e.id), mine: mine(e.id) });
      flashes(16);
      sfx.ko(mine(e.id));
      if (mine(e.id)) {
        buzz(150);
        floats.push({ x: e.x, y: e.y, at: performance.now(), text: 'Out!' });
      }
    } else if (e.kind === 'dash') {
      // our own dash already sounded when the button went down
      if (!mine(e.id)) sfx.dash(false);
    } else if (e.kind === 'spawn') {
      sfx.spawn();
    } else if (e.kind === 'grab') {
      pulses.set(e.id, 1);
      sfx.grab(mine(e.id));
      if (mine(e.id)) {
        buzz(40);
        floats.push({ x: e.x, y: e.y, at: performance.now(), text: POWER_NAMES[e.power] ?? '' });
      }
    } else if (e.kind === 'bumperSpawn') {
      sfx.bumperUp();
    } else if (e.kind === 'bumperHit') {
      bumperHits.set(e.id, performance.now());
      const k = Math.min(1, e.speed / 900);
      sfx.bumper(e.speed, mine(e.body));
      if (mine(e.body)) buzz(Math.round(20 + k * 50));
      // sparks off the dome
      const n = 3 + Math.round(k * 5);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 90 + Math.random() * 140 * (0.5 + k);
        sparks.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: performance.now(), color: Math.random() < 0.5 ? SUN : PAPER });
      }
    }
  }
  live.onEvent = onEvent;

  // ---- one frame

  /** Where every body is drawn right now: between the two snapshots that bracket the render time. */
  function bodiesNow(now: number): BodyView[] {
    const br = live.buffer.bracket(now);
    if (!br) return [];
    return br.b.bodies.map((b) => {
      const a = br.a.bodies.find((o) => o[0] === b[0]);
      const r = bodyRadius(b[7]);
      return a
        ? { id: b[0], x: lerp(a[1], b[1], br.alpha), y: lerp(a[2], b[2], br.alpha), vx: lerp(a[3], b[3], br.alpha), vy: lerp(a[4], b[4], br.alpha), r, flags: b[7], fdx: b[5] - b[1], fdy: b[6] - b[2] }
        : { id: b[0], x: b[1], y: b[2], vx: b[3], vy: b[4], r, flags: b[7], fdx: b[5] - b[1], fdy: b[6] - b[2] };
    });
  }

  function steer(now: number, dt: number): void {
    const id = selfId();
    const shown = bodies.find((o) => o.id === id);
    const latest = live.buffer.latest?.bodies.find((o) => o[0] === id);
    if (!shown || !latest) {
      self.ready = false;
      return;
    }
    // where the server will have the body once all we have sent has reached it
    const ahead = predictBody({ x: latest[1], y: latest[2], vx: latest[3], vy: latest[4], flags: latest[7] }, live.stampedAt, netClock.rtt, sentEvents, now);
    const off = Math.hypot(ahead.x - self.x, ahead.y - self.y);
    if (!self.ready || off > SNAP_UNITS) {
      if (self.ready) corrections++; // the server had us somewhere else
      self.x = ahead.x;
      self.y = ahead.y;
      self.vx = latest[3];
      self.vy = latest[4];
      if (!self.ready) {
        self.ready = true;
        sentEvents.length = 0;
        input.reset();
      }
    }
    self.r = bodyRadius(latest[7]);
    selfFlags = latest[7];
    const aim = input.aim(self, view);
    lastAim.x = aim.x;
    lastAim.y = aim.y;
    // moved exactly as the server moves us, so the prediction stays true
    const m = { x: self.x, y: self.y, vx: self.vx, vy: self.vy, ax: aim.x, ay: aim.y };
    stepBody(m, selfFlags, dt);
    self.x = m.x;
    self.y = m.y;
    self.vx = m.vx;
    self.vy = m.vy;
    // the server has the last word: close on the forecast, which is its word carried forward
    const pull = Math.min(1, dt * 8);
    self.x += (ahead.x - self.x) * pull;
    self.y += (ahead.y - self.y) * pull;
    shown.x = self.x;
    shown.y = self.y;
    offBy += (off - offBy) * 0.05;
    if (netMeterShown()) {
      setNetExtra('body', `off by ${offBy.toFixed(1)}`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
    }

    if (now - lastAimAt >= AIM_EVERY_MS && (Math.abs(aim.x - sentX) > 0.5 || Math.abs(aim.y - sentY) > 0.5)) {
      lastAimAt = now;
      sentX = aim.x;
      sentY = aim.y;
      const x = Math.round(aim.x * 10) / 10;
      const y = Math.round(aim.y * 10) / 10;
      send({ type: 'aim', x, y });
      noteEvent(sentEvents, { at: now, x, y, dash: false });
    }
  }

  /** Lunge towards wherever we are steering. */
  function tryDash(): void {
    if (store.state?.phase !== 'play' || !self.ready) return;
    const now = performance.now();
    if (now < dashReadyAt) return;
    const latest = live.buffer.latest?.bodies.find((o) => o[0] === selfId());
    if (latest && latest[8] !== 1) return; // the server says we are still cooling down
    const m = { x: self.x, y: self.y, vx: self.vx, vy: self.vy, ax: lastAim.x, ay: lastAim.y };
    if (!applyDash(m, dashMult(latest ? latest[7] : 0))) return; // nowhere to go
    self.vx = m.vx;
    self.vy = m.vy;
    send({ type: 'dash' });
    noteEvent(sentEvents, { at: now, x: lastAim.x, y: lastAim.y, dash: true });
    dashReadyAt = now + DASH_CD_MS;
    sfx.dash(true);
    buzz(30);
  }

  /** Clay memory: a print under each body's drawn feet every stride, and dust when it drives hard. */
  function stampClay(now: number): void {
    const here = new Set(bodies.map((o) => o.id));
    for (const key of strides.keys()) if (!here.has(key)) strides.delete(key);
    const id = selfId();
    for (const o of bodies) {
      const mine = o.id === id && self.ready;
      const x = mine ? self.x : o.x;
      const y = mine ? self.y : o.y;
      const fx = mine ? lastAim.x - self.x : o.fdx;
      const fy = mine ? lastAim.y - self.y : o.fdy;
      const d = Math.hypot(fx, fy) || 1;
      const ux = fx / d;
      const uy = fy / d;
      let s = strides.get(o.id);
      if (!s) {
        s = { x, y, acc: 0, all: 0, rock: 0, side: 1, puffAt: -1e9 };
        strides.set(o.id, s);
      }
      const sp = Math.hypot(mine ? self.vx : o.vx, mine ? self.vy : o.vy);
      if (sp > PUFF_MIN_SPEED && now - s.puffAt > PUFF_COOLDOWN_MS) {
        s.puffAt = now;
        puffs.push({ x: x - ux * 40, y: y - uy * 40 + 30, at: now, r: 8 + Math.random() * 8 });
      }
      const went = Math.min(60, Math.hypot(x - s.x, y - s.y));
      s.acc += went;
      s.all += went;
      // one rock to each side for every two prints, and none standing still
      const rock = lively ? Math.sin((s.all / PRINT_STEP_UNITS) * Math.PI) * 0.1 * Math.min(1, sp / 160) : 0;
      s.rock += (rock - s.rock) * 0.35;
      s.x = x;
      s.y = y;
      if (s.acc < PRINT_STEP_UNITS) continue;
      s.acc -= PRINT_STEP_UNITS;
      s.side = -s.side;
      // the two feet straddle the heading, a step behind it
      prints.push({ x: x - ux * 20 - uy * s.side * 18, y: y - uy * 20 + ux * s.side * 18, at: now });
    }
    for (let i = prints.length - 1; i >= 0; i--) if (now - prints[i].at > PRINT_FADE_MS) prints.splice(i, 1);
    for (let i = puffs.length - 1; i >= 0; i--) if (now - puffs[i].at > PUFF_FADE_MS) puffs.splice(i, 1);
    if (prints.length > 240) prints.splice(0, prints.length - 240);
    if (puffs.length > 80) puffs.splice(0, puffs.length - 80);
  }

  /**
   * This frame as plain facts, for the renderer to draw (`scene.ts`). Everything that
   * changes with a frame happens here and nowhere else: footprints are pressed, a flash fades, a
   * power-up eases to where the server has it, a fall makes its noise, and what has had its time
   * is let go of. A renderer only draws what it is handed.
   */
  function scene(now: number, dt: number): Scene {
    const { cw, ch } = view;
    lively = decorated(dynRes.slow());
    motes.step(dt * 1000);
    const shaken = jolt.at(now);
    // the camera jolts when something lands
    let shx = shaken.x;
    let shy = shaken.y;
    for (const o of outs) {
      const s = o.inst.shake(now - o.at);
      if (s) {
        shx += s.x;
        shy += s.y;
      }
    }
    // the clay remembers: prints under every body's feet, dust off a hard drive
    stampClay(now);

    // the bumpers standing on the clay, each flashing when it fires
    const bumpers: SceneBumper[] = [];
    for (const b of live.bumpers.values()) {
      const hitAt = bumperHits.get(b.id);
      let hitAge = -1;
      if (hitAt !== undefined) {
        if (now - hitAt > 320) bumperHits.delete(b.id);
        else hitAge = now - hitAt;
      }
      bumpers.push({ x: b.x, y: b.y, age: now - b.at, hitAge });
    }

    // power-ups, each easing to where the server has it
    const ease = Math.min(1, dt * 22);
    const powers: ScenePower[] = [];
    for (const p of live.powers.values()) {
      p.x += (p.tx - p.x) * ease;
      p.y += (p.ty - p.y) * ease;
      powers.push({ kind: p.kind, x: p.x, y: p.y, age: now - p.at });
    }

    // bodies: ours where the prediction has it, everyone else where the snapshots say.
    // Ours last, so a pile-up at the closing rim never buries the one you are.
    const id = selfId();
    const mine = self.ready ? bodies.find((o) => o.id === id) : undefined;
    const shownBodies: SceneBody[] = [];
    const pulseOf = (who: string): number => {
      const p = pulses.get(who) ?? 0;
      if (p > 0) pulses.set(who, Math.max(0, p - dt * 4));
      return p;
    };
    /** The little signs of life: a rocking walk, and a blink every few seconds, each at its own time. */
    const living = (who: string): { rock: number; blink: boolean } => ({ rock: strides.get(who)?.rock ?? 0, blink: (now + who.charCodeAt(who.length - 1) * 731) % 3700 < 130 });
    for (const o of bodies) {
      if (o === mine) continue;
      shownBodies.push({ x: o.x, y: o.y, r: o.r, color: colorOf(o.id), flags: o.flags, fdx: o.fdx, fdy: o.fdy, pulse: pulseOf(o.id), self: false, name: player(o.id)?.name ?? '', ...living(o.id) });
    }
    if (mine) shownBodies.push({ x: self.x, y: self.y, r: self.r, color: colorOf(id), flags: selfFlags, fdx: lastAim.x - self.x, fdy: lastAim.y - self.y, pulse: pulseOf(id), self: true, name: '', ...living(id) });

    // the ones that went out: each plays its own two seconds, in the frame where it went out
    const falling: SceneOut[] = [];
    for (let i = outs.length - 1; i >= 0; i--) {
      const o = outs[i];
      const t = now - o.at;
      if (t > o.inst.dur + 250) {
        outs.splice(i, 1);
        continue;
      }
      o.inst.sound(t, o.mine);
      falling.push({ inst: o.inst, frame: outFrame(o.x, o.y, o.dir, BODY_R), t, color: o.color });
    }
    for (let i = sparks.length - 1; i >= 0; i--) if (now - sparks[i].at >= SPARK_MS) sparks.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].at >= FLOAT_MS) floats.splice(i, 1);

    return { now, view, dpr: dynRes.dpr(cw, ch), shx, shy, ringR: live.ringR || RING_R, prints, puffs, bumpers, powers, bodies: shownBodies, outs: falling, sparks, floats, motes, lively };
  }

  function labels(now: number): void {
    const s = store.state;
    if (!s) return;
    // the countdown into the round
    const c = Math.ceil(countdownLeft(now, netClock.rtt) / 1000);
    if (c !== shownCount) {
      if (c > 0) sfx.count();
      else if (shownCount > 0) sfx.go();
      count.replaceChildren(c > 0 ? h('span', null, c) : shownCount > 0 ? h('span', null, 'Shove!') : '');
      clearTimeout(goTimer);
      if (c === 0) goTimer = window.setTimeout(() => count.replaceChildren(), 850);
      shownCount = c;
    }
    const roundText = `Round ${s.round} · first to ${ROUNDS_TO_WIN}`;
    if (roundLabel.textContent !== roundText) roundLabel.textContent = roundText;
    // who is in it, and who has won what so far; whoever is waiting for a seat rides along as a tiny chip
    if (now - teamAt > 250) {
      teamAt = now;
      const waiting = s.players.filter((p) => p.spectator && !p.watcher).length;
      team.replaceChildren(
        ...s.players
          .filter((p) => !p.spectator)
          .map((p) => h('span', { class: p.connected ? '' : 'away', style: `--c:${p.color}` }, h('i'), p.id === s.selfId ? 'You' : p.name, h('b', null, pips(p.wins, ROUNDS_TO_WIN)))),
        ...(waiting > 0 ? [h('span', { class: 'waiting' }, `+${waiting} waiting`)] : []),
      );
    }
    const n = live.buffer.latest?.bodies.length ?? 0;
    // the rule the host picked rides along, unless it is the usual one
    const kb = s.settings.knockback;
    const countText = s.phase !== 'play' ? '' : `${n === 1 ? 'Last one in the ring!' : `${n} in the ring`}${kb === DEFAULT_KNOCKBACK ? '' : ` · ${KNOCKBACK_LABEL[kb]}`}`;
    if (alive.textContent !== countText) alive.textContent = countText;

    // the dash button and its cooldown
    const seated = isSeated();
    dashBtn.hidden = !seated || s.phase !== 'play';
    if (!dashBtn.hidden) {
      const latest = live.buffer.latest?.bodies.find((o) => o[0] === s.selfId);
      const cooling = now < dashReadyAt || (latest ? latest[8] !== 1 : false);
      dashBtn.classList.toggle('cooling', cooling);
      cdFill.style.width = `${Math.round(Math.max(0, Math.min(1, (dashReadyAt - now) / DASH_CD_MS)) * 100)}%`;
    }

    // what we are carrying, from the newest snapshot
    const flags = live.buffer.latest?.bodies.find((o) => o[0] === s.selfId)?.[7] ?? 0;
    if (flags !== shownFlags) {
      shownFlags = flags;
      const chips: HTMLElement[] = [];
      if (flags & FLAG_HEAVY) chips.push(h('span', null, '🏋️ Heavy'));
      if (flags & FLAG_GREASE) chips.push(h('span', null, '🧈 Grease'));
      if (flags & FLAG_OVER) chips.push(h('span', null, '⚡ Overcharge'));
      if (flags & FLAG_FEATHER) chips.push(h('span', null, '🪶 Feather'));
      effects.replaceChildren(...chips);
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(guarded);
    const rawMs = now - last;
    const dt = Math.min(0.1, rawMs / 1000);
    last = now;
    dynRes.sample(rawMs);
    trace.feed(rawMs);
    const began = performance.now();
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) return;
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
    // the whole ring always fits: nobody is ever off the screen
    view.scale = Math.min(cw, ch) / (2 * (RING_R + EDGE_VIEW));
    bodies = bodiesNow(now);
    steer(now, dt);
    draw(scene(now, dt));
    if (netMeterShown()) setNetExtra('draw', renderer.info());
    labels(now);
    // how long all of that took us: the heartbeat sets it beside the gap between frames, and the rest is the browser's
    trace.work(performance.now() - began);
  }
  const guarded = frameGuard(frame);
  raf = requestAnimationFrame(guarded);

  // what the lag run reads (see scripts/lagcheck.mjs), when the page was asked for it
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).shove = {
      get phase() {
        return store.state?.phase ?? '';
      },
      get riding() {
        return self.ready && store.state?.phase === 'play';
      },
      get put() {
        return corrections;
      },
      get round() {
        return store.state?.round ?? 0;
      },
      get ringR() {
        return live.ringR;
      },
      get self() {
        return { x: self.x, y: self.y };
      },
      get foes() {
        const id = store.state?.selfId;
        return (live.buffer.latest?.bodies ?? []).filter((b) => b[0] !== id).map((b) => ({ id: b[0], x: b[1], y: b[2] }));
      },
      net: {
        get offBy() {
          return offBy;
        },
        get delay() {
          return live.buffer.delayMs;
        },
        get underruns() {
          return live.buffer.underruns;
        },
      },
    };
  }

  return {
    el,
    update() {
      watching.hidden = isSeated();
      watching.textContent = player(store.state?.selfId)?.watcher ? 'Watching' : NEXT_ROUND_WAITING;
      teamAt = 0;
    },
    visible(on: boolean) {
      // a hidden tab is not a player: let go of the keys, and start again from the body
      if (on) input.reset();
      else input.release();
    },
    destroy() {
      cancelAnimationFrame(raf);
      trace.stop();
      document.fonts?.removeEventListener('loadingdone', fontsIn);
      window.removeEventListener('keydown', onKey);
      clearTimeout(goTimer);
      input.destroy();
      if (live.onEvent === onEvent) live.onEvent = null;
    },
  };
}
