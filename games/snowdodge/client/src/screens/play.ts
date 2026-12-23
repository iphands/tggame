/**
 * A round being played: one canvas for the whole court, a few labels and buttons over it, one
 * frame loop.
 *
 * Three clocks are drawn by. Our own kid is drawn where the predictor has it, a little ahead of
 * the server (`predict.ts`); everybody else between two snapshots, a little behind it
 * (`live.buffer`). A snowball is drawn by the clock that makes it fair to whoever it threatens:
 *
 * - one coming at our side, while we are on the court: at our own (predicted) moment, the very
 *   one our body is judged at, so the shadow we get out from under is the one the server sees;
 * - one we threw: from our moment when it leaves the hand, slowed a touch so it comes down when
 *   the others are drawn at its landing tick, so a hit or a miss is seen where it happened;
 * - any other (a teammate's, or everything on a screen that only watches): with the others.
 */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { lerp } from '@tggame/base/client/interp';
import { frameGuard } from '@tggame/base/client/frame';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { createMotes, createSteps, decorated } from '@tggame/base/client/gl/motes';
import { createTrace } from '@tggame/base/client/trace';
import { BODY_R, CATCH_R, CATCH_WAIT_MS, CHARGE_MS, COURT_W, DIVE_WAIT_MS, HALF_L, HEARTBEAT_MS, JAIL_D, JAIL_SCOOP_MS, RANGE, SCOOP_MS, TEAMS, TICK_MS, halfAt, sideOf } from '../../../shared/src/constants';
import { DID_CATCH, DID_DIVE, DID_SCOOP, DID_THROW, F_AWAY, F_BALL, F_CATCH, F_DIVE, F_JAIL, F_SCOOP, F_TEAM1, F_WIND, ballAt, type Cmd } from '../../../shared/src/sim';
import type { Fx } from '../../../shared/src/types';
import { PAPER, SUN, type Pose } from '../art';
import { buzz, sfx } from '../audio';
import { createInput } from '../input';
import { countdownLeft, edgeNow, live, ownThrow, pred, type BallView } from '../live';
import type { Did, Drawn } from '../predict';
import { createGlRenderer } from '../gl/renderer';
import { turn, unturn, type Float, type Rot, type Scene, type SceneBall, type SceneKid, type Splat } from '../scene';
import { isSeated, player, send, store } from '../store';
import { pips, type Screen } from './index';

type BodyView = { id: string; x: number; y: number; flags: number; facing: number };

/** The stick is sent at most this often while it only wanders; starting, stopping and turning sharply go at once. */
const SEND_EVERY_MS = 33;
const SHARP_TURN_DOT = 0.87;
const SEND_MAX_PER_S = 90;
/** Said again this often even when it has not changed, so a lost truth is put right (on the court: `HEARTBEAT_MS`). */
const RESEND_MS = 1000;
/** Room kept at the top of the screen for the bar, in CSS pixels. */
const TOP_ROOM = 92;
/** How far past the court the camera shows, in world units. */
const MARGIN = 24;
/** A kid flashes this long when hit, caught or freed. */
const FLASH_MS = 600;
/** The tiny note for a player who joined mid-match and is waiting for a seat at the next round. */
const NEXT_ROUND_WAITING = "You're up next — you'll be dealt onto a side when the next round starts.";

