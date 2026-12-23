/**
 * The climb: one canvas, a few labels over it, one frame loop. The same screen for a cat and for a
 * TV that only watches.
 *
 * Our own cat is drawn where the predictor has it, a little ahead of the server; everybody else
 * between two snapshots, a little behind it. The ledges are drawn at our own cat's tick, since it
 * stands on them; whoever else stands on one that moves is taken along to where it is drawn.
 */
import { createDynRes } from '@tggame/base/client/canvas';
import { clock as netClock } from '@tggame/base/client/clock';
import { h } from '@tggame/base/client/dom';
import { frameGuard } from '@tggame/base/client/frame';
import { createFpsLine } from '@tggame/base/client/fps';
import { guardDrawing, noGlScreen } from '@tggame/base/client/gl/guard';
import { netMeterShown, setNetExtra } from '@tggame/base/client/netMeter';
import { isTouchDevice } from '@tggame/base/platformer/controls';
import { climb, newPlan } from '../../../shared/src/climb';
import { HEARTBEAT_MS, PHYS, TICK_MS, TOWER_W, metres } from '../../../shared/src/constants';
import { DID_AIR_JUMP, DID_DROP, DID_JUMP, DID_LAND, bitsOf, heightOf, middleOf, type Cmd } from '../../../shared/src/sim';
import { TOWER, ledgeX } from '../../../shared/src/tower';
import { RUN_FRAMES, type Pose } from '../art';
import { buzz, sfx } from '../audio';
import { createGlRenderer } from '../gl/renderer';
import { createInput } from '../input';
import { edgeNow, live, pred, viewNow, type View } from '../live';
import type { Drawn } from '../predict';
import { PUFF_MS, type Puff, type SceneCat } from '../scene';
import { isSeated, player, send, store } from '../store';
import type { Screen } from './index';

/** The camera sees at least this much of the tower, across and up, and all of its width where a cat is still big enough then. */
const LEAST_W = 620;
const LEAST_H = 560;
const MOST_H = 760;
const SMALLEST = 0.66;

