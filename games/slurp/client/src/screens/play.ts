/** A course being played: one canvas for the table, a few floating labels over it, one frame loop. */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { createMotes, decorated } from '@tggame/base/client/gl/motes';
import { createTrace } from '@tggame/base/client/trace';
import { lerp } from '@tggame/base/client/interp';
import { createSteer, type SteerView } from '@tggame/base/client/steer';
import { AIM_LEASH, EAT_INSET, EXTRAS, FLAG_GRAVITY, FLAG_SLOW, FLAG_TURBO, PRIZE, SPILL_PENALTY_MS, SWALLOW_MS, TIERS, speedFactor } from '../../../shared/src/constants';
import { canEat, massForRadius, massForTier, moveHole, stickPace, tiersEdible } from '../../../shared/src/sim';
import { CRUMBS, POWER_NAMES, TIER_NAMES, foodSprites, foodStale } from '../art';
import { buzz, sfx } from '../audio';
import { clockLeft, countdownLeft, guessEat, live, settleGuesses, type FoodView, type LiveEvent } from '../live';
import { noteAim, predictHole, type SentAim } from '../predict';
import { createGlRenderer } from '../gl/renderer';
import { drawMap } from '../minimap';
import { FLOAT_MS, SPARK_MS, SPILL_MS, mapWanted, mapWidth, type Float, type Scene, type SceneHole, type Spark } from '../scene';
import { isSeated, player, send, store } from '../store';
import type { Screen } from './index';

type HoleView = { id: string; x: number; y: number; r: number; flags: number };

/** The drawn hole jumps to the forecast when it is this far from it (a shove, a new table). */
const SNAP_UNITS = 160;
/** Aim is sent at most this often. */
const AIM_EVERY_MS = 33;
/** How much grass the camera shows beyond the table's edge, in world units. */
const EDGE_VIEW = 70;
/** The little map is drawn again this often. */
const MAP_EVERY_MS = 100;

