/** A round being ridden: one canvas for the floor, a few floating labels over it, one frame loop. */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock } from '@tggame/base/client/clock';
import { h, reducedMotion } from '@tggame/base/client/dom';
import { createFpsLine } from '@tggame/base/client/fps';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { createTrace } from '@tggame/base/client/trace';
import { BUST_COST, ERASE_FADE_MS, FLAG_BOOST, FLAG_BUST, FLAG_SLIP } from '../../../shared/src/constants';
import { DX, DY } from '../../../shared/src/sim';
import type { How } from '../../../shared/src/types';
import { VOID, drawAhead, drawBike, drawFloor, drawLine } from '../art';
import { buzz, sfx } from '../audio';
import { createInput } from '../input';
import { live, type Drawn, type FloorEvent, type Frame } from '../live';
import { isSeated, player, send, store, swipes } from '../store';
import type { Screen } from './index';

type Spark = { x: number; y: number; vx: number; vy: number; at: number; life: number; color: string };

/** Cells are never drawn smaller than this; on a small screen the camera follows the bike instead. */
const MIN_CELL_PX = 9;

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

export function playScreen(): Screen {
  const canvas = h('canvas');
  const ctx = canvas.getContext('2d')!;
  const board = h('div', { class: 'board' });
  const feed = h('div', { class: 'feed' });
  const count = h('div', { class: 'count' });
  const alarm = h('div', { class: 'alarm', hidden: true });
  const status = h('div', { class: 'watching', hidden: true });
  const fill = h('i');
  const bar = h('div', { class: 'energy' }, fill, h('b'));
  const boostBtn = h('button', { class: 'pad boost', type: 'button' }, 'BOOST', h('small', null, 'hold'));
  const bustBtn = h('button', { class: 'pad bust', type: 'button' }, 'BUST', h('small', null, 'half a bar'));
  /** On a touch screen, while the bikes stand: tap to turn, or swipe. Remembered on this device. */
  const steer = h('button', { class: 'steer', type: 'button', onclick: () => (swipes.set(!swipes.get()), nameSteer()) });
  const nameSteer = (): void => void (steer.textContent = swipes.get() ? 'Steering: swipe' : 'Steering: tap left / right');
  nameSteer();
  const hud = h('div', { class: 'hud' }, h('div', { class: 'corner' }, board, feed), steer, count, alarm, status, bar, boostBtn, bustBtn);
  const el = h('section', { class: 'screen play' }, canvas, hud);

  /**
   * The camera, in cells as they lie on the screen. On a tall screen the (wide) floor is shown
   * turned a quarter turn clockwise (`turned`), so a phone held upright sees as much of it as it can.
   */
  const view = { x: 0, y: 0, k: MIN_CELL_PX, cw: 1, ch: 1, follow: false, ready: false, turned: false };
  /** Where a spot on the floor lies on the screen, in cells. */
  const sx = (wx: number, wy: number): number => (view.turned ? live.h - wy : wx);
  const sy = (wx: number, wy: number): number => (view.turned ? wx : wy);
  const sparks: Spark[] = [];
  const calmMotion = reducedMotion();
  let raf = 0;
  let last = performance.now();
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  /** The heartbeat the log catcher reads while the DEBUG switch is on: frames, pixels, step, line. */
  const trace = createTrace(() => ({ canvas: `${canvas.width}×${canvas.height}`, tier: dynRes.tier() }));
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
    // a swipe or an arrow key points across the screen, which may not be how the floor lies
    face(d: number): void {
      turnTo(view.turned ? (d + 3) % 4 : d);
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
  const input = createInput(el, controls, swipes.get);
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
    const fit = Math.min(cw / (fw + 2), ch / (fh + 2));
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
      const halfH = ch / view.k / 2;
      tx = halfW * 2 >= fw + 2 ? fw / 2 : Math.min(fw + 1 - halfW, Math.max(halfW - 1, tx));
      ty = halfH * 2 >= fh + 2 ? fh / 2 : Math.min(fh + 1 - halfH, Math.max(halfH - 1, ty));
    }
    const pull = view.ready ? Math.min(1, dt * 5) : 1;
    view.x += (tx - view.x) * pull;
    view.y += (ty - view.y) * pull;
    view.ready = true;
  }

  // ---- drawing

  function draw(now: number, dt: number): void {
    const { cw, ch, k } = view;
    const dpr = canvas.width / cw;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = VOID;
    ctx.fillRect(0, 0, cw, ch);
    if (live.seq < 0) return;

    let jx = 0;
    let jy = 0;
    if (now < shakeUntil) {
      jx = (Math.random() - 0.5) * shakeBy;
      jy = (Math.random() - 0.5) * shakeBy;
    }
    const ox = cw / 2 - view.x * k + jx;
    const oy = ch / 2 - view.y * k + jy;
    if (view.turned) {
      ctx.setTransform(0, dpr * k, -dpr * k, 0, dpr * (ox + live.h * k), dpr * oy);
      drawFloor(ctx, live.w, live.h, live.blocks, live.ring, k, -oy / k, live.h - (cw - ox) / k, (ch - oy) / k, live.h + ox / k);
    } else {
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
      drawFloor(ctx, live.w, live.h, live.blocks, live.ring, k, -ox / k, -oy / k, (cw - ox) / k, (ch - oy) / k);
    }

    const me = selfId();
    const riding = shown?.bikes ?? [];
    const counting = !!shown && live.countdown(shown.tipMs) > 0;
    // the lines of whoever is out, then the lines being ridden, with the way ahead of the others
    for (const l of live.lines.values()) {
      if (!l.dead) continue;
      const alpha = 0.5 * (l.goneAt ? 1 - (now - l.goneAt) / ERASE_FADE_MS : 1);
      if (alpha > 0) drawLine(ctx, l.pts, l.pts[l.pts.length - 2] + 0.5, l.pts[l.pts.length - 1] + 0.5, colorOf(l.id), k, alpha);
    }
    for (const b of riding) {
      if (b.ahead) drawAhead(ctx, b.x, b.y, b.ahead, b.tipX, b.tipY, colorOf(b.id), k);
      drawLine(ctx, b.pts, b.x, b.y, colorOf(b.id), k, 1, b.more);
    }
    for (const b of riding) {
      drawBike(ctx, b.x, b.y, b.dir, colorOf(b.id), k, {
        boost: !!(b.flags & FLAG_BOOST),
        bust: !!(b.flags & FLAG_BUST),
        slip: !!(b.flags & FLAG_SLIP),
        mine: b.mine && counting,
        t: now,
      });
    }

    // what is left of our skid, round the bike, while it stands at something
    const me0 = shown?.me;
    if (me0?.held && store.state?.phase === 'play') {
      const r = Math.max(1.5, 16 / k);
      ctx.lineWidth = Math.max(0.3, 3 / k);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.beginPath();
      ctx.arc(me0.x, me0.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = me0.skid > 0.35 ? '#fff' : '#ff3d6e';
      ctx.beginPath();
      ctx.arc(me0.x, me0.y, r, -Math.PI / 2, -Math.PI / 2 + me0.skid * Math.PI * 2);
      ctx.stroke();
    }

    // sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      const age = (now - s.at) / s.life;
      if (age >= 1) {
        sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.94;
      s.vy *= 0.94;
      const size = Math.max(0.3, 3 / k) * (1 - age);
      ctx.globalAlpha = 1 - age;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;

    // names over the bikes, and everything else that is measured in pixels
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '600 12px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const b of riding) {
      const label = b.mine ? (counting ? '▼ YOU' : '') : (player(b.id)?.name ?? '');
      if (!label) continue;
      ctx.fillStyle = b.mine ? '#fff' : colorOf(b.id);
      ctx.globalAlpha = b.mine ? 1 : 0.85;
      ctx.fillText(label, ox + sx(b.x, b.y) * k, oy + sy(b.x, b.y) * k - Math.max(k, 12) * 1.5);
    }
    ctx.globalAlpha = 1;
    if (view.follow) drawMap(me);
    if (now < flashUntil) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * ((flashUntil - now) / 260)})`;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  /** The whole floor, small, when the screen only shows part of it. */
  function drawMap(me: string): void {
    const fw = view.turned ? live.h : live.w;
    const fh = view.turned ? live.w : live.h;
    const m = Math.min(Math.min(150, view.cw * 0.34) / fw, 150 / fh);
    const mw = fw * m;
    const mh = fh * m;
    const mx = view.cw - mw - 8;
    const my = 8;
    const px = (wx: number, wy: number): number => mx + sx(wx, wy) * m;
    const py = (wx: number, wy: number): number => my + sy(wx, wy) * m;
    ctx.fillStyle = 'rgba(7, 4, 26, 0.8)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.fillStyle = 'rgba(124, 108, 255, 0.45)';
    for (const [bx, by, bw, bh] of live.blocks) {
      const x0 = px(bx, by + (view.turned ? bh : 0));
      ctx.fillRect(x0, py(bx, by), (view.turned ? bh : bw) * m, (view.turned ? bw : bh) * m);
    }
    ctx.lineJoin = 'round';
    for (const l of live.lines.values()) {
      if (l.goneAt) continue;
      const b = l.dead ? null : drawnOf(l.id);
      if (!l.dead && !b) continue;
      const pts = b ? [...l.pts, ...b.more] : l.pts;
      ctx.beginPath();
      ctx.moveTo(px(pts[0] + 0.5, pts[1] + 0.5), py(pts[0] + 0.5, pts[1] + 0.5));
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(px(pts[i] + 0.5, pts[i + 1] + 0.5), py(pts[i] + 0.5, pts[i + 1] + 0.5));
      const hx = b ? px(b.x, b.y) : 0;
      const hy = b ? py(b.x, b.y) : 0;
      if (b) ctx.lineTo(hx, hy);
      ctx.strokeStyle = colorOf(l.id);
      ctx.globalAlpha = l.dead ? 0.4 : 1;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (b) {
        ctx.fillStyle = l.id === me ? '#fff' : colorOf(l.id);
        ctx.fillRect(hx - 2, hy - 2, 4, 4);
      }
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = live.ring > 0 ? '#ff3d6e' : '#7c6cff';
    ctx.strokeRect(mx + live.ring * m, my + live.ring * m, mw - live.ring * 2 * m, mh - live.ring * 2 * m);
    // what the screen is showing
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx + (view.x - view.cw / view.k / 2) * m, my + (view.y - view.ch / view.k / 2) * m, (view.cw / view.k) * m, (view.ch / view.k) * m);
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

    // the bar and the two buttons
    const me = mine();
    steer.hidden = !me || left === 0;
    const toys = s.settings.boost || s.settings.bust;
    bar.hidden = !me || !toys;
    boostBtn.hidden = !me || !s.settings.boost;
    bustBtn.hidden = !me || !s.settings.bust;
    if (me && toys) {
      fill.style.width = `${Math.round(live.energy * 100)}%`;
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
    draw(now, dt);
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
