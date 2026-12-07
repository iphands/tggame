/** A round being played: one canvas for the whole ring, a few floating labels over it, one frame loop. */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { lerp } from '@tggame/base/client/interp';
import { frameGuard } from '@tggame/base/client/frame';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { createTrace } from '@tggame/base/client/trace';
import { AIM_LEASH, ARENA, BODY_R, BUMPER_R, DASH_CD_MS, FLAG_FEATHER, FLAG_GREASE, FLAG_HEAVY, FLAG_OVER, KNOCKBACK_LABEL, PRINT_FADE_MS, PRINT_STEP_UNITS, PUFF_COOLDOWN_MS, PUFF_FADE_MS, PUFF_MIN_SPEED, RING_R, ROUNDS_TO_WIN } from '../../../shared/src/constants';
import { applyDash, bodyRadius, dashMult, stepBody } from '../../../shared/src/sim';
import { EARTH, POWER_NAMES, PAPER, SUN, drawArena, drawBody, drawBumper, drawPower, drawPrints, drawSelfRim, type Print, type Puff } from '../art';
import { buzz, sfx } from '../audio';
import { createInput, type AimView } from '../input';
import { makeOut, outFrame, type OutInstance } from '../outs';
import { countdownLeft, live, type LiveEvent } from '../live';
import { noteEvent, predictBody, type SentEvent } from '../predict';
import { isSeated, player, send, store } from '../store';
import { pips, type Screen } from './index';