export function playScreen(): Screen {
  // the GPU draws the table; a screen without one is told it cannot show the game
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;
  /** The little map of the whole table, over the corner. */
  const mapPic = h('canvas');
  const mapBox = h('div', { class: 'minimap', hidden: true }, mapPic);
  const clock = h('div', { class: 'clock' }, '');
  const left = h('div', { class: 'left' });
  const team = h('div', { class: 'team' });
  const nextIcon = h('canvas', { width: 60, height: 60 });
  const bar = h('i');
  const growText = h('span');
  const grow = h('div', { class: 'grow' }, growText, nextIcon, h('span', { class: 'bar' }, bar));
  const count = h('div', { class: 'count' });
  const watching = h('div', { class: 'watching' }, 'Watching. You get a hole on the next course.');
  // the power this hole is carrying, and the button that sets it off
  const use = h('button', { class: 'btn use', type: 'button', hidden: true });
  const effects = h('div', { class: 'effects' });
  const fire = (): void => {
    if (!use.hidden) send({ type: 'use' });
  };
  // pressed, not clicked: it must answer at once, and the press must not start steering the hole
  use.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    fire();
  });
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space' || ev.code === 'Enter') {
      ev.preventDefault();
      fire();
    }
  };
  window.addEventListener('keydown', onKey);
  const hud = h('div', { class: 'hud' }, team, clock, left, count, effects, grow, use, watching);
  const el = h('section', { class: 'screen play' }, renderer.canvas, mapBox, hud);
  const draw = guardDrawing(renderer, el);

  const input = createSteer(el, { leash: AIM_LEASH });
  const view: SteerView = { x: 0, y: 0, scale: 1, cw: 1, ch: 1 };
  /** Our own hole, moved here ahead of the server so it answers the finger at once. */
  const self = { x: 0, y: 0, ax: 0, ay: 0, r: 0, ready: false };
  const pulses = new Map<string, number>();
  const sparks: Spark[] = [];
  const floats: Float[] = [];
  const byTier: FoodView[][] = [...TIERS, ...EXTRAS].map(() => []);
  let holes: HoleView[] = [];
  let raf = 0;
  let last = performance.now();
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  /** The heartbeat the log catcher reads while the DEBUG switch is on: frames, pixels, step, line. */
  const trace = createTrace(() => ({ canvas: `${renderer.canvas.width}×${renderer.canvas.height} ${renderer.info()}`, tier: dynRes.tier() }));
  let lastAimAt = 0;
  /** The aims sent lately: the hole is carried forward through them from each snapshot. */
  const sentAims: SentAim[] = [];
  /** How far the drawn hole was from the forecast, smoothed, for the net graph. */
  let offBy = 0;
  /** How often the drawn hole had to be put where the forecast was, all at once: for the lag run. */
  let snaps = 0;
  let sentX = Infinity;
  let sentY = Infinity;
  let sentPace = 1;
  let edible = 0;
  let shownCount = -1;
  let shownSecond = -1;
  let shownIcon = -1;
  /** Until when the grow badge announces the food just unlocked, instead of the next one. */
  let unlockedUntil = 0;
  let unlockedName = '';
  let shownHeld = -1;
  let shownFlags = -1;
  let goTimer = 0;
  let camReady = false;
  let teamAt = 0;
  let mapAt = 0;
  const motes = createMotes(150);
  /** Crumbs of a piece of food, flung up where it went. */
  function crumbs(tier: number, x: number, y: number, n: number): void {
    if (!sc.lively) return;
    const two = CRUMBS[Math.min(tier, CRUMBS.length - 1)];
    for (const color of two) motes.burst(x, y, Math.ceil(n / 2), 60 + tier * 12, { kind: 'ink', color, vy: -50, fall: 260, life: 460, r0: 2.2 + tier * 0.35, r1: 1 });
  }
  /** The frame, as the drawing is handed it: one object, filled afresh each time. */
  const sc: Scene = { now: 0, view, dpr: 1, w: 0, h: 0, x0: 0, y0: 0, x1: 0, y1: 0, holes: [], byTier, me: null, sparks, floats, motes, lively: true };
  /** Which of the hands the names and words are written in have arrived: a late one means they are baked again. */
  const hands = (): string => ['Chewy', '"Patrick Hand"'].map((f) => (document.fonts?.check(`16px ${f}`) ? '1' : '0')).join('');
  let handsWere = hands();
  const fontsIn = (): void => {
    const got = hands();
    if (got === handsWere) return;
    handsWere = got;
    renderer.stale();
    // (the prize box in the HUD's next-food picture has a letter on it too)
    foodStale();
    shownIcon = -1;
  };
  document.fonts?.addEventListener('loadingdone', fontsIn);

  // ---- things that happen on the table

  const selfId = (): string => store.state?.selfId ?? '';
  const colorOf = (id: string): string => player(id)?.color ?? '#fff';

  /** Text is only touched when it changes: this runs every frame. */
  function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  function onEvent(e: LiveEvent): void {
    if (e.kind === 'power') {
      const mine = e.hole === selfId();
      pulses.set(e.hole, 1);
      sfx.power(mine);
      if (mine) buzz(50);
      const at = holes.find((o) => o.id === e.hole);
      if (at && sc.lively) motes.add(at.x, at.y, { kind: 'ring', color: colorOf(e.hole), life: 480, r0: at.r, r1: at.r * 2.1, alpha: 0.9 });
      if (at) floats.push({ x: at.x, y: at.y - at.r, at: performance.now(), text: POWER_NAMES[e.power] ?? '' });
    } else if (e.kind === 'eat' && e.food.tier >= TIERS.length) {
      // a prize box or a rotten fish
      pulses.set(e.hole, 1);
      if (e.hole !== selfId()) return;
      if (e.food.tier === PRIZE) {
        crumbs(e.food.tier, e.food.x, e.food.y, 16);
        if (sc.lively) motes.add(e.food.x, e.food.y, { kind: 'glow', color: '#ffd23f', life: 520, r0: 30, r1: 130, alpha: 0.8 });
        sfx.prize();
        buzz(30);
        floats.push({ x: e.food.x, y: e.food.y, at: performance.now(), text: 'Prize!' });
      } else {
        crumbs(e.food.tier, e.food.x, e.food.y, 10);
        sfx.yuck();
        buzz(120);
        floats.push({ x: e.food.x, y: e.food.y, at: performance.now(), text: 'Yuck! Slowed…' });
      }
    } else if (e.kind === 'eat') {
      const mine = e.hole === selfId();
      pulses.set(e.hole, 1);
      sfx.gulp(e.food.tier, mine);
      if (mine) buzz(e.food.tier >= 3 ? 25 : 8);
      crumbs(e.food.tier, e.food.x, e.food.y, 3 + e.food.tier * 2);
      const n = 2 + e.food.tier;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 60 + Math.random() * 110;
        sparks.push({ x: e.food.x, y: e.food.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: performance.now(), color: colorOf(e.hole) });
      }
    } else if (e.kind === 'spill') {
      crumbs(e.food.tier, e.food.x, e.food.y, 8);
      sfx.spill();
      floats.push({ x: e.food.x, y: e.food.y, at: performance.now(), text: `−${SPILL_PENALTY_MS / 1000}s` });
      clock.classList.remove('hit');
      void clock.offsetWidth;
      clock.classList.add('hit');
      if (e.by === selfId()) buzz(60);
    } else sfx.plop();
  }
  live.onEvent = onEvent;

  // ---- one frame

  function holesNow(now: number): HoleView[] {
    const br = live.buffer.bracket(now);
    if (!br) return [];
    return br.b.holes.map(([id, x, y, r, flags]) => {
      const a = br.a.holes.find((o) => o[0] === id);
      return a ? { id, x: lerp(a[1], x, br.alpha), y: lerp(a[2], y, br.alpha), r: lerp(a[3], r, br.alpha), flags } : { id, x, y, r, flags };
    });
  }

  function steer(now: number, dt: number): void {
    const id = selfId();
    const shown = holes.find((o) => o.id === id);
    const latest = live.buffer.latest?.holes.find((o) => o[0] === id);
    if (!shown || !latest || !live.w) {
      self.ready = false;
      return;
    }
    // where the server will have the hole once all we have sent has reached it
    const speed = speedFactor(latest[4]);
    const ahead = predictHole({ x: latest[1], y: latest[2] }, live.stampedAt, netClock.rtt, sentAims, now, live.w, live.h, speed);
    const off = Math.hypot(ahead.x - self.x, ahead.y - self.y);
    if (!self.ready || off > SNAP_UNITS) {
      if (self.ready) snaps += 1;
      self.x = ahead.x;
      self.y = ahead.y;
      if (!self.ready) {
        self.ax = self.x;
        self.ay = self.y;
        sentAims.length = 0;
      }
      self.ready = true;
    }
    self.r = shown.r;
    const aim = input.aim(self, view);
    self.ax = Math.min(live.w, Math.max(0, aim.x));
    self.ay = Math.min(live.h, Math.max(0, aim.y));
    // a gentle push on the stick goes gently; the mouse and the keys have all of the speed
    const push = input.push();
    const pace = push === null ? 1 : Math.round(stickPace(push) * 100) / 100;
    // slowed or boosted exactly as the server moves it, so the prediction stays true
    moveHole(self, live.w, live.h, dt, speed * pace);
    // the server has the last word: close on the forecast, which is its word carried forward
    const pull = Math.min(1, dt * 8);
    self.x += (ahead.x - self.x) * pull;
    self.y += (ahead.y - self.y) * pull;
    shown.x = self.x;
    shown.y = self.y;
    // a bite our hole has run right over goes down now, not a round trip from now
    if (live.cd === 0) {
      for (const f of live.foods.values()) {
        if (f.state !== 'on' || f.tier >= TIERS.length || !canEat(self.r, f.r)) continue;
        if (Math.hypot(f.x - self.x, f.y - self.y) <= self.r - f.r * EAT_INSET) guessEat(f, id, now);
      }
    }
    settleGuesses(now, 1.5 * netClock.rtt + 500);
    offBy += (off - offBy) * 0.05;
    if (netMeterShown()) {
      setNetExtra('hole', `off by ${offBy.toFixed(1)}`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
    }

    if (now - lastAimAt >= AIM_EVERY_MS && (Math.abs(self.ax - sentX) > 0.5 || Math.abs(self.ay - sentY) > 0.5 || pace !== sentPace)) {
      lastAimAt = now;
      sentX = self.ax;
      sentY = self.ay;
      sentPace = pace;
      const x = Math.round(sentX * 10) / 10;
      const y = Math.round(sentY * 10) / 10;
      send({ type: 'aim', x, y, pace });
      noteAim(sentAims, { at: now, x, y, pace });
    }
  }

  function aimCamera(dt: number): void {
    let scale: number;
    let x: number;
    let y: number;
    if (self.ready) {
      // the bigger the hole, the more of the table it gets to see
      scale = Math.sqrt(view.cw * view.ch) / (1.15 * (400 + 6 * self.r));
      x = self.x;
      y = self.y;
    } else {
      scale = Math.min(view.cw / (live.w + 80), view.ch / (live.h + 80));
      x = live.w / 2;
      y = live.h / 2;
    }
    if (!camReady) {
      view.scale = scale;
      camReady = true;
    } else view.scale += (scale - view.scale) * Math.min(1, dt * 2.5);
    // near an edge the camera stops short, so the screen shows table rather than grass
    const halfW = view.cw / 2 / view.scale;
    const halfH = view.ch / 2 / view.scale;
    view.x = live.w + 2 * EDGE_VIEW > 2 * halfW ? Math.min(live.w + EDGE_VIEW - halfW, Math.max(halfW - EDGE_VIEW, x)) : live.w / 2;
    view.y = live.h + 2 * EDGE_VIEW > 2 * halfH ? Math.min(live.h + EDGE_VIEW - halfH, Math.max(halfH - EDGE_VIEW, y)) : live.h / 2;
  }

  /**
   * This frame as plain facts, for whichever drawing draws it (`scene.ts`). Everything that
   * changes with a frame happens here and nowhere else: a pulse fades, food eases to where the
   * server has it, what has had its time is let go of. A renderer only draws what it is handed.
   */
  function scene(now: number, dt: number): Scene {
    const { cw, ch, scale } = view;
    sc.lively = decorated(dynRes.slow());
    motes.step(dt * 1000);
    sc.now = now;
    sc.dpr = dynRes.dpr(cw, ch);
    sc.w = live.w;
    sc.h = live.h;
    const x0 = (sc.x0 = view.x - cw / 2 / scale);
    const x1 = (sc.x1 = view.x + cw / 2 / scale);
    const y0 = (sc.y0 = view.y - ch / 2 / scale);
    const y1 = (sc.y1 = view.y + ch / 2 / scale);
    sc.me = self.ready ? self : null;
    const id = selfId();
    sc.holes = holes.map((o): SceneHole => {
      const p = pulses.get(o.id) ?? 0;
      if (p > 0) pulses.set(o.id, Math.max(0, p - dt * 4));
      return { id: o.id, x: o.x, y: o.y, r: o.r, flags: o.flags, color: colorOf(o.id), name: player(o.id)?.name ?? '', pulse: p, self: o.id === id };
    });

    // food, small under big, each easing to where the server has it
    for (const list of byTier) list.length = 0;
    const ease = Math.min(1, dt * 22);
    for (const f of live.foods.values()) {
      if (f.state === 'on') {
        f.x += (f.tx - f.x) * ease;
        f.y += (f.ty - f.y) * ease;
        if (f.nudge > 0) f.nudge = Math.max(0, f.nudge - dt * 2.5);
      } else if (now - f.at >= (f.state === 'eaten' ? SWALLOW_MS : SPILL_MS)) {
        live.foods.delete(f.id);
        continue;
      }
      if (f.x + f.r + 8 < x0 || f.x - f.r - 8 > x1 || f.y + f.r + 8 < y0 || f.y - f.r - 8 > y1) continue;
      byTier[f.tier].push(f);
    }
    for (let i = sparks.length - 1; i >= 0; i--) if (now - sparks[i].at >= SPARK_MS) sparks.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].at >= FLOAT_MS) floats.splice(i, 1);
    return sc;
  }

  /** The little map over the corner: shown only while the table does not fit the screen, and drawn a few times a second. */
  function miniMap(now: number): void {
    const want = mapWanted(sc);
    if (mapBox.hidden === want) mapBox.hidden = !want;
    if (!want || now - mapAt < MAP_EVERY_MS) return;
    mapAt = now;
    const mw = mapWidth(view.cw);
    const mh = (sc.h * mw) / sc.w;
    const k = Math.min(2, window.devicePixelRatio || 1);
    // (room for the frame's line, half of which is outside it)
    const pad = 2;
    const pw = Math.round((mw + pad * 2) * k);
    const ph = Math.round((mh + pad * 2) * k);
    if (mapPic.width !== pw || mapPic.height !== ph) {
      mapPic.width = pw;
      mapPic.height = ph;
      mapPic.style.width = `${mw + pad * 2}px`;
      mapPic.style.height = `${mh + pad * 2}px`;
    }
    const m = mapPic.getContext('2d')!;
    m.setTransform(k, 0, 0, k, 0, 0);
    m.clearRect(0, 0, mw + pad * 2, mh + pad * 2);
    drawMap(m, sc, pad, pad, mw, live.foods.values());
  }

  function labels(now: number): void {
    const s = store.state;
    if (!s) return;
    // countdown
    const c = Math.ceil(countdownLeft(now, netClock.rtt) / 1000);
    if (c !== shownCount) {
      if (c > 0) sfx.count();
      else if (shownCount > 0) sfx.go();
      count.replaceChildren(c > 0 ? h('span', null, c) : shownCount > 0 ? h('span', null, 'Slurp!') : '');
      clearTimeout(goTimer);
      if (c === 0) goTimer = window.setTimeout(() => count.replaceChildren(), 850);
      shownCount = c;
    }
    // clock
    const ms = clockLeft(now, netClock.rtt);
    const second = Math.ceil(ms / 1000);
    if (second !== shownSecond) {
      shownSecond = second;
      clock.textContent = `${Math.floor(second / 60)}:${String(second % 60).padStart(2, '0')}`;
      const low = second <= 10 && live.cd === 0;
      clock.classList.toggle('low', low);
      if (low && second > 0 && s.phase === 'play') sfx.tick();
    }
    setText(left, live.n === 1 ? 'Last one!' : `${live.n} to go`);

    // what our hole can eat, and how far off the next size is
    const tiers = s.course?.tiers ?? TIERS.length;
    grow.hidden = !self.ready;
    if (self.ready) {
      const can = Math.min(tiers, tiersEdible(self.r));
      if (can > edible && edible > 0) {
        sfx.grow();
        buzz(40);
        // said in the badge at the bottom of the screen, so nothing ever covers the table
        unlockedName = TIER_NAMES[can - 1];
        unlockedUntil = performance.now() + 2500;
        grow.classList.remove('bump');
        void grow.offsetWidth;
        grow.classList.add('bump');
      }
      edible = can;
      const done = can >= tiers;
      nextIcon.hidden = bar.parentElement!.hidden = done;
      const fresh = performance.now() < unlockedUntil;
      grow.classList.toggle('fresh', fresh);
      setText(growText, fresh ? `${unlockedName[0].toUpperCase()}${unlockedName.slice(1)} unlocked!` : done ? 'You can eat everything!' : 'Next');
      if (!done) {
        if (shownIcon !== can) {
          shownIcon = can;
          const ic = nextIcon.getContext('2d')!;
          ic.clearRect(0, 0, 60, 60);
          const sprite = foodSprites()[can];
          ic.drawImage(sprite.img, 0, 0, 60, 60);
        }
        const from = massForTier(can - 1);
        const share = (massForRadius(self.r) - from) / (massForTier(can) - from);
        bar.style.width = `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`;
      }
    }

    // the Use button and what is acting on our hole, from the newest snapshot
    const mine = live.buffer.latest?.holes.find((o) => o[0] === s.selfId);
    const held = s.phase === 'play' && mine ? mine[5] : 0;
    const flags = mine ? mine[4] : 0;
    if (held !== shownHeld) {
      shownHeld = held;
      use.hidden = held === 0;
      if (held) {
        use.replaceChildren(h('small', null, 'USE'), POWER_NAMES[held - 1]);
        use.classList.remove('bump');
        void use.offsetWidth;
        use.classList.add('bump');
      }
    }
    if (flags !== shownFlags) {
      shownFlags = flags;
      const chips: HTMLElement[] = [];
      if (flags & FLAG_SLOW) chips.push(h('span', { class: 'bad' }, '🤢 Slowed'));
      if (flags & FLAG_GRAVITY) chips.push(h('span', null, POWER_NAMES[0]));
      if (flags & FLAG_TURBO) chips.push(h('span', null, POWER_NAMES[1]));
      effects.replaceChildren(...chips);
    }

    if (now - teamAt > 250) {
      teamAt = now;
      team.replaceChildren(
        ...s.players
          .filter((p) => !p.spectator)
          .map((p) => h('span', { class: p.connected ? '' : 'away', style: `--c:${p.color}` }, h('i'), p.id === s.selfId ? 'You' : p.name, h('b', null, live.eaten.get(p.id) ?? 0))),
      );
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const rawMs = now - last;
    const dt = Math.min(0.1, rawMs / 1000);
    last = now;
    dynRes.sample(rawMs);
    trace.feed(rawMs);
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
    holes = holesNow(now);
    steer(now, dt);
    aimCamera(dt);
    draw(scene(now, dt));
    if (netMeterShown()) setNetExtra('draw', renderer.info());
    miniMap(now);
    labels(now);
  }
  raf = requestAnimationFrame(frame);

  // what the lag run reads (see scripts/lagcheck.mjs), when the page was asked for it
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).slurp = {
      get phase() {
        return store.state?.phase ?? '';
      },
      get riding() {
        return self.ready && store.state?.phase === 'play' && live.cd === 0;
      },
      get put() {
        return snaps;
      },
      get round() {
        return live.no;
      },
      get self() {
        return { x: self.x, y: self.y, r: self.r };
      },
      /** The nearest piece our hole can swallow. */
      get food() {
        let best: { x: number; y: number } | null = null;
        let bd = Infinity;
        for (const f of live.foods.values()) {
          if (f.state !== 'on' || f.tier >= TIERS.length || !canEat(self.r, f.r)) continue;
          const d = Math.hypot(f.x - self.x, f.y - self.y);
          if (d < bd) [bd, best] = [d, { x: f.x, y: f.y }];
        }
        return best;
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
      watching.textContent = player(store.state?.selfId)?.watcher ? 'Watching' : 'Watching. You get a hole on the next course.';
      teamAt = 0;
    },
    visible(on: boolean) {
      // a hidden tab is not a player: let go of the stick and the keys
      if (!on) input.release();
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