export function playScreen(): Screen {
  const made = createGlRenderer();
  if (!made) return noGlScreen();
  const renderer = made;

  const clockEl = h('span');
  const heightEl = h('span');
  const ladder = h('div', { class: 'ladder' });
  const count = h('div', { class: 'count' });
  const hint = h('div', { class: 'hint' });
  const watching = h('div', { class: 'watching', hidden: true });
  const pad = h('div', { class: 'pad' }, h('b', null, '◀'), h('b', null, '▼'), h('b', null, '▶'));
  const jumpBtn = h('div', { class: 'jump' }, 'JUMP');
  const el = h('section', { class: `screen play${isTouchDevice() ? ' touch' : ''}` }, renderer.canvas, h('div', { class: 'hud' }, h('div', { class: 'score' }, clockEl, heightEl), ladder, count, hint, watching, pad, jumpBtn));
  const draw = guardDrawing(renderer, el);

  let view: View | null = null;
  let own: Drawn | null = null;
  /** Our cat's middle and feet, as drawn. */
  const me = { x: 0, y: 0 };
  const cam = { x: TOWER_W / 2, y: 0, scale: 0 };
  const puffs: Puff[] = [];
  const strides = new Map<string, { x: number; far: number }>();
  const dots = new Map<string, HTMLElement>();
  const sent = { b: 0, at: -1e9 };
  let raf = 0;
  let last = performance.now();
  let hudAt = 0;
  let shown = '';
  /** When the count was last above nought: `UP!` stays for a moment after. */
  let countedAt = -1e9;
  const fpsLine = createFpsLine();
  const dynRes = createDynRes();
  const selfId = (): string => store.state?.selfId ?? '';

  const fontsIn = (): void => renderer.stale();
  document.fonts?.addEventListener('loadingdone', fontsIn);

  // ---- commands: each stamped for the tick our cat does it on, and sent from the handler

  function act(cmd: Cmd): void {
    const edge = edgeNow(performance.now());
    if (edge === null || !live.snap?.me || store.status !== 'connected') return;
    const stamp = pred.press(cmd, edge);
    send(cmd.k === 'in' ? { type: 'in', b: cmd.b, ...stamp } : { type: 'drop', ...stamp });
  }
  function push(now: number): void {
    if (!live.snap?.me || store.status !== 'connected') return;
    const b = input.bits();
    if (live.resend) sent.at = -1e9;
    if (b === sent.b && now - sent.at < HEARTBEAT_MS) return;
    live.resend = false;
    Object.assign(sent, { b, at: now });
    act({ k: 'in', b });
  }
  const input = createInput(pad, jumpBtn, { changed: () => push(performance.now()), drop: () => act({ k: 'drop' }) });

  live.onDid = (did) => {
    const c = pred.now.cat;
    if (!c) return;
    const puff = (wide: boolean): void => void puffs.push({ x: middleOf(c), y: c.y + PHYS.playerH, at: performance.now(), wide });
    if (did & DID_JUMP) sfx.jump();
    if (did & DID_AIR_JUMP) {
      sfx.airJump();
      puff(false);
    }
    if (did & DID_LAND) {
      sfx.land();
      buzz(8);
      puff(true);
    }
    if (did & DID_DROP) sfx.drop();
  };

  // ---- one frame

  function catAt(id: string, x: number, feet: number, vy: number, left: boolean, run: boolean, grounded: boolean): SceneCat {
    let s = strides.get(id);
    if (!s) strides.set(id, (s = { x, far: 0 }));
    s.far += Math.min(40, Math.abs(x - s.x));
    s.x = x;
    const pose: Pose = !grounded ? (vy < 0 ? 'jump' : 'fall') : run ? 'run' : 'idle';
    const p = player(id);
    return { x, y: feet, left, pose, frame: pose === 'run' ? Math.floor(s.far / 17) % RUN_FRAMES : 0, color: p?.color ?? '#ccc', name: p?.name ?? '', self: id === selfId(), away: false };
  }

  function look(cw: number, ch: number, dt: number): void {
    const full = Math.min(cw / (TOWER_W + 40), ch / MOST_H);
    const want = Math.max(full, Math.min(SMALLEST, cw / LEAST_W, ch / LEAST_H));
    const first = cam.scale === 0;
    cam.scale = want;
    // whoever only watches sees the leader
    const top = own || !view?.cats.length ? null : view.cats.reduce((a, b) => (b.y < a.y ? b : a));
    const x = own ? me.x : top ? top.x + PHYS.playerW / 2 : TOWER_W / 2;
    const feet = own ? me.y : top ? top.y + PHYS.playerH : 0;
    const hw = cw / 2 / want;
    const hh = ch / 2 / want;
    const toX = hw >= TOWER_W / 2 + 20 ? TOWER_W / 2 : Math.max(hw - 20, Math.min(TOWER_W + 20 - hw, x));
    // more of what is above than of what is below, but the ground never higher than it need be (thumbs go under it)
    const toY = Math.min(feet - hh * 0.24, (el.classList.contains('touch') ? 150 / want : 70) - hh);
    cam.x += (toX - cam.x) * (first ? 1 : 1 - Math.exp(-dt / 170));
    const far = Math.abs(toY - cam.y);
    // (falling fast, it keeps up)
    cam.y += (toY - cam.y) * (first || far > hh * 5 ? 1 : 1 - Math.exp(-dt / (far > hh * 0.5 ? 70 : 150)));
  }

  function hintFor(): string {
    if (!own || own.count > 0) return '';
    const { cat } = own;
    if (heightOf(cat) < 60) return el.classList.contains('touch') ? 'JUMP, and JUMP again in the air' : 'Space to jump, and again in the air';
    return '';
  }

  function labels(now: number): void {
    const { snap } = live;
    if (!snap || !view) return;
    const s = store.state!;
    // (whoever only watches sees a moment ago: the count was that much higher then, if there was one)
    const left = own ? own.count : snap.cd > 0 ? snap.cd + snap.k - view.tick : 0;
    if (left > 0) countedAt = now;
    const secs = Math.ceil((left * TICK_MS) / 1000);
    const text = s.phase === 'over' ? (s.winner ? `${s.winner === selfId() ? 'You' : (player(s.winner)?.name ?? 'Somebody')} made it!` : 'Time!') : secs > 0 && secs <= 3 ? String(secs) : secs > 3 ? 'Ready…' : now - countedAt < 800 ? 'UP!' : '';
    if (text !== shown) {
      if (/^\d$/.test(text)) sfx.count();
      else if (/^\d$/.test(shown)) sfx.go();
      if (s.phase === 'over' && text) (s.winner === selfId() ? sfx.tada : sfx.lose)();
      shown = count.textContent = text;
      count.classList.toggle('word', text.length > 3);
    }
    if (now - hudAt < 100) return;
    hudAt = now;
    const t = Math.ceil(snap.left / 1000);
    clockEl.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    clockEl.classList.toggle('late', t <= 30);
    heightEl.textContent = own ? `${metres(-me.y)} m` : '';
    const tell = hintFor();
    if (hint.textContent !== tell) hint.textContent = tell;
    const here = new Set<string>();
    for (const c of view.cats) {
      here.add(c.id);
      let dot = dots.get(c.id);
      if (!dot) {
        dot = h('i', { class: c.id === selfId() ? 'me' : '', style: `--c:${player(c.id)?.color ?? '#ccc'}` });
        dots.set(c.id, dot);
        ladder.append(dot);
      }
      const up = c.id === selfId() && own ? -me.y : -(c.y + PHYS.playerH);
      dot.style.bottom = `${Math.max(0, Math.min(100, (up / TOWER.height) * 100)).toFixed(1)}%`;
    }
    for (const [id, dot] of dots) {
      if (here.has(id)) continue;
      dot.remove();
      dots.delete(id);
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(guarded);
    const rawMs = now - last;
    last = now;
    const dt = Math.min(100, Math.max(0, rawMs));
    dynRes.sample(rawMs);
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) return;
    const dpr = dynRes.dpr(cw, ch);
    const { canvas } = renderer;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    view = viewNow(now);
    if (!view || !store.state) return;
    push(now);
    const edge = edgeNow(now);
    own = edge !== null ? pred.advance(edge, now) : null;
    if (own) {
      me.x = own.x + own.errX + PHYS.playerW / 2;
      me.y = own.y + own.errY + PHYS.playerH;
    }
    look(cw, ch, dt);

    const tick = own ? own.tick : view.tick;
    const cats: SceneCat[] = [];
    for (const c of view.cats) {
      if (own && c.id === selfId()) continue;
      const on = TOWER.ledges[c.on];
      const ride = on?.moves ? ledgeX(on, tick) - ledgeX(on, view.tick) : 0;
      cats.push({ ...catAt(c.id, c.x + PHYS.playerW / 2 + ride, c.y + PHYS.playerH, c.vy, c.left, c.run, c.on >= 0), away: c.away });
    }
    if (own) cats.push(catAt(selfId(), me.x, me.y, own.cat.vy, own.cat.face < 0, Math.abs(own.cat.vx) > 30, own.cat.grounded));
    while (puffs.length && now - puffs[0].at > PUFF_MS) puffs.shift();
    draw({ now, view: { cw, ch, scale: cam.scale, x: cam.x, y: cam.y }, dpr, tick, cats, puffs });
    labels(now);
    if (netMeterShown()) {
      const n = pred.net;
      setNetExtra('fps', fpsLine(rawMs));
      setNetExtra('cat', `lead ${pred.leadMs.toFixed(0)} ms · late ${pred.late}× · put right ${n.corrections}× (last ${n.last.toFixed(1)}, worst ${n.worst.toFixed(1)}, big ${n.big}×)`);
      setNetExtra('others', `${live.buffer.delayMs.toFixed(0)} ms behind · ran dry ${live.buffer.underruns}×`);
      setNetExtra('draw', `${renderer.info()} · ${canvas.width}×${canvas.height}`);
    }
  }
  const guarded = frameGuard(frame);
  raf = requestAnimationFrame(guarded);
  pred.reset();
  pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);

  // what the lag run reads (see scripts/lagcheck.mjs), when the page was asked for it
  if (new URLSearchParams(location.search).has('debug')) {
    const plan = newPlan();
    (window as unknown as Record<string, unknown>).up = {
      get look() {
        const { deck, cat } = pred.now;
        const on = !!own && own.count <= 0;
        const phase = store.state?.phase ?? '';
        return { phase, riding: on && (phase === 'play' || phase === 'countdown'), round: store.state?.game ?? 0, height: cat ? Math.round(heightOf(cat)) : 0, b: on && cat ? bitsOf(climb(deck, cat, plan)) : 0, net: { ...pred.net, late: pred.late, lead: Math.round(pred.leadMs) } };
      },
    };
  }

  return {
    el,
    update() {
      const seated = isSeated();
      el.classList.toggle('watcher', !seated);
      watching.hidden = seated;
      watching.textContent = player(selfId())?.watcher ? 'Watching the leader' : 'The tower is full: you are next in.';
      hudAt = 0;
    },
    visible(on: boolean) {
      // a hidden tab is not a player: let go of everything, and start again from the newest snapshot
      if (!on) return input.release();
      pred.reset();
      pred.seedLead(netClock.minRtt || netClock.rtt, live.buffer.jitterMs);
      live.resend = true;
      last = performance.now();
    },
    destroy() {
      cancelAnimationFrame(raf);
      document.fonts?.removeEventListener('loadingdone', fontsIn);
      input.destroy();
      live.onDid = null;
    },
  };
}
