/** A round being ridden: one canvas for the floor, a few floating labels over it, one frame loop. */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock } from '@tggame/base/client/clock';
import { h, reducedMotion } from '@tggame/base/client/dom';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { createMotes, decorated } from '@tggame/base/client/gl/motes';
import { createTrace } from '@tggame/base/client/trace';
import { BUST_COST, ERASE_FADE_MS, FLAG_BOOST, FLAG_BRAKE, FLAG_BUST, FLAG_SLIP } from '../../../shared/src/constants';
import { DX, DY, heading } from '../../../shared/src/sim';
import type { How } from '../../../shared/src/types';
import { buzz, sfx } from '../audio';
import { createInput } from '../input';
import { live, type Drawn, type FloorEvent, type Frame } from '../live';
import { createGlRenderer } from '../gl/renderer';
import { drawMap, mapSize } from '../minimap';
import { floorX, floorY, type MapLine, type Scene, type SceneBike, type SceneLine, type Spark, type View } from '../scene';
import { isSeated, player, send, store } from '../store';
import type { Screen } from './index';

/** Cells are never drawn smaller than this; on a small screen the camera follows the bike instead. */
const MIN_CELL_PX = 9;
/** The little map is drawn again this often. */
const MAP_EVERY_MS = 100;

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
/** No points: a line that is over has none beyond its sure ones. */
const NONE: readonly number[] = [];

