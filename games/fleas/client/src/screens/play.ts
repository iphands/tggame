/**
 * A round being played: one canvas for the yard, a few labels and two buttons over it, one frame
 * loop. The same screen for the cat, the dog, a flea and a TV that only watches: what differs is
 * whose body is ours, how near the camera is, and what the buttons do.
 *
 * Our own body is drawn where the predictor has it, a little ahead of the server (`predict.ts`);
 * everybody else between two snapshots, a little behind it (`live.ts`). A flea's place is on an
 * animal, wherever that animal is *drawn*: so ours rides smoothly on one that is itself in the
 * past, and what we see (a tongue coming down on us) is what the server judges us by: every
 * command says which tick our screen was showing.
 */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { frameGuard } from '@tggame/base/client/frame';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { createMotes, createSteps, decorated } from '@tggame/base/client/gl/motes';
import { createTrace } from '@tggame/base/client/trace';
import {
  CAT, DOG, HEARTBEAT_MS, HOSE_R, KNOCK_MS, LICK_R, NUZZLE_R, PETS, SCRATCH_WAIT_MS, SPRAY_R, SPUTTER_MS, TAP, TAP_R, TAP_WAIT_MS, TICK_MS, JUMP_WAIT_MS, YARD_H, YARD_W, type Kind,
} from '../../../shared/src/constants';
import {
  ACT_GROOM, ACT_NONE, ACT_SCRATCH, DID_GROOM, DID_HOSE, DID_JUMP, DID_LAND, DID_SCRATCH, DID_TAP, F_AWAY, F_CRAWL, F_KNOCKED, F_SIP, GRASS, P_AWAY, STRIKE_LICK, STRIKE_NUZZLE, STRIKE_SOAK,
  actTime, aimJump, crawls, dirIn, drinks, fleaAt, frameOf, grips, groomSpot, isNeck, noseOf, patchAt, toWorld, type Cmd, type Place,
} from '../../../shared/src/sim';
import type { Fx } from '../../../shared/src/types';
import { COATS, SUN } from '../art';
import { buzz, sfx } from '../audio';
import { createGlRenderer } from '../gl/renderer';
import { createInput } from '../input';
import { edgeNow, live, pred, since, viewNow, type PetView, type View } from '../live';
import type { Drawn, DrawnFlea, DrawnPet } from '../predict';
import { FLOAT_MS, PUFF_MS, type Float, type Pointer, type Puff, type Scene, type SceneFlea, type ScenePet, type Tell } from '../scene';
import { isSeated, player, send, store } from '../store';
import type { Screen } from './index';

/** The stick is sent at most this often while it only wanders; starting and stopping go at once. */
const SEND_EVERY_MS = 33;
/** A jump pressed this long before it can be made is made when it can. */
const EARLY_MS = 260;
const NEXT_ROUND = "You're up next: you'll be dealt in when the next round starts.";

const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;