export function playScreen(): Screen {
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;

  const score = h('div', { class: 'score' });
  const sides = h('div', { class: 'sides' });
  const count = h('div', { class: 'count' });
  const hint = h('div', { class: 'hint' });
  const watching = h('div', { class: 'watching' }, NEXT_ROUND_WAITING);
  // the buttons: pressed, not clicked, so they answer at once, and a press must not start the stick
  const catchFill = h('i', { class: 'cdfill' });
  const catchBtn = h('button', { class: 'btn act catch', type: 'button', hidden: true }, h('small', null, 'CATCH'), catchFill);
  const diveFill = h('i', { class: 'cdfill' });
  const diveBtn = h('button', { class: 'btn act dive', type: 'button', hidden: true }, h('small', null, 'DIVE'), diveFill);
  const press = (btn: HTMLElement, fn: () => void): void =>
    btn.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      fn();
    });
  press(catchBtn, () => act({ k: 'catch' }));
  press(diveBtn, () => act({ k: 'dive' }));
  const buttons = h('div', { class: 'acts' }, catchBtn, diveBtn);
  const hud = h('div', { class: 'hud' }, score, sides, count, hint, buttons, watching);
  const el = h('section', { class: 'screen play' }, renderer.canvas, hud);
  const draw = guardDrawing(renderer, el);

  const view: Scene['view'] = { cw: 1, ch: 1, scale: 1, rot: 0, dy: 0 };
  let bodies: BodyView[] = [];
  /** Our own kid as the predictor has it this frame, or null with none of ours to steer. */
  let own: Drawn | null = null;
  /** The two clocks of this frame, in ticks: ours (ahead) and the others' (behind). */
  let ownTick = 0;
  let othersTick = 0;
  const flashes = new Map<string, number>();
  const splats: Splat[] = [];
  const motes = createMotes(170);
  const steps = createSteps();
  /** Which way the court lay when the motes were last placed: they are in view units, so a turn lets go of them. */
  let motesRot: Rot = 0;
  /** When each kid last took a step, and last breathed out. */
  const steppedAt = new Map<string, number>();
  const breathAt = new Map<string, number>();
  const floats: Float[] = [];
  /** Balls that came down on us while our arms were out: was the catch the server's too? (for the lag run) */
  const expectCatch = new Set<number>();
  const tally = live.tally;
  const sent = { x: 0, y: 0, at: 0 };
  const sentAt: number[] = [];
  let raf = 0;
  let last = performance.now();
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  const trace = createTrace(() => ({ canvas: `${renderer.canvas.width}×${renderer.canvas.height} ${renderer.info()}`, tier: dynRes.tier() }));
  const hands = (): string => ['Chewy', '"Patrick Hand"'].map((f) => (document.fonts?.check(`16px ${f}`) ? '1' : '0')).join('');
  let handsWere = hands();
  const fontsIn = (): void => {
    const got = hands();
    if (got === handsWere) return;
    handsWere = got;
    renderer.stale();
  };
  document.fonts?.addEventListener('loadingdone', fontsIn);
  let shownCount = -1;
  let goTimer = 0;
  let hudAt = 0;

  const selfId = (): string => store.state?.selfId ?? '';
  const myTeam = (): number => player(selfId())?.team ?? -1;
  const colorOf = (id: string): string => player(id)?.color ?? '#fff';
  const nameOf = (id: string): string => (id === selfId() ? 'You' : (player(id)?.name ?? ''));
  live.selfId = selfId();

  // ---- the screen and the world

  /** How the court is turned: your own side at the bottom of a tall screen, on the left of a wide one. */
  function rotFor(cw: number, ch: number): Rot {
    const team = own?.team ?? myTeam();
    const tall = ch > cw * 1.05;
    if (tall) return team === 1 ? 1 : 3;
    return team === 1 ? 2 : 0;
  }
  const toWorld = (sx: number, sy: number): { x: number; y: number } => unturn((sx - view.cw / 2) / view.scale, (sy - view.ch / 2 - view.dy) / view.scale, view.rot);
  const half = (): number => halfAt(own ? own.playMs : live.rt * TICK_MS);

  // ---- commands: each stamped for the tick our kid takes it on, and sent from the handler

  const input = createInput(el, {
    toWorld,
    turn: (dx, dy) => unturn(dx, dy, view.rot),
    throwsFrom: (x) => {
      const team = own?.team ?? myTeam();
      if (team < 0) return false;
      const far = Math.sign(x) === sideOf(1 - team);
      // from jail your own strip is beyond their court: a touch there steers
      return far && !(own?.jailed && Math.abs(x) > half());
    },
    canWind: () => !!own && own.ball,
    wind: () => act({ k: 'wind' }),
    throwAt: (x, y) => {
      if (own?.ball) act({ k: 'throw', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
    },
    dive: () => act({ k: 'dive' }),
    catchNow: () => act({ k: 'catch' }),
    moved: () => pushStick(performance.now()),
  });

  /** A command now: the stick first, if it has changed, so the server does them in the order they were made. */
  function act(cmd: Cmd): void {
    const now = performance.now();
    const edge = edgeNow(now);
    if (edge === null || !live.meSeen || store.status !== 'connected' || !own) return;
    pushStick(now, true);
    if (cmd.k === 'throw') tally.thrown++;
    send({ type: cmd.k, ...(cmd.k === 'throw' ? { x: cmd.x, y: cmd.y } : {}), ...pred.press(cmd, edge) } as Parameters<typeof send>[0]);
  }

  /** Send the stick if it has changed. Called from the handler of every key and finger, and once a frame. */
  function pushStick(now: number, force = false): void {
    const edge = edgeNow(now);
    if (edge === null || !live.meSeen || store.status !== 'connected') return;
    const s = input.stick();
    const x = Math.round(s.x * 100) / 100;
    const y = Math.round(s.y * 100) / 100;
    const changed = x !== sent.x || y !== sent.y;
    // on the court, said often whether it changed or not: the server waits for our word on every landing near us
    const every = own && !own.jailed && own.live ? HEARTBEAT_MS : RESEND_MS;
    if (!changed && !live.resend && now - sent.at < every) return;
    const rest = (x === 0 && y === 0) !== (sent.x === 0 && sent.y === 0);
    const sharp = changed && x * sent.x + y * sent.y < SHARP_TURN_DOT * Math.hypot(x, y) * Math.hypot(sent.x, sent.y);
    if (!(force || rest || sharp || live.resend || now - sent.at >= SEND_EVERY_MS)) return;
    if (!changed && force && !live.resend) return;
    while (sentAt.length && sentAt[0] <= now - 1000) sentAt.shift();
    if (sentAt.length >= SEND_MAX_PER_S) return;
    sentAt.push(now);
    live.resend = false;
    Object.assign(sent, { x, y, at: now });
    send({ type: 'in', x, y, ...pred.press({ k: 'in', x, y }, edge) });
  }

  // ---- what our own kid did, the moment it is predicted

  live.onDid = (d: Did): void => {
    if (d.did & DID_THROW && d.flight && own) {
      // slowed by how far ahead of the others we are drawn, so it lands when they are seen at its landing
      const stretch = Math.max(0, (ownTick - othersTick) * TICK_MS);
      ownThrow(d.flight, d.seq, own.team, stretch);
      sfx.throw(true);
      buzz(20);
    }
    if (d.did & DID_SCOOP) sfx.scoop();
    if (d.did & DID_DIVE) {
      sfx.dive(true);
      buzz(25);
    }
    if (d.did & DID_CATCH) sfx.reach();
  };

  // ---- things the server says happened

  function onEvent(e: Fx): void {
    const me = selfId();
    const now = performance.now();
    const at = (id: string): { x: number; y: number } => {
      const b = live.buffer.latest?.bodies.find((o) => o[0] === id);
      return b ? { x: b[1], y: b[2] } : { x: 0, y: 0 };
    };
    if (e[0] === 'b') {
      if (e[2] !== me) sfx.throw(false);
    } else if (e[0] === 'h') {
      const [, ball, victim, freed] = e;
      flashes.set(victim, now);
      const p = at(victim);
      if (victim === me) {
        tally.hitsOnUs++;
        if (expectCatch.delete(ball)) tally.missedCatch++;
        floats.push({ x: p.x, y: p.y, at: now, text: 'Hit! To jail…', color: '#ff8a8a' });
        buzz(160);
      } else floats.push({ x: p.x, y: p.y, at: now, text: `${nameOf(victim)} is out!`, color: SUN });
      sfx.hit(victim === me);
      if (freed) {
        flashes.set(freed, now);
        const q = at(freed);
        floats.push({ x: q.x, y: q.y, at: now + 150, text: freed === me ? "You're free!" : `${nameOf(freed)} is free!`, color: PAPER });
        sfx.free(freed === me);
      }
    } else if (e[0] === 'c') {
      const [, ball, catcher, thrower, freed] = e;
      flashes.set(catcher, now);
      if (catcher === me) {
        tally.caught++;
        expectCatch.delete(ball);
        buzz(60);
      }
      const p = at(catcher);
      floats.push({ x: p.x, y: p.y, at: now, text: catcher === me ? 'Caught it!' : `${nameOf(catcher)} caught it!`, color: SUN });
      sfx.caught(catcher === me || thrower === me);
      if (thrower) flashes.set(thrower, now);
      if (freed) {
        flashes.set(freed, now);
        sfx.free(freed === me);
      }
    }
  }
  live.onEvent = onEvent;

  // ---- one frame

  /** Where everybody else is drawn: between the two snapshots that bracket the render time. Also the others' clock. */
  function bodiesNow(now: number): BodyView[] {
    const br = live.buffer.bracket(now);
    if (!br) return [];
    othersTick = lerp(br.a.simTimeMs, br.b.simTimeMs, br.alpha) / TICK_MS;
    return br.b.bodies.map(([id, x, y, flags, facing]) => {
      const a = br.a.bodies.find((o) => o[0] === id);
      // a big jump is a trip to jail or back: do not smear it across the court
      const near = a && Math.abs(a[1] - x) < 6 * BODY_R && Math.abs(a[2] - y) < 6 * BODY_R;
      return near ? { id, x: lerp(a[1], x, br.alpha), y: lerp(a[2], y, br.alpha), flags, facing: facing / 100 } : { id, x, y, flags, facing: facing / 100 };
    });
  }

  /** Our own kid, where the predictor has it. */
  function steer(now: number): void {
    const edge = edgeNow(now);
    if (edge === null || !live.meSeen) {
      own = null;
      return;
    }
    pushStick(now);
    own = pred.advance(edge, now);
    if (!own) return;
    ownTick = own.tick;
    if (!own.ball) input.dropAim();
    if (netMeterShown()) {
      const n = pred.net;
      setNetExtra('body', `lead ${pred.leadMs.toFixed(0)} ms · late ${pred.late}× · put right ${n.corrections}× (last ${n.last.toFixed(1)}, worst ${n.worst.toFixed(1)}, cut ${n.cuts}×)`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
      setNetExtra('catch', `caught ${tally.caught} · in time but hit ${tally.missedCatch}`);
    }
  }

  const poseOf = (flags: number): Pose =>
    flags & F_CATCH ? 'catch' : flags & F_DIVE ? 'dive' : flags & F_WIND ? 'wind' : flags & F_BALL ? 'hold' : 'run';

  /** The tick a ball is drawn at this frame (see the top of this file). */
  function ballTick(b: BallView, now: number): number {
    const me = selfId();
    if (b.owner === me && b.thrownAt > 0) {
      const flightMs = (b.t1 - b.t0) * TICK_MS;
      return b.t0 + Math.min(1.2, (now - b.thrownAt) / (flightMs + b.stretchMs)) * (b.t1 - b.t0);
    }
    if (own && !own.jailed && b.team !== own.team) return ownTick;
    return othersTick;
  }

  /**
   * This frame as plain facts, for the renderer to draw (`scene.ts`). Everything that changes with
   * a frame happens here: a ball comes down and splashes, a flash fades, what has had its time is
   * let go of.
   */
  function scene(now: number, dtMs: number): Scene {
    const rot = view.rot;
    const lively = decorated(dynRes.slow());
    if (rot !== motesRot) {
      motesRot = rot;
      motes.clear();
      steps.clear();
    }
    motes.step(dtMs);
    const me = selfId();
    const kids: SceneKid[] = [];
    const flashOf = (id: string): number => {
      const t = flashes.get(id);
      if (t === undefined) return 0;
      const k = 1 - (now - t) / FLASH_MS;
      if (k <= 0) flashes.delete(id);
      return Math.max(0, Math.min(1, k));
    };
    /** A kid's walk, and what it does to the snow and the air. */
    const life = (id: string, x: number, y: number, fx: number, fy: number, away: boolean): { stride: number; walk: number } => {
      const was = steps.walked(id);
      const gone = steps.went(id, x, y, 24);
      const stride = steps.walked(id);
      if (stride - was > 0.15) steppedAt.set(id, now);
      const walk = Math.max(0, 1 - (now - (steppedAt.get(id) ?? -1e9)) / 160);
      if (lively && gone) motes.burst(x - fx * 8, y - fy * 8 + 8, 2, 26, { vy: -14, fall: 90, life: 380, r0: 3.6, r1: 1, color: '#d3e4f7', alpha: 0.95 });
      if (lively && !away && now > (breathAt.get(id) ?? 0)) {
        // (the first one is some way off, so they do not all breathe as one)
        if (breathAt.has(id)) for (let i = 0; i < 3; i++) motes.add(x + fx * 17, y + fy * 17 - 5, { vx: fx * (16 + i * 7), vy: fy * (16 + i * 7) - 7, keep: 0.35, life: 700 + i * 130, r0: 2.5, r1: 7 + i * 2, color: '#e9f3ff', alpha: 0.42 });
        breathAt.set(id, now + 1700 + Math.random() * 1500);
      }
      return { stride, walk };
    };
    for (const o of bodies) {
      if (o.id === me && own) continue;
      const p = turn(o.x, o.y, rot);
      const f = turn(Math.cos(o.facing), Math.sin(o.facing), rot);
      kids.push({
        x: p.x, y: p.y, fx: f.x, fy: f.y, pose: poseOf(o.flags), charge: 0.6, team: o.flags & F_TEAM1 ? 1 : 0, hat: colorOf(o.id), self: false, name: player(o.id)?.name ?? '',
        jailed: (o.flags & F_JAIL) !== 0, flash: flashOf(o.id), scoop: o.flags & F_SCOOP ? (now % SCOOP_MS) / SCOOP_MS : 0, empty: (o.flags & F_BALL) === 0, away: (o.flags & F_AWAY) !== 0,
        ...life(o.id, p.x, p.y, f.x, f.y, (o.flags & F_AWAY) !== 0),
      });
    }
    if (own) {
      const p = turn(own.x + own.errX, own.y + own.errY, rot);
      const f = turn(own.fx, own.fy, rot);
      kids.push({
        x: p.x, y: p.y, fx: f.x, fy: f.y, pose: poseOf(own.flags), charge: own.windMs > 0 ? own.windMs / CHARGE_MS : 0, team: own.team, hat: colorOf(me), self: true, name: '',
        jailed: own.jailed, flash: flashOf(me), scoop: own.scoopMs / (own.jailed ? JAIL_SCOOP_MS : SCOOP_MS), empty: !own.ball, away: false,
        ...life(me, p.x, p.y, f.x, f.y, false),
      });
    }

    // the snowballs: each on its own clock; one that has come down splashes, unless it was caught
    const balls: SceneBall[] = [];
    for (const [key, b] of live.balls) {
      const t = ballTick(b, now);
      if (t >= b.t1) {
        live.balls.delete(key);
        const p = turn(b.x1, b.y1, rot);
        if (b.end?.kind !== 'c') {
          splats.push({ x: p.x, y: p.y, at: now, seed: (b.id * 2.1) % 6.28 });
          if (lively) {
            motes.burst(p.x, p.y, 9, 110, { vy: -70, fall: 330, life: 460, r0: 3.4, r1: 1.4, color: '#fff', kind: 'ink' });
            for (let i = 0; i < 3; i++) motes.add(p.x + (i - 1) * 9, p.y - 3, { vx: (i - 1) * 16, vy: -14, life: 520, r0: 10, r1: 26, color: '#eaf3fd', alpha: 0.4 });
          }
        } else if (lively) motes.burst(p.x, p.y, 8, 120, { life: 420, keep: 0.2, r0: 4, r1: 0.5, color: SUN, kind: 'ink' });
        const near = own ? Math.hypot(own.x - b.x1, own.y - b.y1) < 200 : false;
        sfx.splat(near);
        // a ball coming down on us while our arms are out: the server should say it was caught
        if (own && !own.jailed && b.team !== own.team && own.flags & F_CATCH && Math.hypot(own.x - b.x1, own.y - b.y1) <= CATCH_R && b.end?.kind !== 'c') expectCatch.add(b.id);
        continue;
      }
      if (t < b.t0) continue;
      const at = ballAt(b, t);
      const p = turn(at.x, at.y, rot);
      const land = turn(b.x1, b.y1, rot);
      if (lively && steps.went(`ball|${key}`, p.x, p.y - at.h, 15, 400)) motes.add(p.x, p.y - at.h, { vy: 12, life: 300, r0: 4.6, r1: 1, color: '#fff', alpha: 0.75 });
      const threat = !!own && !own.jailed && b.team !== own.team && Math.hypot(own.x - b.x1, own.y - b.y1) < 140;
      balls.push({ x: p.x, y: p.y, h: at.h, k: at.k, x1: land.x, y1: land.y, team: b.team, mine: b.owner === me, threat });
    }
    for (let i = splats.length - 1; i >= 0; i--) if (now - splats[i].at > 600) splats.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].at > 1100) floats.splice(i, 1);

    // the throw being wound up: where it would land, cut to the range
    let aim: Scene['aim'] = null;
    const want = own?.ball ? input.aim() : null;
    if (own && want) {
      let dx = want.x - own.x;
      let dy = want.y - own.y;
      const d = Math.hypot(dx, dy);
      if (d > RANGE) {
        dx *= RANGE / d;
        dy *= RANGE / d;
      }
      const p = turn(own.x + dx, own.y + dy, rot);
      const from = turn(own.x, own.y, rot);
      aim = { x: p.x, y: p.y, fromX: from.x, fromY: from.y, charge: own.windMs > 0 ? own.windMs / CHARGE_MS : 0 };
    }
    // the floats were placed in the world: turn them for the screen
    const shownFloats = floats.filter((f) => f.at <= now).map((f) => ({ ...f, ...turn(f.x, f.y, rot) }));
    return { now, view, dpr: dynRes.dpr(view.cw, view.ch), half: half(), myTeam: own?.team ?? myTeam(), kids, balls, splats, floats: shownFloats, motes, lively, aim };
  }

  function labels(now: number): void {
    const s = store.state;
    if (!s) return;
    // the countdown into the round, as our own body will see it
    const ahead = own ? Math.max(0, (ownTick - othersTick) * TICK_MS) : 0;
    const c = Math.ceil(countdownLeft(now, ahead) / 1000);
    if (c !== shownCount) {
      if (c > 0) sfx.count();
      else if (shownCount > 0) sfx.go();
      count.replaceChildren(c > 0 ? h('span', null, c) : shownCount > 0 ? h('span', { class: 'word' }, 'Snowballs!') : '');
      clearTimeout(goTimer);
      if (c === 0) goTimer = window.setTimeout(() => count.replaceChildren(), 900);
      shownCount = c;
    }
    if (now - hudAt > 200) {
      hudAt = now;
      const goal = s.settings.rounds;
      score.replaceChildren(
        h('span', { class: 'team', style: `--c:${TEAMS[0].color}` }, TEAMS[0].name, h('b', null, pips(s.wins[0], goal))),
        h('span', { class: 'round' }, `Round ${s.round}`),
        h('span', { class: 'team', style: `--c:${TEAMS[1].color}` }, h('b', null, pips(s.wins[1], goal)), TEAMS[1].name),
      );
      const on = [0, 0];
      const jailed = [0, 0];
      for (const b of live.buffer.latest?.bodies ?? []) {
        const t = b[3] & F_TEAM1 ? 1 : 0;
        if (b[3] & F_JAIL) jailed[t]++;
        else on[t]++;
      }
      const line = (t: number): string => `${on[t]} in${jailed[t] ? ` · ${jailed[t]} jailed` : ''}`;
      sides.replaceChildren(h('span', { style: `--c:${TEAMS[0].color}` }, line(0)), h('span', { style: `--c:${TEAMS[1].color}` }, line(1)));
      const mine = own?.team ?? myTeam();
      el.style.setProperty('--mine', mine >= 0 ? TEAMS[mine].color : PAPER);
    }
    // the hint, while it helps
    const text = !own
      ? ''
      : own.jailed
        ? 'In jail: hit one of them from here to get out!'
        : !own.ball && own.live && own.scoopMs === 0
          ? 'Stand still to pack a snowball'
          : own.ball && s.round === 1
            ? `${matchMedia('(pointer: coarse)').matches ? 'Touch' : 'Click'} their side to throw — hold to wind up`
            : '';
    if (hint.textContent !== text) hint.textContent = text;
    // the buttons and their waits
    const seated = isSeated() && !!own;
    catchBtn.hidden = diveBtn.hidden = !seated || s.phase !== 'play';
    if (own && !catchBtn.hidden) {
      const cw = Math.max(0, Math.min(1, own.catchWaitMs / CATCH_WAIT_MS));
      const dw = Math.max(0, Math.min(1, own.diveWaitMs / DIVE_WAIT_MS));
      catchBtn.classList.toggle('cooling', cw > 0);
      diveBtn.classList.toggle('cooling', dw > 0);
      catchFill.style.width = `${Math.round(cw * 100)}%`;
      diveFill.style.width = `${Math.round(dw * 100)}%`;
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(guarded);
    const rawMs = now - last;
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
    if (netMeterShown()) setNetExtra('fps', fpsLine(rawMs));
    live.selfId = selfId();
    bodies = bodiesNow(now);
    steer(now);
    // the whole court always fits, turned so our side is nearest
    view.cw = cw;
    view.ch = ch;
    view.rot = rotFor(cw, ch);
    const hw = HALF_L + JAIL_D + MARGIN;
    const hh = COURT_W / 2 + MARGIN;
    const [vw, vh] = view.rot % 2 ? [hh, hw] : [hw, hh];
    const room = ch - TOP_ROOM;
    view.scale = Math.min(cw / (2 * vw), room / (2 * vh));
    view.dy = TOP_ROOM / 2;
    draw(scene(now, rawMs));
    if (netMeterShown()) setNetExtra('draw', renderer.info());
    labels(now);
    trace.work(performance.now() - began);
  }
  const guarded = frameGuard(frame);
  raf = requestAnimationFrame(guarded);
  // a new round starts the body afresh: its jump to the starting line is not a correction
  pred.reset();
  pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);

  // what the lag run reads (see scripts/lagcheck.mjs), when the page was asked for it
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).snowdodge = {
      get phase() {
        return store.state?.phase ?? '';
      },
      get riding() {
        return !!own && store.state?.phase === 'play';
      },
      get put() {
        return pred.net.corrections;
      },
      get round() {
        return store.state?.round ?? 0;
      },
      get self() {
        return own ? { x: own.x, y: own.y, team: own.team, jailed: own.jailed, ball: own.ball, winding: own.windMs >= 0, catchWait: own.catchWaitMs, live: own.live } : null;
      },
      get half() {
        return half();
      },
      get foes() {
        const t = own?.team ?? -1;
        return bodies.filter((b) => (b.flags & F_TEAM1 ? 1 : 0) !== t && !(b.flags & F_JAIL)).map((b) => ({ id: b.id, x: b.x, y: b.y }));
      },
      /** Balls coming down on our side, by our own clock: where, and in how many ms. */
      get threats() {
        if (!own) return [];
        const out: { x: number; y: number; ms: number }[] = [];
        for (const b of live.balls.values()) if (b.team !== own.team) out.push({ x: b.x1, y: b.y1, ms: (b.t1 - ownTick) * TICK_MS });
        return out;
      },
      /** The keys that run the world way (dx, dy), as the court is turned on this screen. */
      keys(dx: number, dy: number): string[] {
        const s = turn(dx, dy, view.rot);
        const out: string[] = [];
        if (s.x < -0.3) out.push('KeyA');
        if (s.x > 0.3) out.push('KeyD');
        if (s.y < -0.3) out.push('KeyW');
        if (s.y > 0.3) out.push('KeyS');
        return out;
      },
      /** Wind up now, and throw at this world point after `holdMs`. */
      throwAt(x: number, y: number, holdMs: number): void {
        act({ k: 'wind' });
        setTimeout(() => {
          if (own?.ball) act({ k: 'throw', x, y });
        }, holdMs);
      },
      tally,
      net: {
        get lead() {
          return pred.leadMs;
        },
        get late() {
          return pred.late;
        },
        get worst() {
          return pred.net.worst;
        },
        get big() {
          return pred.net.big;
        },
        get cuts() {
          return pred.net.cuts;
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
      hudAt = 0;
    },
    visible(on: boolean) {
      // a hidden tab is not a player: let go of everything, and start again from the body
      if (!on) return input.release();
      pred.reset();
      pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
      live.resend = true;
      last = performance.now();
    },
    destroy() {
      cancelAnimationFrame(raf);
      trace.stop();
      document.fonts?.removeEventListener('loadingdone', fontsIn);
      clearTimeout(goTimer);
      input.destroy();
      if (live.onEvent === onEvent) live.onEvent = null;
      live.onDid = null;
    },
  };
}