type BodyView = { id: string; x: number; y: number; vx: number; vy: number; r: number; flags: number; fdx: number; fdy: number };
type Spark = { x: number; y: number; vx: number; vy: number; at: number; color: string };
type Float = { x: number; y: number; at: number; text: string };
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
  const canvas = h('canvas');
  const ctx = canvas.getContext('2d')!;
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
  const el = h('section', { class: 'screen play' }, canvas, hud);

  const input = createInput(el, { leash: AIM_LEASH });
  const view: AimView = { x: ARENA / 2, y: ARENA / 2, scale: 1, cw: 1, ch: 1 };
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
  const sentEvents: SentEvent[] = [];
  /** Clay memory: the footprints and dust every body leaves on the clay. */
  const prints: Print[] = [];
  const puffs: Puff[] = [];
  /** Per body: where it last printed, how far it has walked since, which foot is next, when it last puffed. */
  const strides = new Map<string, { x: number; y: number; acc: number; side: number; puffAt: number }>();
  let raf = 0;
  let last = performance.now();
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  /** The heartbeat the log catcher reads while the DEBUG switch is on: frames, pixels, step, line. */
  const trace = createTrace(() => ({ canvas: `${canvas.width}×${canvas.height}`, tier: dynRes.tier() }));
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
      const n = 3 + Math.round(k * 6);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 70 + Math.random() * 150 * (0.5 + k);
        sparks.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: performance.now(), color: colorOf(Math.random() < 0.5 ? e.a : e.b) });
      }
    } else if (e.kind === 'ko') {
      // the server picked which way this fall goes out, so every client draws the same one
      outs.push({ inst: makeOut(e.variant), x: e.x, y: e.y, dir: { x: e.x - ARENA / 2, y: e.y - ARENA / 2 }, at: performance.now(), color: colorOf(e.id), mine: mine(e.id) });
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
        s = { x, y, acc: 0, side: 1, puffAt: -1e9 };
        strides.set(o.id, s);
      }
      const sp = Math.hypot(mine ? self.vx : o.vx, mine ? self.vy : o.vy);
      if (sp > PUFF_MIN_SPEED && now - s.puffAt > PUFF_COOLDOWN_MS) {
        s.puffAt = now;
        puffs.push({ x: x - ux * 40, y: y - uy * 40 + 30, at: now, r: 8 + Math.random() * 8 });
      }
      s.acc += Math.hypot(x - s.x, y - s.y);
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

  function draw(now: number, dt: number): void {
    const { cw, ch, scale } = view;
    const dpr = dynRes.dpr(cw, ch);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = EARTH;
    ctx.fillRect(0, 0, cw, ch);
    // the camera jolts when something lands
    let shx = 0;
    let shy = 0;
    for (const o of outs) {
      const s = o.inst.shake(now - o.at);
      if (s) {
        shx += s.x;
        shy += s.y;
      }
    }
    ctx.translate(shx, shy);
    ctx.translate(cw / 2, ch / 2);
    ctx.scale(scale, scale);
    ctx.translate(-view.x, -view.y);
    const x0 = view.x - cw / 2 / scale;
    const x1 = view.x + cw / 2 / scale;
    const y0 = view.y - ch / 2 / scale;
    const y1 = view.y + ch / 2 / scale;
    drawArena(ctx, now, live.ringR || RING_R, x0, y0, x1, y1);
    // the clay remembers: prints under every body's feet, dust off a hard drive
    stampClay(now);
    drawPrints(ctx, prints, puffs, now);

    // the bumpers standing on the clay, each flashing when it fires
    for (const b of live.bumpers.values()) {
      const hitAt = bumperHits.get(b.id);
      let hitAge = -1;
      if (hitAt !== undefined) {
        if (now - hitAt > 320) bumperHits.delete(b.id);
        else hitAge = now - hitAt;
      }
      drawBumper(ctx, b.x, b.y, BUMPER_R, now, now - b.at, hitAge);
    }

    // power-ups, each easing to where the server has it
    const ease = Math.min(1, dt * 22);
    for (const p of live.powers.values()) {
      p.x += (p.tx - p.x) * ease;
      p.y += (p.ty - p.y) * ease;
      drawPower(ctx, p.kind, p.x, p.y, now, now - p.at);
    }

    // bodies: ours where the prediction has it, everyone else where the snapshots say.
    // Ours last, so a pile-up at the closing rim never buries the one you are.
    const id = selfId();
    const mine = self.ready ? bodies.find((o) => o.id === id) : undefined;
    for (const o of bodies) {
      if (o === mine) continue;
      const p = pulses.get(o.id) ?? 0;
      if (p > 0) pulses.set(o.id, Math.max(0, p - dt * 4));
      drawBody(ctx, o.x, o.y, o.r, colorOf(o.id), o.flags, o.fdx, o.fdy, now, p);
    }
    if (mine) {
      const p = pulses.get(id) ?? 0;
      if (p > 0) pulses.set(id, Math.max(0, p - dt * 4));
      drawBody(ctx, self.x, self.y, self.r, colorOf(id), selfFlags, lastAim.x - self.x, lastAim.y - self.y, now, p);
      drawSelfRim(ctx, self.x, self.y, self.r, now);
    }

    // the ones that went out: each plays its own two seconds, in the frame where it went out
    for (let i = outs.length - 1; i >= 0; i--) {
      const o = outs[i];
      const t = now - o.at;
      if (t > o.inst.dur + 250) {
        outs.splice(i, 1);
        continue;
      }
      o.inst.sound(t, o.mine);
      o.inst.draw(ctx, outFrame(o.x, o.y, o.dir, BODY_R), t, o.color);
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      const t = (now - s.at) / 380;
      if (t >= 1) {
        sparks.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(s.x + s.vx * t * 0.38, s.y + s.vy * t * 0.38, 3.2 * (1 - t) + 1, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#1f2440';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // everything below is drawn in screen pixels
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = (x: number): number => (x - view.x) * scale + cw / 2;
    const sy = (y: number): number => (y - view.y) * scale + ch / 2;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.font = "16px 'Patrick Hand', cursive";
    for (const o of bodies) {
      if (o.id === id && self.ready) continue;
      const px = sx(o.x);
      const py = sy(o.y);
      const name = player(o.id)?.name ?? '';
      const ty = py - o.r * scale - 9;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,246,232,.9)';
      ctx.strokeText(name, px, ty);
      ctx.fillStyle = '#1f2440';
      ctx.fillText(name, px, ty);
    }
    // and the small tag over your own body: the ring hides your name, so say it here instead
    if (self.ready && bodies.some((o) => o.id === id)) {
      const px = sx(self.x);
      const a = sy(self.y) - self.r * scale - 26;
      ctx.font = "bold 14px 'Patrick Hand', cursive";
      const w = ctx.measureText('YOU').width + 18;
      ctx.beginPath();
      ctx.roundRect(px - w / 2, a - 13, w, 20, 10);
      ctx.fillStyle = SUN;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#1f2440';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px - 4.5, a + 7);
      ctx.lineTo(px + 4.5, a + 7);
      ctx.lineTo(px, a + 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1f2440';
      ctx.textBaseline = 'middle';
      ctx.fillText('YOU', px, a - 3);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.font = "26px 'Chewy', cursive";
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      const t = (now - f.at) / 1100;
      if (t >= 1) {
        floats.splice(i, 1);
        continue;
      }
      const px = Math.min(cw - 30, Math.max(30, sx(f.x)));
      const py = Math.min(ch - 30, Math.max(60, sy(f.y))) - t * 40;
      ctx.globalAlpha = 1 - t * t;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#1f2440';
      ctx.strokeText(f.text, px, py);
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(f.text, px, py);
    }
    ctx.globalAlpha = 1;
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
    // the rule the host picked rides along, unless it is the plain one
    const kb = s.settings.knockback;
    const countText = s.phase !== 'play' ? '' : `${n === 1 ? 'Last one in the ring!' : `${n} in the ring`}${kb === 'classic' ? '' : ` · ${KNOCKBACK_LABEL[kb]}`}`;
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
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) return;
    const dpr = dynRes.dpr(cw, ch);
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
    draw(now, dt);
    labels(now);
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
      window.removeEventListener('keydown', onKey);
      clearTimeout(goTimer);
      input.destroy();
      if (live.onEvent === onEvent) live.onEvent = null;
    },
  };
}