export function playScreen(): Screen {
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;

  const fill = h('i');
  const meter = h('div', { class: 'meter' }, fill, h('span', null, 'itch'));
  const clockEl = h('b', { class: 'clock' });
  const mine = h('div', { class: 'mine' });
  const count = h('div', { class: 'count' });
  const hint = h('div', { class: 'hint' });
  const watching = h('div', { class: 'watching' });
  const mainWord = h('small');
  const mainBtn = h('button', { class: 'btn act main', type: 'button', hidden: true }, mainWord);
  const secondWord = h('small');
  const secondFill = h('i', { class: 'cdfill' });
  const secondBtn = h('button', { class: 'btn act second', type: 'button', hidden: true }, secondWord, secondFill);
  const hud = h('div', { class: 'hud' }, h('div', { class: 'score' }, meter, clockEl), mine, count, hint, h('div', { class: 'acts' }, secondBtn, mainBtn), watching);
  const el = h('section', { class: 'screen play' }, renderer.canvas, hud);
  const draw = guardDrawing(renderer, el);

  /** This frame: everybody as drawn, our own body as predicted, and both animals as drawn (ours where the predictor has it). */
  let view: View | null = null;
  let own: Drawn | null = null;
  let places: [Place, Place] = [{ x: 0, y: 0, a: 0 }, { x: 0, y: 0, a: 0 }];
  /** Our flea in the world, as drawn. */
  let me = { x: 0, y: 0, h: 0 };
  const cam = { x: 0, y: 0, scale: 0 };
  /** What is left to ease of a flea's last jolt, and how many jolts have been eased. */
  let errX = 0;
  let errY = 0;
  let jolts = pred.jolts;
  let hadMe = false;
  const gait = [{ x: 0, y: 0, stride: 0, walk: 0 }, { x: 0, y: 0, stride: 0, walk: 0 }];
  const wetUntil = [0, 0];
  const puffs: Puff[] = [];
  const motes = createMotes(120);
  const steps = createSteps();
  /** The puffs up to here have had their tufts. */
  let tuftedAt = 0;
  const floats: Float[] = [];
  let got = 0;
  let top: 0 | 1 = DOG;

  const sent = { x: 0, y: 0, f: -1, at: -1e9 };
  let groomedAt = 0;
  let jumpAskedAt = -1e9;
  let sipSoundAt = 0;
  let itchSoundAt = 0;
  let raf = 0;
  let last = performance.now();
  let hudAt = 0;
  let shownCount = -1;
  let goTimer = 0;
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  const trace = createTrace(() => ({ canvas: `${renderer.canvas.width}×${renderer.canvas.height} ${renderer.info()}`, tier: dynRes.tier() }));
  const hands = (): string => ['Chewy', '"Patrick Hand"'].map((f) => (document.fonts?.check(`16px ${f}`) ? '1' : '0')).join('');
  let handsWere = hands();
  const fontsIn = (): void => {
    const now = hands();
    if (now === handsWere) return;
    handsWere = now;
    renderer.stale();
  };
  document.fonts?.addEventListener('loadingdone', fontsIn);

  const selfId = (): string => store.state?.selfId ?? '';
  const nameOf = (id: string): string => player(id)?.name ?? '';
  const myFlea = (): DrawnFlea | null => (own?.r === 'flea' ? own : null);
  const myPet = (): DrawnPet | null => (own?.r === 'pet' ? own : null);
  const canSend = (): boolean => !!live.snap?.me && store.status === 'connected' && !!view;

  // ---- commands: each stamped for the tick our body takes it on, and sent from the handler

  function act(cmd: Cmd): void {
    const edge = edgeNow(performance.now());
    if (edge === null || !canSend()) return;
    const { k, ...rest } = cmd;
    send({ type: k, ...rest, ...pred.press(cmd, edge), v: Math.max(0, Math.floor(view!.tick)) } as Parameters<typeof send>[0]);
  }

  /** Send the stick if it has changed, or it is time to say again what we have seen. */
  function pushStick(now: number): void {
    if (!own || !canSend()) return;
    if (live.resend) {
      live.resend = false;
      sent.f = -1;
      if (own.r === 'flea') act({ k: 'sip', on: input.held() });
    }
    const s = input.stick();
    // a flea's stick is meant along the animal it rides, as that animal is drawn
    const f = own.r === 'flea' ? own.on : GRASS;
    const d = dirIn(f, s.x, s.y, places);
    const x = r2(d.x);
    const y = r2(d.y);
    const changed = x !== sent.x || y !== sent.y || f !== sent.f;
    const rest = (x === 0 && y === 0) !== (sent.x === 0 && sent.y === 0) || f !== sent.f;
    if (!changed && now - sent.at < HEARTBEAT_MS) return;
    if (changed && !rest && now - sent.at < SEND_EVERY_MS) return;
    Object.assign(sent, { x, y, f, at: now });
    act({ k: 'in', x, y, f });
  }

  /** What an animal's main button would do here. */
  function helpWith(p: DrawnPet): 'groom' | 'tap' | 'grab' | 'drop' | null {
    if (!view) return null;
    if (p.carry) return 'drop';
    const n = noseOf(p, p.kind);
    const near = (x: number, y: number, r: number): boolean => Math.min(Math.hypot(p.x - x, p.y - y), Math.hypot(n.x - x, n.y - y)) <= r;
    if (p.kind === CAT && view.hose[3] <= 0 && view.hose[4] < 0 && near(TAP.x, TAP.y, TAP_R)) return 'tap';
    if (groomSpot(p, p.kind, places)) return 'groom';
    if (p.kind === DOG && view.hose[4] < 0 && near(view.hose[0], view.hose[1], HOSE_R)) return 'grab';
    return null;
  }
  function help(now: number, pressed: boolean): void {
    const p = myPet();
    if (!p || !p.live || p.act !== ACT_NONE || now - groomedAt < 120) return;
    const what = helpWith(p);
    if (what === 'groom' && p.groomWait <= 0) {
      const spot = groomSpot(p, p.kind, places)!;
      groomedAt = now;
      act({ k: 'groom', x: r1(spot.u), y: r1(spot.v) });
    } else if (pressed && what === 'tap') act({ k: 'tap' });
    else if (pressed && (what === 'grab' || what === 'drop')) act({ k: 'hose' });
  }
  /** Make a jump that has been asked for, once it can be. */
  function jump(now: number): void {
    const b = myFlea();
    if (!b || now - jumpAskedAt > EARLY_MS || b.air || b.wait > 0 || !b.live) return;
    jumpAskedAt = -1e9;
    const s = input.stick();
    const to = aimJump(b, s.x, s.y, places);
    act({ k: 'jump', f: to.f, x: r1(to.u), y: r1(to.v) });
  }

  const input = createInput(el, mainBtn, secondBtn, {
    moved: () => pushStick(performance.now()),
    main(down) {
      if (myFlea()) act({ k: 'sip', on: down });
      else if (down) help(performance.now(), true);
    },
    second() {
      const now = performance.now();
      if (myFlea()) {
        jumpAskedAt = now;
        jump(now);
      } else if (myPet()) act({ k: 'scratch' });
    },
  });

  // ---- what our own body did, the moment it is predicted

  live.onDid = (did) => {
    const p = myPet();
    const now = performance.now();
    if (did & DID_JUMP) {
      sfx.jump(true);
      buzz(15);
    }
    if (did & DID_LAND) {
      sfx.land();
      puffs.push({ x: me.x, y: me.y, at: now, kind: 'dust' });
    }
    if (!p) return;
    if (did & DID_GROOM) {
      const w = toWorld(frameOf(p.kind === CAT ? DOG : CAT), p.u, p.v, places);
      puffs.push({ x: w.x, y: w.y, at: now, kind: p.kind === CAT ? 'lick' : 'nuzzle' });
      p.kind === CAT ? sfx.lick(true) : sfx.nuzzle(true);
    }
    if (did & DID_SCRATCH) {
      const w = toWorld(frameOf(p.kind), PETS[p.kind].a * 0.68, 0, places);
      puffs.push({ x: w.x, y: w.y, at: now, kind: 'scratch' });
      sfx.scratch(true);
    }
    if (did & DID_HOSE) sfx.grab();
    if (did & DID_TAP) sfx.tap();
  };

  // ---- things the server says happened, when the others are drawn at them

  function onEvent(e: Fx, now: number): void {
    const kind = myPet()?.kind ?? -1;
    if (e[0] === 's') {
      const [, what, on, u, v, by] = e;
      if (what === STRIKE_SOAK) {
        wetUntil[on - 1] = now + 5000;
        return;
      }
      if (by === kind) return; // ours was shown when we did it
      const w = what === STRIKE_LICK || what === STRIKE_NUZZLE ? toWorld(on, u, v, places) : toWorld(on, PETS[on - 1].a * 0.68, 0, places);
      const near = myFlea()?.on === on;
      puffs.push({ x: w.x, y: w.y, at: now, kind: what === STRIKE_LICK ? 'lick' : what === STRIKE_NUZZLE ? 'nuzzle' : 'scratch' });
      if (what === STRIKE_LICK) sfx.lick(near);
      else if (what === STRIKE_NUZZLE) sfx.nuzzle(near);
      else sfx.scratch(near);
    } else if (e[0] === 'k') {
      const [, id, by] = e;
      if (id === selfId()) {
        floats.push({ x: me.x, y: me.y - 20, at: now, text: by === 2 ? 'Washed off!' : by === CAT ? 'Licked off!' : 'Shaken off!', color: '#ff9a8a' });
        sfx.knocked(true);
        buzz(130);
        return;
      }
      if (kind < 0) return;
      if (by === kind || by === 2) {
        got++;
        sfx.knocked(false);
        const f = view?.fleas.find((o) => o.id === id);
        if (f) {
          const w = fleaAt(f, places);
          floats.push({ x: w.x, y: w.y, at: now, text: `${nameOf(id)}!`, color: SUN });
        }
      }
    } else if (e[0] === 't') {
      if (kind !== CAT) sfx.tap();
    } else if (e[0] === 'w') {
      sfx.water();
      buzz(60);
    }
  }
  function playEvents(now: number): void {
    const { events } = live;
    const tick = view?.tick ?? 0;
    for (let i = 0; i < events.length; ) {
      // our own flea being knocked off is seen at once: the predictor already has it in the air
      const mineNow = events[i].e[0] === 'k' && events[i].e[1] === selfId();
      if (!mineNow && events[i].tick > tick) {
        i++;
        continue;
      }
      const { e, tick: at } = events[i];
      events.splice(i, 1);
      if (tick - at < 60) onEvent(e, now); // (old news, after a stall or a hidden tab, is not played)
    }
  }

  // ---- one frame

  /** Our own body, where the predictor has it, and with it where the animals are drawn. */
  function steer(now: number, dt: number): void {
    const edge = edgeNow(now);
    own = edge !== null && live.snap?.me ? pred.advance(edge, now) : null;
    if (!view) return;
    places = [view.pets[0], view.pets[1]].map((p) => ({ x: p.x, y: p.y, a: p.a })) as [Place, Place];
    if (own?.r === 'pet') places[own.kind] = { x: own.x + own.errX, y: own.y + own.errY, a: own.a };
    if (own?.r === 'flea') {
      const at = fleaAt(own, places);
      const fade = Math.exp((-14 * dt) / 1000);
      errX *= fade;
      errY *= fade;
      if (pred.jolts !== jolts) {
        jolts = pred.jolts;
        // from where it was drawn to where it is now known to be, over about a tenth of a second
        if (hadMe) [errX, errY] = [me.x - at.x, me.y - at.y];
        if (Math.hypot(errX, errY) > 420) errX = errY = 0;
      }
      me = { x: at.x + errX, y: at.y + errY, h: at.h };
      hadMe = true;
    }
    pushStick(now);
    jump(now);
    if (input.held()) help(now, false);
    if (netMeterShown()) {
      const n = pred.net;
      setNetExtra('body', `lead ${pred.leadMs.toFixed(0)} ms · late ${pred.late}× · put right ${n.corrections}× (last ${n.last.toFixed(1)}, worst ${n.worst.toFixed(1)}, big ${n.big}×)`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
    }
  }

  /** What an animal is doing: ours as predicted, the other as drawn. */
  function doing(k: Kind): Pick<PetView, 'act' | 'actMs' | 'u' | 'v'> {
    return own?.r === 'pet' && own.kind === k ? own : view!.pets[k];
  }

  /** What is about to land where. */
  function tells(): (Tell & { on: number; u: number; v: number; neck: boolean })[] {
    const out: ReturnType<typeof tells> = [];
    for (const k of [CAT, DOG] as const) {
      const d = doing(k);
      const done = Math.min(1, d.actMs / (actTime(k, d.act) || 1));
      if (d.act === ACT_GROOM) {
        const on = frameOf(k === CAT ? DOG : CAT);
        out.push({ ...toWorld(on, d.u, d.v, places), r: k === CAT ? LICK_R : NUZZLE_R, k: done, how: k === CAT ? 'run' : 'hold', on, u: d.u, v: d.v, neck: false });
      } else if (d.act === ACT_SCRATCH) {
        const u = PETS[k].a * 0.68;
        out.push({ ...toWorld(frameOf(k), u, 0, places), r: PETS[k].b * 0.85, k: done, how: 'hold', on: frameOf(k), u, v: 0, neck: true });
      }
    }
    return out;
  }

  function scene(now: number, dt: number): Scene {
    const v = view!;
    const s = store.state!;
    const mineIs = selfId();
    const told = tells();
    const lively = decorated(dynRes.slow());
    motes.step(dt);
    for (const p of puffs) {
      if (p.at <= tuftedAt || !lively || p.kind === 'dust') continue;
      // whose fur it is: the nearer of the two
      const k = Math.hypot(p.x - places[0].x, p.y - places[0].y) < Math.hypot(p.x - places[1].x, p.y - places[1].y) ? CAT : DOG;
      if (p.kind === 'lick') motes.burst(p.x, p.y, 7, 90, { kind: 'ink', color: '#d8f3ff', vy: -40, fall: 220, life: 420, r0: 3, r1: 1 });
      else motes.burst(p.x, p.y, 9, 110, { color: COATS[k].dry, vy: -30, fall: 46, keep: 0.08, life: 1100, r0: 4.2, r1: 2.4, alpha: 0.9 });
    }
    tuftedAt = now;
    if (lively) {
      for (const k of [CAT, DOG] as const) {
        const p = places[k];
        if (steps.went(k, p.x, p.y, 46)) motes.burst(p.x - Math.cos(p.a) * 60, p.y - Math.sin(p.a) * 60, 3, 46, { color: '#4f9a4c', vy: -46, fall: 210, life: 420, r0: 2.6, r1: 1.4 });
      }
    }
    if (told.length) top = told.some((t) => !t.neck && t.on === frameOf(DOG)) ? CAT : told.some((t) => !t.neck) ? DOG : top;

    const petOf = (k: Kind): ScenePet => {
      const p = places[k];
      const g = gait[k];
      const moved = Math.hypot(p.x - g.x, p.y - g.y);
      g.x = p.x;
      g.y = p.y;
      const pace = moved < 60 ? moved / Math.max(1, dt) : 0;
      g.stride += pace * dt * 0.075;
      g.walk += (Math.min(1, pace / 0.14) - g.walk) * Math.min(1, dt / 90);
      const d = doing(k);
      const who = s.pair[k];
      const self = own?.r === 'pet' && own.kind === k;
      return {
        ...p, stride: g.stride, walk: g.walk, self, name: `${PETS[k].name}${self ? ' (you)' : nameOf(who) ? ` · ${nameOf(who)}` : ''}`, away: (v.pets[k].flags & P_AWAY) !== 0,
        act: d.act, actK: d.act ? d.actMs / actTime(k, d.act) : 0, wet: Math.max(0, Math.min(1, (wetUntil[k] - now) / 2500)), fur: live.fur[k],
      };
    };
    const pets: [ScenePet, ScenePet] = [petOf(CAT), petOf(DOG)];

    const fleas: SceneFlea[] = [];
    const mineF = myFlea();
    for (const f of v.fleas) {
      if (mineF && f.id === mineIs) continue;
      const at = fleaAt(f, places);
      const sip = (f.flags & F_SIP) !== 0;
      fleas.push({
        ...at, on: f.on, color: player(f.id)?.color ?? '#fff', name: nameOf(f.id), self: false, sip, grip: f.on !== GRASS && !f.air && !sip && !(f.flags & F_CRAWL),
        knocked: !!f.air && (f.flags & F_KNOCKED) !== 0, away: (f.flags & F_AWAY) !== 0,
      });
    }
    if (mineF) fleas.push({ ...me, on: mineF.on, color: player(mineIs)?.color ?? SUN, name: '', self: true, sip: drinks(mineF), grip: grips(mineF) && !crawls(mineF), knocked: mineF.air?.total === KNOCK_MS, away: false });

    for (let i = puffs.length - 1; i >= 0; i--) if (now - puffs[i].at > PUFF_MS) puffs.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].at > FLOAT_MS) floats.splice(i, 1);

    // where a lick would land, and where a jump would
    const mineP = myPet();
    const shown: Tell[] = [...told];
    if (mineP && mineP.act === ACT_NONE && mineP.live && !mineP.carry) {
      const spot = groomSpot(mineP, mineP.kind, places);
      if (spot) shown.push({ ...toWorld(frameOf(mineP.kind === CAT ? DOG : CAT), spot.u, spot.v, places), r: mineP.kind === CAT ? LICK_R : NUZZLE_R, k: -1, how: 'run' });
    }
    let aim: Scene['aim'] = null;
    if (mineF && !mineF.air && mineF.wait <= 0 && mineF.live && !drinks(mineF)) {
      const st = input.stick();
      const to = aimJump(mineF, st.x, st.y, places);
      const w = toWorld(to.f, to.u, to.v, places);
      // (a hop along the same back is not worth a line: it would always be there)
      if (to.f !== mineF.on || mineF.on === GRASS) aim = { x0: me.x, y0: me.y, x1: w.x, y1: w.y, good: to.f !== GRASS };
    }

    const pointers: Pointer[] = [];
    if (mineP) {
      const o = mineP.kind === CAT ? DOG : CAT;
      pointers.push({ ...places[o], color: COATS[o].collar, text: PETS[o].name });
      if (v.hose[3] <= 0 && v.hose[4] < 0) pointers.push(mineP.kind === CAT ? { ...TAP, color: '#5ec8ff', text: 'Tap' } : mineP.carry ? { ...TAP, color: '#5ec8ff', text: 'Tap' } : { x: v.hose[0], y: v.hose[1], color: '#2fa36b', text: 'Hose' });
      if (v.hose[4] >= 0 && v.hose[4] < SPUTTER_MS) pointers.push({ x: v.hose[0], y: v.hose[1], color: '#5ec8ff', text: 'Water!' });
    } else if (mineF && mineF.on === GRASS) for (const k of [CAT, DOG] as const) pointers.push({ ...places[k], color: COATS[k].collar, text: PETS[k].name });

    const [hx, hy, carried, tapMs, waterMs] = v.hose;
    // the hose is in our own mouth: it goes where our dog is drawn
    const mouth = carried && mineP?.kind === DOG && mineP.carry ? noseOf(places[DOG], DOG) : { x: hx, y: hy };
    return {
      now, view: { cw: el.clientWidth, ch: el.clientHeight, ...cam, sharp: sharpest(el.clientWidth, el.clientHeight) }, dpr: dynRes.dpr(el.clientWidth, el.clientHeight),
      pets, top, fleas, tells: shown, puffs, floats, motes, lively, pointers, aim,
      hose: { ...mouth, tapReady: tapMs <= 0 && waterMs < 0, tank: 1 - Math.min(1, tapMs / TAP_WAIT_MS), sputter: waterMs >= 0 && waterMs < SPUTTER_MS ? waterMs / SPUTTER_MS : -1, spray: waterMs >= SPUTTER_MS },
    };
  }

  // ---- the camera: near for a flea, a good look round for an animal, the whole yard for a TV

  const fitAll = (cw: number, ch: number): number => Math.min(cw / (YARD_W + 50), (ch - 60) / (YARD_H + 50));
  const petScale = (cw: number, ch: number): number => Math.min(0.72, Math.min(cw, ch) / 520);
  const near = (cw: number, ch: number): number => Math.min(3.2, Math.min(cw, ch) / 300);
  const sharpest = (cw: number, ch: number): number => (myFlea() ? near(cw, ch) : Math.max(fitAll(cw, ch), petScale(cw, ch)));
  function look(cw: number, ch: number, dt: number): void {
    let want = fitAll(cw, ch);
    let x = 0;
    let y = -30 / want;
    const f = myFlea();
    const p = myPet();
    if (f) {
      want = f.on === GRASS ? near(cw, ch) * 0.66 : near(cw, ch);
      [x, y] = [me.x, me.y];
    } else if (p) {
      want = Math.max(want, petScale(cw, ch));
      ({ x, y } = places[p.kind]);
    }
    const first = cam.scale === 0;
    const ease = first ? 1 : 1 - Math.exp(-dt / 260);
    cam.scale += (want - cam.scale) * ease;
    const follow = first ? 1 : f ? 1 - Math.exp(-dt / 110) : 1;
    if (f || p) {
      // not far past the fence, and the whole yard in the middle when it all fits
      const room = f ? 90 : 25;
      const hw = Math.max(0, YARD_W / 2 + room - cw / 2 / cam.scale);
      const hh = Math.max(0, YARD_H / 2 + room - ch / 2 / cam.scale);
      x = Math.max(-hw, Math.min(hw, x));
      y = Math.max(-hh - 44 / cam.scale, Math.min(hh, y));
    }
    cam.x += (x - cam.x) * follow;
    cam.y += (y - cam.y) * follow;
  }

  // ---- the words

  function hintFor(now: number): string {
    const s = store.state!;
    const f = myFlea();
    const p = myPet();
    if (!own?.live || !view) return '';
    if (f) {
      if (f.air) return '';
      if (f.on === GRASS) return 'Get near one of them and JUMP on';
      const host = (f.on - 1) as Kind;
      const water = view.hose[4];
      if (water >= 0 && water < SPUTTER_MS && Math.hypot(places[host].x - view.hose[0], places[host].y - view.hose[1]) < SPRAY_R + 40) return '💦 Water! JUMP OFF!';
      for (const t of tells()) {
        if (t.on !== f.on || !(t.neck ? isNeck(host, f.u) : Math.hypot(f.u - t.u, f.v - t.v) < t.r + 6)) continue;
        return t.how === 'run' ? '👅 A lick! RUN!' : grips(f) ? 'Holding on tight…' : '✋ Let go of everything: HOLD ON!';
      }
      if (live.fur[host][patchAt(host, f.u, f.v)] === '0') return 'This fur is dry: crawl on';
      if (f.sip) return '';
      return s.round === 1 ? `Hold DRINK. ${PETS[host].name} can't reach that!` : '';
    }
    if (!p) return '';
    const o = (p.kind === CAT ? DOG : CAT) as Kind;
    const [, , carried, tapMs, waterMs] = view.hose;
    if (waterMs >= 0 && waterMs < SPUTTER_MS) return '💦 Get in the ring, both of you!';
    if (p.carry) return 'Bring the hose near the tap, and DROP it';
    let back = 0;
    let theirs = 0;
    for (const q of view.fleas) {
      if (q.air) continue;
      if (q.on === frameOf(p.kind) && !isNeck(p.kind, q.u)) back++;
      if (q.on === frameOf(o)) theirs++;
    }
    if (tapMs <= 0 && !carried && Math.floor(now / 5000) % 2) {
      return p.kind === DOG ? 'The tap is ready: fetch the hose!' : Math.hypot(view.hose[0] - TAP.x, view.hose[1] - TAP.y) < 330 ? 'The hose is here: turn the TAP on!' : `The tap is ready, once ${PETS[o].name} brings the hose`;
    }
    if (back > theirs && back > 1) return `Your back is crawling! Stay by ${PETS[o].name}`;
    if (theirs > 0 && !groomSpot(p, p.kind, places)) return `Get your nose to ${PETS[o].name}'s fur`;
    return '';
  }

  function labels(now: number): void {
    const s = store.state;
    const snap = live.snap;
    if (!s || !snap) return;
    const ahead = own && view ? Math.max(0, (own.tick - view.tick) * TICK_MS) : 0;
    const c = snap.cd > 0 ? Math.ceil(Math.max(0, snap.cd - since(now) - ahead) / 1000) : 0;
    if (c !== shownCount) {
      if (c > 0) sfx.count();
      else if (shownCount > 0) sfx.go();
      const role = own?.r === 'pet' ? `You are ${PETS[own.kind].name}!` : own ? 'You are a flea!' : '';
      count.replaceChildren(...(c > 0 ? [h('em', null, role), h('span', null, c)] : shownCount > 0 ? [h('span', null, 'Itchy!')] : []));
      clearTimeout(goTimer);
      if (c === 0) goTimer = window.setTimeout(() => count.replaceChildren(), 900);
      shownCount = c;
    }
    const f = myFlea();
    const p = myPet();
    if (f && drinks(f) && now - sipSoundAt > 330) {
      sipSoundAt = now;
      live.fur[f.on - 1][patchAt((f.on - 1) as Kind, f.u, f.v)] === '0' ? sfx.dry() : sfx.sip();
    }
    const share = Math.min(1, snap.itch / snap.cap);
    if (share > 0.85 && p?.live && now - itchSoundAt > 1000) {
      itchSoundAt = now;
      sfx.itchy();
    }
    if (now - hudAt > 100) {
      hudAt = now;
      fill.style.width = `${(share * 100).toFixed(1)}%`;
      meter.classList.toggle('hot', share > 0.75);
      const left = Math.ceil(Math.max(0, snap.left - (snap.cd > 0 ? 0 : since(now))) / 1000);
      clockEl.textContent = `🛁 ${left}s`;
      mine.textContent = f ? `${snap.me?.r === 'flea' ? snap.me.sips : 0} sips` : p ? `${got} ${got === 1 ? 'flea' : 'fleas'} off` : '';
      const text = hintFor(now);
      if (hint.textContent !== text) hint.textContent = text;
      hint.classList.toggle('now', /[👅✋💦]/u.test(text));
      mainBtn.hidden = secondBtn.hidden = !own;
      if (f) {
        mainWord.textContent = 'DRINK';
        secondWord.textContent = 'JUMP';
      } else if (p) {
        const what = helpWith(p);
        mainWord.textContent = what === 'tap' ? 'TAP' : what === 'grab' ? 'GRAB' : what === 'drop' ? 'DROP' : p.kind === CAT ? 'LICK' : 'NUZZLE';
        mainBtn.classList.toggle('idle', !what);
        secondWord.textContent = 'SCRATCH';
      }
    }
    const wait = f ? f.wait / JUMP_WAIT_MS : p ? p.scratchWait / SCRATCH_WAIT_MS : 0;
    secondFill.style.width = `${Math.round(Math.min(1, wait) * 100)}%`;
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(guarded);
    const rawMs = now - last;
    last = now;
    const dt = Math.min(100, Math.max(0, rawMs));
    dynRes.sample(rawMs);
    trace.feed(rawMs);
    const began = performance.now();
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) return;
    const dpr = dynRes.dpr(cw, ch);
    const { canvas } = renderer;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      setNetExtra('canvas', `${canvas.width}×${canvas.height}`);
    }
    if (netMeterShown()) setNetExtra('fps', fpsLine(rawMs));
    view = viewNow(now);
    if (!view || !store.state) return;
    steer(now, dt);
    playEvents(now);
    look(cw, ch, dt);
    draw(scene(now, dt));
    if (netMeterShown()) setNetExtra('draw', renderer.info());
    labels(now);
    trace.work(performance.now() - began);
  }
  const guarded = frameGuard(frame);
  raf = requestAnimationFrame(guarded);
  // a new round starts the body afresh
  pred.reset();
  pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
  live.events.length = 0;

  // what the lag run reads (see scripts/lagcheck.mjs), when the page was asked for it
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).fleas = {
      get phase() {
        return store.state?.phase ?? '';
      },
      get riding() {
        return !!own && store.state?.phase === 'play';
      },
      get round() {
        return store.state?.round ?? 0;
      },
      get own() {
        return own;
      },
      get me() {
        return own?.r === 'pet' ? places[own.kind] : own ? me : null;
      },
      get places() {
        return places;
      },
      get fleas() {
        return view?.fleas ?? [];
      },
      get tells() {
        return view ? tells() : [];
      },
      get hint() {
        return hint.textContent;
      },
      get help() {
        const p = myPet();
        return p ? helpWith(p) : null;
      },
      get dry() {
        const f = myFlea();
        return !!f && f.on > 0 && live.fur[f.on - 1][patchAt((f.on - 1) as Kind, f.u, f.v)] === '0';
      },
      net: {
        get put() {
          return pred.net.corrections;
        },
        get big() {
          return pred.net.big;
        },
        get worst() {
          return pred.net.worst;
        },
        get cuts() {
          return pred.net.cuts;
        },
        get late() {
          return pred.late;
        },
        get lead() {
          return pred.leadMs;
        },
        get delay() {
          return live.buffer.delayMs;
        },
      },
    };
  }

  return {
    el,
    update() {
      watching.hidden = isSeated();
      watching.textContent = player(selfId())?.watcher ? 'Watching' : NEXT_ROUND;
      hudAt = 0;
    },
    visible(on: boolean) {
      // a hidden tab is not a player: let go of everything, and start again from the body
      if (!on) return input.release();
      pred.reset();
      pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
      live.resend = true;
      live.events.length = 0;
      last = performance.now();
    },
    destroy() {
      cancelAnimationFrame(raf);
      trace.stop();
      document.fonts?.removeEventListener('loadingdone', fontsIn);
      clearTimeout(goTimer);
      input.destroy();
      live.onDid = null;
    },
  };
}
