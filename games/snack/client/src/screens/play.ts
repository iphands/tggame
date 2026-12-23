/**
 * A night being played: one canvas for the house, the meter, the checklist and two buttons over it,
 * one frame loop. The same screen for a mouse and for a TV that only watches.
 *
 * Our own mouse, and what it carries, is drawn where the predictor has it, a little ahead of the
 * server (`predict.ts`); everybody else between two snapshots, a little behind it (`live.ts`). The
 * light on the landing is drawn with the others, and what the server judges us by is what this
 * screen was showing: every command says which tick that was.
 */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h, reducedMotion } from '@tggame/base/client/dom';
import { frameGuard } from '@tggame/base/client/frame';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { decorated } from '@tggame/base/client/gl/motes';
import { createTrace } from '@tggame/base/client/trace';
import { CAGE_MS, CAT, DOG, HEARTBEAT_MS, HEAVE_MS, HEAVE_R, HOUSE_H, HOUSE_W, ITEMS, MOUSE_R, PET_NAMES, TICK_MS, TIPTOE_STICK, WARN_MS, type Kind } from '../../../shared/src/constants';
import { heaveNeed, houseOf, padNeed, type House } from '../../../shared/src/houses';
import { heading } from '../../../shared/src/nav';
import { DID_BONK, DID_DROP, DID_GRAB, chimeAt, goodMoment, lightAt, needOf, toHand, vacAt, type Cmd, type Item } from '../../../shared/src/sim';
import { ACT_NUDGE, ACT_WALK, M_AWAY, M_STUN, NEED_HEAVE, PRIZE_CARRIED, PRIZE_HOME, PRIZE_UP, type Fx, type NoiseKind } from '../../../shared/src/types';
import { HOT, PAPER, SUN } from '../art';
import { buzz, sfx } from '../audio';
import { createGlRenderer } from '../gl/renderer';
import { createInput } from '../input';
import { edgeNow, live, pred, since, viewNow, type View } from '../live';
import type { Drawn } from '../predict';
import { MouseLife, PetLife, blinking, type Heard, type PetLook } from '../lively';
import { FLOAT_MS, PUFFS_MAX, PUFF_MS, type Float, type Pointer, type Puff, type Scene, type SceneItem, type SceneMouse, type ScenePad, type ScenePet } from '../scene';
import { isSeated, player, send, store } from '../store';
import type { Screen } from './index';

/** The stick is sent at most this often while it only wanders; starting and stopping go at once. */
const SEND_EVERY_MS = 33;
const r2 = (v: number): number => Math.round(v * 100) / 100;

export const PRIZE_NAME = { chicken: 'the chicken', salmon: 'the salmon', sausages: 'the sausages', cheeseboard: 'the cheese board', cake: 'the cake' } as const;
const SAY: Record<NoiseKind, [text: string, color: string, big: boolean]> = {
  crash: ['CRASH!', HOT, true], soft: ['poomf', PAPER, false], creak: ['CREAK!', '#ffb26b', true], squeak: ['squeak!', '#ffb26b', false], spotted: ['SPOTTED!', HOT, true], bonk: ['BONK!', SUN, false], meow: ['MEOW!', '#ffb26b', false],
};