export function playScreen(): Screen {
  // the GPU draws the floor; a screen without one is told it cannot show the game
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;
  /** The little map of the whole floor, over the corner. */
  const mapPic = h('canvas');
  const mapBox = h('div', { class: 'minimap', hidden: true }, mapPic);
  let mapAt = 0;
  const board = h('div', { class: 'board' });
  const feed = h('div', { class: 'feed' });
  const count = h('div', { class: 'count' });
  const alarm = h('div', { class: 'alarm', hidden: true });
  const status = h('div', { class: 'watching', hidden: true });
  const fill = h('i');
  const bar = h('div', { class: 'energy' }, fill, h('b'));
  const boostBtn = h('button', { class: 'pad boost', type: 'button' }, 'BOOST', h('small', null, 'hold'));
  const bustBtn = h('button', { class: 'pad bust', type: 'button' }, 'BUST', h('small', null, 'half a bar'));
  /** On a touch screen: right, down, left, up, as they lie on the screen. The one straight back is the brake. */
  const arrows = h('div', { class: 'arrows', hidden: true }, [0, 1, 2, 3].map((d) => h('i', { class: `a${d}` })));
  const hud = h('div', { class: 'hud' }, h('div', { class: 'corner' }, board, feed), count, alarm, status, bar, arrows, boostBtn, bustBtn);
  const el = h('section', { class: 'screen play' }, renderer.canvas, mapBox, hud);
  const draw = guardDrawing(renderer, el);

  /**
   * The camera, in cells as they lie on the screen. On a tall screen the (wide) floor is shown
   * turned a quarter turn clockwise (`turned`), so a phone held upright sees as much of it as it can.
   */
  const view: View = { x: 0, y: 0, k: MIN_CELL_PX, cw: 1, ch: 1, follow: false, ready: false, turned: false };
  /** Where a spot on the floor lies on the screen, in cells. */
  const sx = (wx: number, wy: number): number => floorX({ view, h: live.h }, wx, wy);
  const sy = (wx: number, wy: number): number => floorY({ view }, wx, wy);
  const sparks: Spark[] = [];
  const motes = createMotes(140);
  let lively = true;
  /** The thumbs' end of the screen, in pixels: an upright phone keeps the floor clear of it, or can scroll it clear. */
  let foot = 0;
  const calmMotion = reducedMotion();
  let raf = 0;
  let last = performance.now();
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  /** The heartbeat the log catcher reads while the DEBUG switch is on: frames, pixels, step, line. */
  const trace = createTrace(() => ({ canvas: `${renderer.canvas.width}×${renderer.canvas.height} ${renderer.info()}`, tier: dynRes.tier() }));
  /** The floor as last worked out (`predict.ts`): where every bike and line is drawn. */
  let shown: Frame | null = null;
  let shakeUntil = 0;
  let shakeBy = 0;
  let flashUntil = 0;
  let shownCount = -1;
  let shownAlarm = '';
  let goTimer = 0;
  let boardAt = 0;
  let watching = '';
  let outLine = '';
  /** Our bike was standing at something in the last frame; when it last threw a spark there. */
  let wasHeld = false;
  let sparkAt = 0;

  const selfId = (): string => store.state?.selfId ?? '';
  const colorOf = (id: string): string => player(id)?.color ?? '#fff';
  const nameOf = (id: string): string => (id === selfId() ? 'You' : (player(id)?.name ?? 'Somebody'));
  /** Is our own bike still riding? */
  const mine = (): boolean => live.riding;
  /** Whoever is drawn under this id right now. */
  const drawnOf = (id: string): Drawn | null => shown?.bikes.find((b) => b.id === id) ?? null;

  live.selfId = isSeated() ? selfId() : '';

  // ---- steering

  /** Turn our bike to face `d` on the floor. */
  function turnTo(d: number): void {
    const turn = live.turn(d, performance.now(), clock.rtt);
    if (turn) send(turn);
  }
  const controls = {
    // an arrow points across the screen, which may not be how the floor lies
    face(d: number): boolean {
      const way = view.turned ? (d + 3) % 4 : d;
      if (!live.isBack(way)) return turnTo(way), false;
      if (!store.state?.settings.brake) return false;
      const brake = live.brake(true, performance.now(), clock.rtt);
      if (brake) {
        send(brake);
        if (live.energy < 0.03) sfx.nope();
        else sfx.brake();
      }
      return true;
    },
    ease(): void {
      const brake = live.brake(false, performance.now(), clock.rtt);
      if (brake) send(brake);
    },
    veer(side: -1 | 1): void {
      const d = live.side(side);
      if (d >= 0) turnTo(d);
    },
    boost(on: boolean): void {
      if (!store.state?.settings.boost || !mine()) return;
      send({ type: 'boost', on });
      boostBtn.classList.toggle('held', on);
      if (on) sfx.boost();
    },
    bust(): void {
      if (!store.state?.settings.bust || !mine() || store.state.phase !== 'play') return;
      const bust = live.bust(performance.now(), clock.rtt);
      if (!bust) return sfx.nope();
      send(bust);
    },
  };
  const input = createInput(el, arrows, controls);
  // pressed, not clicked: they must answer at once, and the press must not count as a tap on the floor
  boostBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    boostBtn.setPointerCapture(e.pointerId);
    controls.boost(true);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) boostBtn.addEventListener(type, () => controls.boost(false));
  bustBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    controls.bust();
  });

  // ---- things that happen on the floor

  function burst(x: number, y: number, color: string, n: number, speed: number): void {
    if (calmMotion) n = Math.ceil(n / 4);
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: now, life: 350 + Math.random() * 500, color: i % 3 === 0 ? '#fff' : color });
    }
  }

  /** Standing at the face of something: it screeches, and throws sparks until it is let go or out. */
  function skidding(now: number): void {
    const me = shown?.me;
    const held = !!me?.held && store.state?.phase === 'play';
    if (held && !wasHeld) sfx.skid();
    wasHeld = held;
    if (!held || !me || now - sparkAt < 45) return;
    sparkAt = now;
    burst(me.x + DX[me.dir] * 0.5, me.y + DY[me.dir] * 0.5, colorOf(me.id), 3, 7);
  }

  function say(...parts: (string | HTMLElement)[]): void {
    const line = h('p', null, ...parts);
    feed.append(line);
    while (feed.children.length > 4) feed.firstElementChild!.remove();
    setTimeout(() => line.remove(), 5000);
  }
  const who = (id: string): HTMLElement => h('b', { style: `color:${colorOf(id)}` }, nameOf(id));

  /** What went wrong, said to the rider it went wrong for. */
  function epitaph(how: How, by: string): string {
    switch (how) {
      case 'wall':
        return pick(['You found the wall.', 'The wall did not move.', 'That was a wall.']);
      case 'own':
        return pick(['You lapped yourself.', 'That line was yours.', 'Own goal.']);
      case 'line':
        return `${nameOf(by)} got there first.`;
      case 'headon':
        return `You and ${nameOf(by)} wanted the same square.`;
      default:
        return '';
    }
  }

  function onEvent(e: FloorEvent): void {
    const me = selfId();
    if (e.kind === 'turn') return sfx.turn();
    if (e.kind === 'bust') return sfx.bust(e.id === me);
    if (e.kind === 'shrink') return sfx.shrink();
    const b = e;
    const isMe = b.id === me;
    burst(b.x + 0.5 + DX[b.dir] * 0.5, b.y + 0.5 + DY[b.dir] * 0.5, colorOf(b.id), isMe ? 46 : 28, isMe ? 16 : 11);
    sfx.crash(isMe);
    if (lively) {
      const x = b.x + 0.5 + DX[b.dir] * 0.5;
      const y = b.y + 0.5 + DY[b.dir] * 0.5;
      motes.add(x, y, { kind: 'glow', color: '#fff', life: 260, r0: 4, r1: 9, alpha: 0.9 });
      motes.add(x, y, { kind: 'glow', color: colorOf(b.id), life: 700, r0: 6, r1: 12, alpha: 0.9 });
      motes.add(x, y, { kind: 'ring', color: colorOf(b.id), life: 520, r0: 1.2, r1: isMe ? 13 : 9, alpha: 0.9 });
      motes.burst(x, y, 12, 9, { kind: 'glow', color: colorOf(b.id), keep: 0.12, life: 800, r0: 1.1, r1: 0.4 });
    }
    if (!calmMotion) {
      shakeUntil = performance.now() + (isMe ? 420 : 180);
      shakeBy = isMe ? 9 : 3;
    }
    if (isMe) {
      buzz(220);
      flashUntil = performance.now() + 260;
      outLine = epitaph(e.how, e.by);
      boostBtn.classList.remove('held');
    } else if (e.by === me && e.how === 'line') sfx.point();
    switch (e.how) {
      case 'wall':
        say(who(b.id), pick([' found the wall', ' tested the wall. The wall won', ' ran out of floor']));
        break;
      case 'own':
        say(who(b.id), pick([b.id === me ? ' lapped yourself' : ' lapped themselves', ' tripped over that line again', ' scored an own goal']));
        break;
      case 'line':
        if (Math.random() < 0.5) say(who(e.by), pick([' cut off ', ' boxed in ', ' fenced off ']), who(b.id));
        else say(who(b.id), ' met a line of ', who(e.by));
        break;
      case 'headon':
        // one line for the pair
        if (b.id < e.by) say(who(b.id), ' and ', who(e.by), ' shared a square');
        break;
      case 'left':
        say(who(b.id), ' left the floor');
        break;
    }
    boardAt = 0;
  }
  live.onEvent = onEvent;

  // ---- camera

  function aimCamera(dt: number): void {
    const { cw, ch } = view;
    const turned = ch > cw * 1.15;
    if (turned !== view.turned) view.ready = false;
    view.turned = turned;
    const fw = turned ? live.h : live.w;
    const fh = turned ? live.w : live.h;
    // (kept once we are out and the arrows are gone, so that nothing jumps)
    if (arrows.offsetHeight) foot = arrows.offsetHeight + 24;
    const fit = Math.min(cw / (fw + 2), (turned ? ch - foot : ch) / (fh + 2));
    view.k = Math.max(fit, MIN_CELL_PX);
    view.follow = view.k > fit + 0.01;
    let tx = fw / 2;
    let ty = fh / 2;
    if (view.follow) {
      // our bike; once it is out, whoever we were already watching, or anybody still going
      let f = shown?.me ?? null;
      if (!f) {
        f = drawnOf(watching) ?? shown?.bikes[0] ?? null;
        watching = f?.id ?? '';
      }
      if (f) {
        // a little ahead of the bike, so there is more to see of where it is going
        const ax = f.x + DX[f.dir] * 3;
        const ay = f.y + DY[f.dir] * 3;
        tx = sx(ax, ay);
        ty = sy(ax, ay);
      }
      const halfW = cw / view.k / 2;
      tx = halfW * 2 >= fw + 2 ? fw / 2 : Math.min(fw + 1 - halfW, Math.max(halfW - 1, tx));
    }
    const halfH = ch / view.k / 2;
    const low = fh + 1 - halfH + foot / view.k;
    ty = halfH - 1 >= low ? (halfH - 1 + low) / 2 : Math.min(low, Math.max(halfH - 1, ty));
    const pull = view.ready ? Math.min(1, dt * 5) : 1;
    view.x += (tx - view.x) * pull;
    view.y += (ty - view.y) * pull;
    view.ready = true;
  }

  // ---- the frame, as plain facts

  /**
   * This frame as plain facts, for the renderer to draw (`scene.ts`). Everything that
   * changes with a frame happens here and nowhere else: the shake of a crash, sparks flying and
   * dying. A renderer only draws what it is handed.
   */
  function scene(now: number, dt: number, dpr: number): Scene {
    const { cw, ch, k } = view;
    lively = decorated(dynRes.slow());
    motes.step(dt * 1000);
    let jx = 0;
    let jy = 0;
    if (now < shakeUntil) {
      jx = (Math.random() - 0.5) * shakeBy;
      jy = (Math.random() - 0.5) * shakeBy;
    }
    const me = selfId();
    const riding = shown?.bikes ?? [];
    const counting = !!shown && live.countdown(shown.tipMs) > 0;
    // the lines of whoever is out, fading
    const dead: SceneLine[] = [];
    for (const l of live.lines.values()) {
      if (!l.dead) continue;
      const alpha = 0.5 * (l.goneAt ? 1 - (now - l.goneAt) / ERASE_FADE_MS : 1);
      if (alpha > 0) dead.push({ pts: l.pts, more: NONE, hx: l.pts[l.pts.length - 2] + 0.5, hy: l.pts[l.pts.length - 1] + 0.5, color: colorOf(l.id), alpha });
    }
    const bikes = riding.map((b): SceneBike => {
      const color = colorOf(b.id);
      // embers off a boost
      if (lively && b.flags & FLAG_BOOST && Math.random() < dt * 45) {
        motes.add(b.x - DX[b.dir] * 1.2, b.y - DY[b.dir] * 1.2, { kind: 'glow', color, vx: -DX[b.dir] * 3 + (Math.random() - 0.5) * 5, vy: -DY[b.dir] * 3 + (Math.random() - 0.5) * 5, keep: 0.2, life: 420, r0: 0.9, r1: 0.2 });
      }
      return {
        x: b.x,
        y: b.y,
        dir: b.dir,
        color,
        boost: !!(b.flags & FLAG_BOOST),
        brake: !!(b.flags & FLAG_BRAKE),
        bust: !!(b.flags & FLAG_BUST),
        slip: !!(b.flags & FLAG_SLIP),
        mine: b.mine && counting,
        label: b.mine ? (counting ? '▼ YOU' : '') : (player(b.id)?.name ?? ''),
        labelColor: b.mine ? '#fff' : color,
        labelAlpha: b.mine ? 1 : 0.85,
        line: { pts: b.pts, more: b.more, hx: b.x, hy: b.y, color, alpha: 1 },
        ahead: b.ahead,
        tipX: b.tipX,
        tipY: b.tipY,
      };
    });
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      if ((now - s.at) / s.life >= 1) {
        sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.94;
      s.vy *= 0.94;
    }
    // the whole floor, small, when the screen only shows part of it
    let map: MapLine[] | null = null;
    if (view.follow) {
      map = [];
      for (const l of live.lines.values()) {
        if (l.goneAt) continue;
        const b = l.dead ? null : drawnOf(l.id);
        if (!l.dead && !b) continue;
        const pts: number[] = [];
        for (const v of l.pts) pts.push(v + 0.5);
        if (b) {
          for (const v of b.more) pts.push(v + 0.5);
          pts.push(b.x, b.y);
        }
        map.push({ pts, head: !!b, color: colorOf(l.id), headColor: l.id === me ? '#fff' : colorOf(l.id), dead: l.dead });
      }
    }
    const me0 = shown?.me;
    return {
      now,
      view,
      dpr,
      started: live.seq >= 0,
      w: live.w,
      h: live.h,
      blocks: live.blocks,
      ring: live.ring,
      ox: cw / 2 - view.x * k + jx,
      oy: ch / 2 - view.y * k + jy,
      dead,
      bikes,
      skid: me0?.held && store.state?.phase === 'play' ? { x: me0.x, y: me0.y, left: me0.skid } : null,
      sparks,
      motes,
      lively,
      flash: now < flashUntil ? 0.5 * ((flashUntil - now) / 260) : 0,
      map,
    };
  }

  /** The little map over the corner: shown only while the camera follows, and drawn a few times a second. */
  function miniMap(sc: Scene, now: number): void {
    const want = sc.started && !!sc.map;
    if (mapBox.hidden === want) mapBox.hidden = !want;
    if (!want || now - mapAt < MAP_EVERY_MS) return;
    mapAt = now;
    const { mw, mh } = mapSize(sc);
    const k = Math.min(2, window.devicePixelRatio || 1);
    // (room for the edge's line, half of which is outside it)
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
    drawMap(m, sc, pad, pad);
  }

  // ---- labels

  function labels(now: number): void {
    const s = store.state;
    if (!s) return;
    // countdown
    // counted on our own bike's clock: it rides ahead of the snapshots, and sets off there
    const left = shown ? live.countdown(shown.tipMs) : 0;
    const c = Math.ceil(left / 1000);
    if (c !== shownCount) {
      if (c > 0) sfx.count();
      else if (shownCount > 0) sfx.go();
      count.replaceChildren(
        c > 0 ? h('span', null, c) : shownCount > 0 ? h('span', null, 'GO!') : '',
        c > 0 && s.round ? h('small', null, `Round ${s.round.no} · ${s.round.arena}`) : '',
      );
      clearTimeout(goTimer);
      if (c === 0) goTimer = window.setTimeout(() => count.replaceChildren(), 800);
      shownCount = c;
    }

    // the rim
    const calmLeft = shown ? live.calm(shown.tipMs) : Infinity;
    const warn = live.ring > 0 ? 'The walls are closing in!' : left === 0 && calmLeft < 5000 && live.seq >= 0 ? `Walls close in ${Math.max(1, Math.ceil(calmLeft / 1000))}…` : '';
    if (warn !== shownAlarm) {
      if (warn && (!shownAlarm || live.ring === 1)) sfx.alarm();
      shownAlarm = warn;
      alarm.textContent = warn;
      alarm.hidden = !warn;
      alarm.classList.toggle('on', live.ring > 0);
    }

    // the arrows, the bar and the two buttons
    const me = mine();
    arrows.hidden = !me;
    const own = live.own;
    if (own) {
      const back = String((heading(own) + (view.turned ? 3 : 2)) % 4);
      const brakes = s.settings.brake ? back : '';
      if (arrows.dataset.back !== brakes) arrows.dataset.back = brakes;
    }
    const toys = s.settings.boost || s.settings.bust || s.settings.brake;
    bar.hidden = !me || !toys;
    boostBtn.hidden = !me || !s.settings.boost;
    bustBtn.hidden = !me || !s.settings.bust;
    if (me && toys) {
      fill.style.width = `${Math.round(live.energy * 100)}%`;
      bar.classList.toggle('braking', !!((shown?.me?.flags ?? 0) & FLAG_BRAKE));
      bar.classList.toggle('half', s.settings.bust);
      bar.classList.toggle('low', live.energy < BUST_COST);
      bustBtn.classList.toggle('spent', live.energy < BUST_COST);
      bustBtn.classList.toggle('held', !!((shown?.me?.flags ?? 0) & FLAG_BUST));
    }

    // who is watching what
    const seated = isSeated();
    const text = !seated ? (player(store.state?.selfId)?.watcher ? 'Watching' : 'Watching. You ride from the next round.') : !me && live.seq >= 0 && shown ? `${outLine || 'You are out.'}${view.follow && watching ? ` Watching ${nameOf(watching)}.` : ''}` : '';
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;

    if (now - boardAt > 300) {
      boardAt = now;
      const riders = s.players.filter((p) => !p.spectator).sort((a, b) => b.score - a.score);
      board.replaceChildren(
        ...riders.map((p) => {
          const b = live.lines.get(p.id);
          const out = !b || b.dead;
          return h('span', { class: `${out ? 'out' : ''}${p.connected ? '' : ' away'}`, style: `--c:${p.color}` }, h('i'), p.id === s.selfId ? 'You' : p.name, h('b', null, p.score));
        }),
        s.round ? h('small', null, `first to ${s.round.target}`) : '',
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
    shown = live.frame(now, clock.rtt);
    if (netMeterShown()) {
      const n = live.net;
      setNetExtra('fps', fpsLine(rawMs));
      setNetExtra('lead', `${n.leadMs.toFixed(0)} ms · put back ${n.corrections}× (last ${n.lastCells.toFixed(1)}, worst ${n.worstCells.toFixed(1)} cells)`);
    }
    skidding(now);
    aimCamera(dt);
    // (by the canvas's own pixels, as it was sized just now)
    const sc = scene(now, dt, canvas.width / cw);
    draw(sc);
    if (netMeterShown()) setNetExtra('draw', renderer.info());
    miniMap(sc, now);
    labels(now);
  }
  raf = requestAnimationFrame(frame);

  return {
    el,
    update() {
      live.selfId = isSeated() ? selfId() : '';
      boardAt = 0;
    },
    destroy() {
      cancelAnimationFrame(raf);
      trace.stop();
      clearTimeout(goTimer);
      input.destroy();
      if (live.onEvent === onEvent) live.onEvent = null;
    },
  };
}