export function playScreen(): Screen {
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;
  const s0 = store.state!;
  const house: House = houseOf(s0.night, s0.big);

  // ---- the labels over the picture
  const fill = h('i');
  const meter = h('div', { class: 'meter' }, fill, h('span', null, 'noise'));
  const clockEl = h('b', { class: 'clock' });
  const go = s0.go > 1 && h('span', { class: 'go' }, `Try ${s0.go}`);
  const jobs = house.slots.map((s) => h('li', null, s.job));
  const signalAt = house.pads.findIndex((p) => p.door === undefined);
  const signalJob = signalAt >= 0 ? h('li', null, house.pads[signalAt].job) : null;
  const lastJob = h('li', { class: 'last' }, `Obie brings ${PRIZE_NAME[house.prize]} to bed`);
  const list = h('ol', { class: 'plan' }, jobs, signalJob, lastJob);
  const card = h('div', { class: 'card' }, h('small', null, `Night ${s0.night} of ${s0.nights}`), h('h2', null, house.title), h('p', null, house.hint), h('b', { class: 'n' }));
  const banner = h('div', { class: 'banner' });
  const hint = h('div', { class: 'hint' });
  const watching = h('div', { class: 'watching' });
  const pressWord = h('small');
  const pressBtn = h('button', { class: 'btn act main', type: 'button', hidden: true }, pressWord);
  const quietBtn = h('button', { class: 'btn act second', type: 'button', hidden: true }, h('small', null, 'TIPTOE'));
  const hud = h('div', { class: 'hud' }, h('div', { class: 'score' }, meter, clockEl, go), list, banner, card, hint, h('div', { class: 'acts' }, quietBtn, pressBtn), watching);
  const el = h('section', { class: 'screen play' }, renderer.canvas, hud);
  const draw = guardDrawing(renderer, el);

  /** This frame: everybody as drawn, our own mouse as predicted, and where it is drawn. */
  let view: View | null = null;
  let own: Drawn | null = null;
  let me = { x: 0, y: 0 };
  const cam = { x: 0, y: 0, scale: 0 };
  const gaits = new Map<string, { x: number; y: number; a: number; stride: number; walk: number }>();
  const doors = house.doors.map(() => 0);
  const flags = new Set<string>();
  const puffs: Puff[] = [];
  const floats: Float[] = [];
  /** The landing light, as drawn. */
  const landing = { open: 0, k: 0 };
  let lightWas: 'off' | 'warn' | 'on' = 'off';
  let chimeWas = false;
  const petLife = [new PetLife(CAT), new PetLife(DOG)] as const;
  const mouseLife = new Map<string, MouseLife>();
  let heard: Heard | null = null;
  /** The picture jumps: since when, and how far at first (CSS pixels). */
  const jolt = { at: -1e9, by: 0 };
  let crumbAt = { x: 0, y: 0 };
  let dongAt = 0;

  const sent = { x: 0, y: 0, at: -1e9 };
  let raf = 0;
  let last = performance.now();
  let hudAt = 0;
  let shownCount = -1;
  let heaveAt = 0;
  let cageWas = false;
  let way: { x: number; y: number }[] = [];
  let wayAt = 0;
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
  const canSend = (): boolean => !!live.snap?.me && store.status === 'connected' && !!view;
  const crew = (): number => live.snap?.mice.length ?? 1;
  /** Ms of the night left, at the moment drawn. */
  const leftMs = (): number => (live.snap && view ? Math.max(0, live.snap.left + (live.snap.cd > 0 ? 0 : (live.snap.k - view.tick) * TICK_MS)) : house.ms);
  const playMs = (): number => house.ms - leftMs();
  /** What there is to carry, as drawn, as the rules know it. */
  const things = (): Item[] => (view?.items ?? []).slice(0, house.items.length).map((o, i) => ({ kind: house.items[i].kind, x: o.x, y: o.y, vx: 0, vy: 0, slot: o.slot }));
  const filled = (): number[] => {
    const n = house.slots.map(() => 0);
    for (const o of view?.items ?? []) if (o.slot >= 0) n[o.slot]++;
    return n;
  };

  // ---- commands: each stamped for the tick our mouse takes it on, and sent from the handler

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
      sent.at = -1e9;
    }
    const s = input.stick();
    const k = input.quiet() ? TIPTOE_STICK : 1;
    const x = r2(s.x * k);
    const y = r2(s.y * k);
    const changed = x !== sent.x || y !== sent.y;
    const rest = (x === 0 && y === 0) !== (sent.x === 0 && sent.y === 0);
    if (!changed && now - sent.at < HEARTBEAT_MS) return;
    if (changed && !rest && now - sent.at < SEND_EVERY_MS) return;
    Object.assign(sent, { x, y, at: now });
    act({ k: 'in', x, y });
  }
  function press(): void {
    if (!own?.live || own.stun > 0 || own.cage > 0) return;
    if (own.hold >= 0) return act({ k: 'drop' });
    const i = toHand(me, things());
    if (i < 0) return sfx.nope();
    act({ k: 'grab', i });
  }
  const input = createInput(el, pressBtn, quietBtn, { moved: () => pushStick(performance.now()), press });

  // ---- what our own mouse did, the moment it is predicted

  live.onDid = (did) => {
    if (did & DID_GRAB) {
      sfx.grab();
      buzz(12);
    }
    if (did & DID_DROP) sfx.drop();
    if (did & DID_BONK) {
      sfx.bonk(true);
      Object.assign(jolt, { at: performance.now(), by: 5 });
      buzz(120);
      floats.push({ x: me.x, y: me.y - 26, at: performance.now(), text: 'BONK!', color: SUN });
    }
  };

  // ---- things the server says happened, when the others are drawn at them

  function onEvent(e: Fx, now: number): void {
    if (e[0] === 'n') {
      const [, kind, x, y, who] = e;
      const mine = who === selfId();
      if (kind === 'bonk' && mine) return; // shown when it happened to us
      const [text, color, big] = SAY[kind];
      const from = kind === 'spotted' && who ? `${mine ? 'You were' : `${nameOf(who)} was`} spotted!` : kind === 'meow' && who === '1' ? 'WOOF!' : text;
      floats.push({ x, y: y - 30, at: now, text: from, color, big: big && kind !== 'spotted' });
      if (kind !== 'soft') puffs.push({ x, y, at: now, kind: 'noise' });
      heard = { x, y, at: now };
      if (kind === 'crash') {
        sfx.crash();
        puffs.push({ x, y, at: now, kind: 'splat', size: 1 });
        Object.assign(jolt, { at: now, by: 9 });
        buzz(200);
      } else if (kind === 'soft') {
        sfx.soft();
        puffs.push({ x, y, at: now, kind: 'dust' }, { x, y, at: now, kind: 'splat', size: 0.62 });
      } else if (kind === 'creak') sfx.creak();
      else if (kind === 'squeak') sfx.squeak(mine);
      else if (kind === 'spotted') {
        sfx.spotted(mine);
        sfx.clang(mine);
        if (mine) buzz(160);
      } else if (kind === 'bonk') sfx.bonk(false);
      else if (who === '1') sfx.woof();
      else sfx.meow();
    } else if (e[0] === 'p') {
      const s = house.slots[e[1]];
      sfx.place();
      puffs.push({ x: s.x, y: s.y, at: now, kind: 'star' });
      floats.push({ x: s.x, y: s.y - 30, at: now, text: 'In place!', color: '#7be07b' });
    } else if (e[0] === 'c') {
      const [x, y] = house.cheese[e[1]];
      sfx.munch(e[2] === selfId());
      puffs.push({ x, y, at: now, kind: 'crumbs' });
      if (e[3] > 0) floats.push({ x, y: y - 18, at: now, text: `−${e[3]} noise`, color: '#7be07b' });
      else if (e[2] === selfId()) floats.push({ x, y: y - 18, at: now, text: 'Yum!', color: SUN });
    } else if (e[0] === 'f') {
      const m = view?.mice.find((o) => o.id === e[1]);
      const [who, by] = [e[1] === selfId(), e[2] === selfId()];
      if (!who) sfx.free(by);
      if (m) {
        puffs.push({ x: m.x, y: m.y, at: now, kind: 'star' });
        floats.push({ x: m.x, y: m.y - 34, at: now, text: who ? `${nameOf(e[2])} let you out!` : by ? `You freed ${nameOf(e[1])}!` : 'Free!', color: '#7be07b' });
      }
    } else flags.add(e[1]);
  }
  function playEvents(now: number): void {
    const { events } = live;
    const tick = view?.tick ?? 0;
    for (let i = 0; i < events.length; ) {
      if (events[i].tick > tick) {
        i++;
        continue;
      }
      const { e, tick: at } = events[i];
      events.splice(i, 1);
      if (tick - at < 60 || e[0] === 'o') onEvent(e, now); // (old news, after a stall or a hidden tab, is not played)
    }
  }

  // ---- one frame

  function gait(id: string, x: number, y: number, dt: number, step: number, face?: number): { a: number; stride: number; walk: number } {
    let g = gaits.get(id);
    if (!g) gaits.set(id, (g = { x, y, a: 0, stride: 0, walk: 0 }));
    const dx = x - g.x;
    const dy = y - g.y;
    const moved = Math.hypot(dx, dy);
    const pace = moved < 60 ? moved / Math.max(1, dt) : 0;
    g.x = x;
    g.y = y;
    g.stride += pace * dt * step;
    g.walk += (Math.min(1, pace / 0.1) - g.walk) * Math.min(1, dt / 90);
    const want = face ?? (pace > 0.02 ? Math.atan2(dy, dx) : g.a);
    g.a += Math.atan2(Math.sin(want - g.a), Math.cos(want - g.a)) * Math.min(1, dt / 70);
    return g;
  }

  function scene(now: number, dt: number): Scene {
    const v = view!;
    const mineIs = selfId();
    const n = filled();
    const ours = own?.hold ?? -1;
    // what we hold goes where our own mouse has it, and so does whoever else has hold of it
    const held = ours >= 0 && own ? { x: me.x - own.ox, y: me.y - own.oy } : null;
    const near = own && own.live && ours < 0 && own.stun <= 0 && own.cage <= 0 ? toHand(me, things()) : -1;
    const items: SceneItem[] = [];
    v.items.slice(0, house.items.length).forEach((o, i) => {
      const { kind } = house.items[i];
      const on = v.mice.filter((m) => m.hold === i && m.id !== mineIs).length + (ours === i ? 1 : 0);
      const need = needOf(kind, crew());
      // (placed already, as far as our own mouse knows, but not yet as the others are drawn)
      const at = ours === i && held ? held : o;
      items.push({ kind, x: at.x, y: at.y, placed: o.slot >= 0, held: o.slot >= 0 || !on ? 'no' : on >= need ? 'lift' : 'drag', near: near === i, on, need });
    });
    // (nobody so much as trembles while the light is on)
    const lit = lightAt(v.stir) === 'on';
    const dog = v.pets[DOG];
    const heaving = dog.need === NEED_HEAVE && dog.actMs > 0;
    const lifeOf = (id: string, x: number, y: number, hold: number, i: number): Pick<SceneMouse, 'stretch' | 'blink' | 'strain'> => {
      let life = mouseLife.get(id);
      if (!life) mouseLife.set(id, (life = new MouseLife()));
      const heavy = hold >= 0 && needOf(house.items[hold].kind, crew()) > 1;
      return { stretch: life.frame(hold >= 0, dt), blink: blinking(now, i * 5 + 2), strain: !lit && (heavy || (heaving && hold < 0 && Math.hypot(x - dog.x, y - dog.y) <= HEAVE_R)) };
    };
    const mice: SceneMouse[] = [];
    for (const m of v.mice) {
      if (m.id === mineIs && own) continue;
      const it = v.items[m.hold];
      const at = it && held && m.hold === ours ? { x: held.x + m.x - it.x, y: held.y + m.y - it.y } : m;
      const face = it ? Math.atan2(it.y - m.y, it.x - m.x) : undefined;
      mice.push({ ...at, ...gait(m.id, at.x, at.y, dt, 0.16, face), x: at.x, y: at.y, color: player(m.id)?.color ?? '#ccc', name: nameOf(m.id), self: false, stun: (m.flags & M_STUN) !== 0, away: (m.flags & M_AWAY) !== 0, cage: m.cage, ...lifeOf(m.id, at.x, at.y, m.hold, mice.length) });
    }
    if (own) {
      const g = gait(mineIs, me.x, me.y, dt, 0.16, held ? Math.atan2(-own.oy, -own.ox) : Math.hypot(own.ix, own.iy) > 0.1 ? Math.atan2(own.iy, own.ix) : undefined);
      mice.push({ ...g, x: me.x, y: me.y, color: player(mineIs)?.color ?? SUN, name: '', self: true, stun: own.stun > 0, away: false, cage: own.cage, ...lifeOf(mineIs, me.x, me.y, ours, mice.length) });
    }
    const pets = ([CAT, DOG] as const).map((k: Kind): ScenePet => {
      const p = v.pets[k];
      const g = gait(`pet${k}`, p.x, p.y, dt, 0.11, p.a);
      const wants = p.need === NEED_HEAVE ? null : p.need > 100 ? 'mice' : p.need > 0 ? (house.slots[p.need - 1]?.takes ?? null) : null;
      const as: Omit<ScenePet, keyof PetLook> = { x: p.x, y: p.y, a: p.a, up: p.up, stride: g.stride, walk: p.act === ACT_WALK ? g.walk : 0, act: p.act, actMs: p.actMs, wants };
      return { ...as, ...petLife[k].frame(as, now, dt, heard, lit || (live.snap?.noise ?? 0) > 70) };
    }) as [ScenePet, ScenePet];

    const needs = v.pets.map((p) => p.need);
    const holding = ours >= 0 ? house.items[ours].kind : null;
    const slots: Scene['slots'] = [];
    house.slots.forEach((s, i) => n[i] < s.n && slots.push({ x: s.x, y: s.y, kind: s.takes, left: s.n - n[i], now: needs.includes(1 + i), mine: holding === s.takes }));
    const pads: ScenePad[] = house.pads.map((p, i) => ({ x: p.x, y: p.y, r: p.r, on: v.pads[i] ?? 0, need: padNeed(p, crew()), now: needs.includes(101 + i), k: -1, good: p.door === undefined && house.clock && needs.includes(101 + i) ? goodMoment(house, playMs()) : null }));
    if (needs[DOG] === NEED_HEAVE) {
      const d = v.pets[DOG];
      const on = v.mice.filter((m) => m.hold < 0 && m.cage <= 0 && Math.hypot(m.x - d.x, m.y - d.y) <= HEAVE_R).length;
      pads.push({ x: d.x, y: d.y, r: HEAVE_R, on, need: heaveNeed(crew()), now: true, k: Math.min(1, d.actMs / HEAVE_MS), good: null });
      if (on >= heaveNeed(crew()) && now - heaveAt > 420) {
        heaveAt = now;
        sfx.heave();
      }
    }
    doors.forEach((k, i) => (doors[i] = k + (((v.open >> i) & 1) - k) * Math.min(1, dt / 90)));

    // a prize in a dog's mouth sheds a little as it goes
    const { x: px, y: py, state } = v.prize;
    if (state === PRIZE_CARRIED && Math.hypot(px - crumbAt.x, py - crumbAt.y) > 38) {
      crumbAt = { x: px, y: py };
      puffs.push({ x: px, y: py + 8, at: now, kind: 'crumbs', size: 0.4 });
    }
    for (let i = puffs.length - 1; i >= 0; i--) if (now - puffs[i].at > PUFF_MS[puffs[i].kind]) puffs.splice(i, 1);
    if (puffs.length > PUFFS_MAX) puffs.splice(0, puffs.length - PUFFS_MAX);
    for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].at > FLOAT_MS) floats.splice(i, 1);

    let trail: Scene['trail'] = null;
    const pointers: Pointer[] = [];
    const goal = holding && held ? slots.filter((s) => s.kind === holding).sort((a, b) => Number(b.now) - Number(a.now) || Math.hypot(a.x - held.x, a.y - held.y) - Math.hypot(b.x - held.x, b.y - held.y))[0] : undefined;
    if (goal && held) {
      // the way round the furniture, as Obie would find it: worked out a few times a second
      if (now - wayAt > 160) {
        wayAt = now;
        way = [];
        let at = { x: held.x, y: held.y };
        for (let i = 0; i < 14 && Math.hypot(goal.x - at.x, goal.y - at.y) > 8; i++) {
          const next = heading(house, at.x, at.y, goal, ITEMS[holding!].r + 2);
          if (Math.hypot(next.x - at.x, next.y - at.y) < 1) break;
          way.push((at = { x: next.x, y: next.y }));
        }
      }
      trail = [held, ...way];
      pointers.push({ x: goal.x, y: goal.y, color: '#7be07b', text: 'Here' });
    } else if (own && own.cage <= 0) {
      const stuck = mice.filter((m) => !m.self && m.cage > 1500).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
      if (stuck) pointers.push({ x: stuck.x, y: stuck.y, color: '#ff9bd2', text: 'Rescue!' });
      for (const k of [CAT, DOG] as const) {
        const need = needs[k];
        if (need === NEED_HEAVE) pointers.push({ x: v.pets[DOG].x, y: v.pets[DOG].y, color: SUN, text: 'Heave!' });
        else if (need > 100) pointers.push({ ...house.pads[need - 101], color: SUN, text: 'Mice!' });
        else if (need > 0) {
          const want = house.slots[need - 1].takes;
          const it = items.filter((o) => o.kind === want && !o.placed).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
          if (it) pointers.push({ x: it.x, y: it.y, color: SUN, text: `The ${ITEMS[want].name}` });
        }
      }
    }
    const lamp = lightAt(v.stir);
    // a crack that widens while the stairs creak, all of it in a quarter of a second (well inside `LIGHT_GRACE_MS`), and then the dark again
    if (lamp === 'warn') landing.open = 0.055 * (v.stir / WARN_MS);
    else if (lamp === 'on') landing.open = Math.max(landing.open, 0.055 + 0.945 * (1 - (1 - Math.min(1, (v.stir - WARN_MS) / 240)) ** 2));
    // (whoever is coming down passes in front of it, a step at a time)
    const step = lamp === 'warn' ? 0.72 + 0.28 * Math.abs(Math.sin((v.stir / WARN_MS) * Math.PI * 3)) : lamp === 'on' ? 1 : 0;
    landing.k += (step - landing.k) * Math.min(1, dt / (lamp === 'off' ? 170 : 60));
    const since0 = now - jolt.at;
    const shake = since0 >= 0 && since0 < 420 && !reducedMotion() ? (jolt.by * (1 - since0 / 420) ** 2) / cam.scale : 0;
    const strikes = house.clock ? chimeAt(house, playMs()) : null;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    return {
      now, view: { cw, ch, scale: cam.scale, x: cam.x + Math.sin(since0 / 17) * shake, y: cam.y + Math.sin(since0 / 13 + 1) * shake, sharp: zoom(cw, ch) }, dpr: dynRes.dpr(cw, ch), house, pets, mice, items, slots, pads, doors,
      bare: house.boards.map((b) => n[b.slot] < 1),
      prize: { ...v.prize, wobble: v.pets[CAT].act === ACT_NUDGE && v.prize.state === PRIZE_UP },
      cheese: [...(live.snap?.cheese ?? '')].map((c) => c === '1'),
      vac: vacAt(house, own ? own.tick : v.tick),
      chime: strikes ? { on: strikes.on, k: strikes.on ? 1 : 1 - Math.min(1, strikes.ms / 13500) } : null,
      fridgeOpen: !!house.fridge && flags.has(house.fridge),
      landing, wide: !isSeated(), trim: dynRes.slow(), lively: decorated(dynRes.slow()), trail, puffs, floats, pointers,
    };
  }

  // ---- the camera: near enough to see your own whiskers, and the whole house for a TV

  const fitAll = (cw: number, ch: number): number => Math.min(cw / (HOUSE_W + 60), (ch - 64) / (HOUSE_H + 60));
  const zoom = (cw: number, ch: number): number => {
    const small = Math.min(cw, ch);
    return isSeated() ? Math.max(fitAll(cw, ch), Math.min(0.95, small / (small >= 520 ? 860 : cw > ch ? 680 : 600))) : fitAll(cw, ch);
  };
  function look(cw: number, ch: number, dt: number): void {
    const want = zoom(cw, ch);
    const first = cam.scale === 0;
    cam.scale = first ? want : cam.scale + (want - cam.scale) * (1 - Math.exp(-dt / 200));
    let { x, y } = own ? me : { x: HOUSE_W / 2, y: HOUSE_H / 2 };
    // not far past the walls, and the whole house in the middle when it all fits
    const hw = cw / 2 / cam.scale;
    const hh = ch / 2 / cam.scale;
    const [left, right, top, bottom] = [-30 + hw, HOUSE_W + 30 - hw, -30 - 52 / cam.scale + hh, HOUSE_H + 30 - hh];
    x = left > right ? HOUSE_W / 2 : Math.max(left, Math.min(right, x));
    y = top > bottom ? (top + bottom) / 2 : Math.max(top, Math.min(bottom, y));
    const k = first ? 1 : 1 - Math.exp(-dt / 120);
    cam.x += (x - cam.x) * k;
    cam.y += (y - cam.y) * k;
  }

  // ---- the words

  function hintFor(): string {
    if (!own?.live || !view || live.snap?.end) return '';
    if (own.cage > 0) return own.cage > CAGE_MS ? 'Caught!' : 'Caught! A friend can free you';
    if (view.stir >= 0) return lightAt(view.stir) === 'on' ? 'Not a whisker…' : 'Somebody is up: get ready to keep still';
    const n = filled();
    if (own.hold >= 0) {
      const { kind } = house.items[own.hold];
      const on = view.mice.filter((m) => m.hold === own!.hold && m.id !== selfId()).length + 1;
      const need = needOf(kind, crew());
      if (on < need) return `Too heavy for ${on === 1 ? 'one' : on}: it scrapes! Get ${need - on} more on it`;
      return house.slots.some((s, i) => s.takes === kind && n[i] < s.n) ? `Follow the dots to its outline` : 'Nobody needs this one now: LET GO';
    }
    const [cat, dog] = view.pets;
    if (dog.need === NEED_HEAVE) return 'It is stuck! Everybody round Obie: HEAVE!';
    for (const p of [cat, dog]) {
      const who = PET_NAMES[p === cat ? CAT : DOG];
      if (p.need > 100) {
        const pad = house.pads[p.need - 101];
        if (pad.door !== undefined) return `${who} is at the door: stand in the ring to hold it open`;
        return goodMoment(house, playMs()) ? 'NOW! Stand in the ring!' : 'Wait by the ring until just before the clock strikes';
      }
      if (p.need > 0) {
        const s = house.slots[p.need - 1];
        return s.id === 'soft' ? `Quick! Something soft under ${PRIZE_NAME[house.prize]}, or it will CRASH` : `${who} needs the ${ITEMS[s.takes].name}`;
      }
    }
    if (view.prize.state > PRIZE_UP) return n.some((k, i) => k < house.slots[i].n && house.slots[i].takes === 'mat') ? 'Cover the squeaky boards before Obie gets there' : '';
    const stuck = view.mice.find((m) => m.id !== selfId() && m.cage > 1500);
    if (stuck) return `${nameOf(stuck.id)} is in the cage: touch it to let them out`;
    if (live.snap!.noise > 45) return live.snap!.cheese.includes('1') ? 'It is getting loud: TIPTOE, and eat some cheese' : 'It is getting loud: TIPTOE!';
    if (toHand(me, things()) >= 0) return 'GRAB it, and carry it to its outline';
    return n.some((k, i) => k < house.slots[i].n) ? 'Find something with an outline waiting for it' : 'All set. Save the cheese for when it gets loud';
  }

  function labels(now: number): void {
    const snap = live.snap;
    if (!snap || !view) return;
    const ahead = own ? Math.max(0, (own.tick - view.tick) * TICK_MS) : 0;
    const c = snap.cd > 0 ? Math.ceil(Math.max(0, snap.cd - since(now) - ahead) / 1000) : 0;
    if (c !== shownCount) {
      if (c > 0 && c <= 3) sfx.count();
      else if (c === 0 && shownCount > 0) sfx.go();
      card.classList.toggle('gone', c === 0);
      card.lastElementChild!.textContent = c > 0 ? String(c) : '';
      shownCount = c;
    }
    const inCage = !!own && own.cage > 0;
    if (cageWas && !inCage) {
      sfx.free(true);
      buzz(30);
    }
    cageWas = inCage;
    // the light, and the clock, are heard as well as seen
    const lamp = lightAt(view.stir);
    if (lamp !== lightWas) {
      if (lamp === 'warn') sfx.stairs();
      else if (lamp === 'on') sfx.light();
      lightWas = lamp;
    }
    const end = snap.end;
    const chime = !!house.clock && chimeAt(house, playMs()).on && !snap.cd;
    if (chime && now - dongAt > 1100) {
      dongAt = now;
      sfx.dong();
    }
    const text = end === 'home' ? 'Home! 🎉' : end === 'woke' ? 'WHO’S THERE?!' : end === 'dawn' ? 'The sun is up!' : lamp === 'warn' ? 'Shh… the stairs!' : lamp === 'on' ? 'FREEZE!' : chime ? 'DONG! Nobody can hear you' : '';
    if (banner.textContent !== text) {
      banner.textContent = text;
      banner.className = `banner${lamp === 'on' || end === 'woke' ? ' hot' : lamp === 'warn' ? ' warn' : chime || end === 'home' ? ' good' : ''}`;
      if (chime && !chimeWas) buzz(30);
      chimeWas = chime;
    }
    if (now - hudAt < 100) return;
    hudAt = now;
    fill.style.width = `${snap.noise.toFixed(1)}%`;
    meter.classList.toggle('hot', snap.noise > 70);
    const secs = Math.ceil(leftMs() / 1000);
    clockEl.textContent = `🌙 ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    clockEl.classList.toggle('late', secs <= 20);
    const n = filled();
    const needs = view.pets.map((p) => p.need);
    const mark = (li: HTMLElement | null, done: boolean, urgent: boolean): void => {
      li?.classList.toggle('done', done);
      li?.classList.toggle('now', urgent && !done);
    };
    jobs.forEach((li, i) => {
      const s = house.slots[i];
      mark(li, n[i] >= s.n, needs.includes(1 + i));
      const said = s.n > 1 ? `${s.job} (${n[i]}/${s.n})` : s.job;
      if (li.textContent !== said) li.textContent = said;
    });
    mark(signalJob, view.prize.state > PRIZE_UP, needs.includes(101 + signalAt));
    // a phone has room for the next three only: what an animal is waiting for, then the plan's order
    [...jobs].filter((li) => !li.classList.contains('done')).sort((a, b) => Number(b.classList.contains('now')) - Number(a.classList.contains('now'))).forEach((li, i) => li.classList.toggle('later', i >= 3));
    list.classList.toggle('all', jobs.every((li) => li.classList.contains('done')) && (!signalJob || signalJob.classList.contains('done')));
    mark(lastJob, view.prize.state === PRIZE_HOME, view.prize.state > PRIZE_UP);
    const tell = hintFor();
    if (hint.textContent !== tell) hint.textContent = tell;
    hint.classList.toggle('now', /!/.test(tell) && view.stir < 0 && !(own && own.cage > 0));
    pressBtn.hidden = quietBtn.hidden = !own;
    if (own) {
      const near = own.hold < 0 && toHand(me, things()) >= 0;
      pressWord.textContent = own.hold >= 0 ? 'LET GO' : 'GRAB';
      pressBtn.classList.toggle('idle', own.cage > 0 || (own.hold < 0 && !near));
    }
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
    if (!view || !store.state || view.items.length !== house.items.length) return;
    const edge = edgeNow(now);
    own = edge !== null && live.snap?.me ? pred.advance(edge, now) : null;
    if (own) me = { x: own.x + own.errX, y: own.y + own.errY };
    pushStick(now);
    if (netMeterShown()) {
      const t = pred.net;
      setNetExtra('mouse', `lead ${pred.leadMs.toFixed(0)} ms · late ${pred.late}× · put right ${t.corrections}× (last ${t.last.toFixed(1)}, worst ${t.worst.toFixed(1)}, big ${t.big}×) · carrying together ${t.shared}×`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
    }
    playEvents(now);
    look(cw, ch, dt);
    draw(scene(now, dt));
    if (netMeterShown()) setNetExtra('draw', renderer.info());
    labels(now);
    trace.work(performance.now() - began);
  }
  const guarded = frameGuard(frame);
  raf = requestAnimationFrame(guarded);
  // a new night starts the mouse afresh
  pred.reset(house);
  pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
  live.events.length = 0;

  // what the lag run reads (see scripts/lagcheck.mjs), when the page was asked for it
  if (new URLSearchParams(location.search).has('debug')) {
    /** What a sensible mouse would do now: a way to go, and whether to press. */
    const aim = (): { dx: number; dy: number; press: boolean; what: string } => {
      const still = { dx: 0, dy: 0, press: false, what: 'still' };
      if (!own?.live || !view || own.stun > 0 || own.cage > 0 || view.stir >= 0) return still;
      const to = (x: number, y: number, what: string, r = MOUSE_R + 3, from = me): typeof still => {
        const p = heading(house, from.x, from.y, { x, y }, r);
        return Math.hypot(p.x - from.x, p.y - from.y) < 7 ? { ...still, what } : { dx: p.x - from.x, dy: p.y - from.y, press: false, what };
      };
      const n = filled();
      const all = things();
      if (own.hold >= 0) {
        const it = house.items[own.hold];
        const i = house.slots.findIndex((s, k) => s.takes === it.kind && n[k] < s.n);
        if (i < 0) return { ...still, press: true, what: 'drop' };
        return to(house.slots[i].x, house.slots[i].y, 'carry', ITEMS[it.kind].r + 2, { x: me.x - own.ox, y: me.y - own.oy });
      }
      const [cat, dog] = view.pets;
      if (dog.need === NEED_HEAVE) return to(dog.x + 55, dog.y + 30, 'heave');
      const pad = [cat, dog].find((p) => p.need > 100);
      if (pad) {
        const p = house.pads[pad.need - 101];
        return to(p.x, p.y + (p.door === undefined && !goodMoment(house, playMs()) ? p.r + 40 : 0), 'pad');
      }
      const stuck = view.mice.find((m) => m.cage > 3000 && Math.hypot(m.x - me.x, m.y - me.y) < 400);
      if (stuck) return to(stuck.x, stuck.y, 'free');
      let best = -1;
      let bestD = Infinity;
      all.forEach((it, i) => {
        const d = Math.hypot(it.x - me.x, it.y - me.y);
        const busy = view!.mice.filter((m) => m.hold === i).length >= needOf(it.kind, crew());
        if (it.slot < 0 && !busy && d < bestD && house.slots.some((s, k) => s.takes === it.kind && n[k] < s.n)) [best, bestD] = [i, d];
      });
      if (best >= 0) return bestD < ITEMS[all[best].kind].r + 34 ? { ...still, press: true, what: 'grab' } : to(all[best].x, all[best].y, 'fetch');
      const c = house.cheese.findIndex((_, i) => live.snap?.cheese[i] === '1');
      return c >= 0 ? to(house.cheese[c][0], house.cheese[c][1], 'cheese') : still;
    };
    (window as unknown as Record<string, unknown>).snack = {
      get phase() {
        return store.state?.phase ?? '';
      },
      get riding() {
        return !!own && store.state?.phase === 'play';
      },
      get round() {
        return store.state?.tries ?? 0;
      },
      get night() {
        return store.state?.night ?? 0;
      },
      get own() {
        return own;
      },
      get aim() {
        return aim();
      },
      get view() {
        return view;
      },
      get light() {
        return view ? lightAt(view.stir) : 'off';
      },
      get hint() {
        return hint.textContent;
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
        get shared() {
          return pred.net.shared;
        },
        get late() {
          return pred.late;
        },
        get lead() {
          return pred.leadMs;
        },
      },
    };
  }

  return {
    el,
    update() {
      watching.hidden = isSeated();
      watching.textContent = player(selfId())?.watcher ? 'Watching' : 'The crew is full: you are next in.';
      hudAt = 0;
    },
    visible(on: boolean) {
      // a hidden tab is not a player: let go of everything, and start again from the mouse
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
      input.destroy();
      live.onDid = null;
    },
  };
}
