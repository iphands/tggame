/**
 * Bot mice: look at what the two animals need, pick the most useful job nobody is on, and do it a
 * little slower than a person would. They freeze for the light, mostly. The same mind looks after
 * the mouse of anybody whose line has dropped.
 */
import { BOT_DAWDLE_MS, BOT_FREEZE_MS, BOT_HUSH, BOT_LAPSE, BOT_PACE, CHEESE_QUIET, GRAB_REACH, HEAVE_R, ITEMS, STUN_THROW, TICK_MS, TIPTOE, VAC_R } from '../../shared/src/constants.js';
import { heading, type Spot } from '../../shared/src/nav.js';
import { heaveNeed, padNeed } from '../../shared/src/houses.js';
import { counts, goodMoment, needOf, vacAt, type Cmd } from '../../shared/src/sim.js';
import { NEED_HEAVE, PRIZE_UP } from '../../shared/src/types.js';
import { World, type Crew } from './world.js';

type Job = { what: 'pad'; i: number } | { what: 'heave' } | { what: 'item'; i: number; slot: number } | { what: 'cheese'; i: number } | { what: 'free'; id: string };
export type Mind = { job: Job | null; until: number; /** When it notices the light (ticks), and whether it will at all. */ freezeAt: number; lapse: boolean; stirred: boolean; /** Washing its whiskers until this tick. */ idle: number };
export const newMind = (): Mind => ({ job: null, until: 0, freezeAt: 0, lapse: false, stirred: false, idle: 0 });

const { room } = World;

/** The pad an animal is at now, or will be at within a beat or two. */
function padsWanted(w: World): Set<number> {
  const out = new Set<number>();
  for (const p of w.pets) {
    for (const b of w.house.plans[p.kind].slice(p.beat, p.beat + 2)) if (b.do === 'pad') out.add(b.pad);
  }
  return out;
}

function choose(w: World, me: Crew, minds: ReadonlyMap<string, Mind>): Job | null {
  const { house } = w;
  const crew = w.mice.size;
  const filled = counts(house, w.items);
  const doing = (test: (j: Job) => boolean): number => {
    let n = 0;
    for (const [id, m] of minds) if (id !== me.id && m.job && test(m.job)) n++;
    return n;
  };
  const near = (p: Spot): number => Math.hypot(p.x - me.x, p.y - me.y);
  let best: Job | null = null;
  let bestCost = Infinity;
  const offer = (job: Job, cost: number): void => {
    if (cost < bestCost) [best, bestCost] = [job, cost];
  };
  for (const i of padsWanted(w)) {
    const pad = house.pads[i];
    // people already on it count; so do the bots on their way
    const there = [...w.mice.values()].filter((m) => m.id !== me.id && !minds.get(m.id)?.job && Math.hypot(m.x - pad.x, m.y - pad.y) <= pad.r).length;
    if (there + doing((j) => j.what === 'pad' && j.i === i) < padNeed(pad, crew)) offer({ what: 'pad', i }, near(pad) - 900);
  }
  if (w.pets[1].need === NEED_HEAVE) {
    const there = [...w.mice.values()].filter((m) => m.id !== me.id && !minds.get(m.id)?.job && Math.hypot(m.x - w.pets[1].x, m.y - w.pets[1].y) <= HEAVE_R).length;
    if (there + doing((j) => j.what === 'heave') < heaveNeed(crew)) offer({ what: 'heave' }, near(w.pets[1]) - 1000);
  }
  const wanted = new Set(w.pets.map((p) => p.need - 1));
  house.slots.forEach((s, slot) => {
    const coming = w.items.filter((it, i) => it.slot < 0 && it.kind === s.takes && (w.holders(i).length > 0 || doing((j) => j.what === 'item' && j.i === i) > 0));
    const missing = s.n - filled[slot];
    if (missing <= 0) return;
    w.items.forEach((it, i) => {
      if (it.slot >= 0 || it.kind !== s.takes) return;
      const mates = Math.max(doing((j) => j.what === 'item' && j.i === i), w.holders(i).filter((m) => m.id !== me.id).length);
      if (mates >= needOf(it.kind, crew)) return;
      const others = coming.filter((c) => c !== it).length;
      if (!mates && others >= missing + house.slots.filter((o, k) => k !== slot && o.takes === s.takes && filled[k] < o.n).length) return;
      // the outline nearest to it, of those that take it
      const to = house.slots.reduce((b, o, k) => (o.takes === it.kind && filled[k] < o.n && (b < 0 || Math.hypot(o.x - it.x, o.y - it.y) < Math.hypot(house.slots[b].x - it.x, house.slots[b].y - it.y)) ? k : b), -1);
      offer({ what: 'item', i, slot: to }, near(it) - (wanted.has(to) ? 700 : it.kind === 'cushion' ? 350 : it.kind === 'mat' ? 0 : 450) - (mates ? 500 : 0));
    });
  });
  // a friend in a cage, if there is time to get there
  for (const m of w.mice.values()) {
    if (m.id === me.id || m.cage <= (near(m) / (room.run * BOT_PACE)) * 1000 + 700 || doing((j) => j.what === 'free' && j.id === m.id)) continue;
    offer({ what: 'free', id: m.id }, near(m) - 400);
  }
  // cheese is kept for when it does some good
  if (!best && w.noise >= CHEESE_QUIET) house.cheese.forEach(([x, y], i) => w.cheese[i] && !doing((j) => j.what === 'cheese' && j.i === i) && offer({ what: 'cheese', i }, near({ x, y })));
  return best;
}

/** What a bot does now: called every `BOT_THINK_MS`. */
export function think(w: World, me: Crew, minds: Map<string, Mind>, rng: () => number, tick: number): Cmd[] {
  let mind = minds.get(me.id);
  if (!mind) minds.set(me.id, (mind = newMind()));
  const stop: Cmd = { k: 'in', x: 0, y: 0 };
  // the stairs creak: freeze, in a moment
  if (w.stir >= 0 && !mind.stirred) {
    const [a, b] = BOT_FREEZE_MS;
    Object.assign(mind, { stirred: true, freezeAt: tick + (a + (b - a) * rng()) / TICK_MS, lapse: rng() < BOT_LAPSE });
  } else if (w.stir < 0) mind.stirred = false;
  if (mind.stirred && !mind.lapse && tick >= mind.freezeAt) return [stop];
  if (me.stun > 0) return [stop];
  if (me.cage > 0) {
    mind.job = null;
    return [stop];
  }

  const { house } = w;
  const goTo = (to: Spot, r: number, slow = 1): Cmd => {
    const h = heading(house, me.x, me.y, to, r);
    const d = Math.hypot(h.x - me.x, h.y - me.y);
    if (d < 6) return stop;
    const k = (w.noise > BOT_HUSH ? TIPTOE * 0.95 : BOT_PACE * slow) * Math.min(1, d / 30);
    return { k: 'in', x: ((h.x - me.x) / d) * k, y: ((h.y - me.y) / d) * k };
  };
  // out of the vacuum's way
  const v = vacAt(house, tick + 24);
  if (v && me.hold < 0 && me.safe <= 0) {
    const d = Math.hypot(me.x - v.x, me.y - v.y);
    if (d < VAC_R + 45) return [{ k: 'in', x: ((me.x - v.x) / (d || 1)) * BOT_PACE, y: ((me.y - v.y) / (d || 1)) * BOT_PACE }];
  }

  const { job } = mind;
  const filled = counts(house, w.items);
  // (a ring, or a heave, is stuck to for as long as it is wanted: it may be right across the house)
  const stale = !job || (tick > mind.until && job.what !== 'pad' && job.what !== 'heave') || (job.what === 'item' && (w.items[job.i].slot >= 0 || filled[job.slot] >= house.slots[job.slot].n)) || (job.what === 'cheese' && !w.cheese[job.i]) || (job.what === 'free' && !((w.mice.get(job.id)?.cage ?? 0) > 0)) || (job.what === 'pad' && !padsWanted(w).has(job.i)) || (job.what === 'heave' && w.pets[1].need !== NEED_HEAVE);
  if (stale && me.hold < 0) {
    // done with that one: a wash first
    if (job && mind.idle < tick) mind.idle = tick + (rng() * BOT_DAWDLE_MS) / TICK_MS;
    mind.job = null;
    if (tick < mind.idle) return [stop];
    mind.job = choose(w, me, minds);
    // (long enough to cross the house, and then some)
    mind.until = tick + 700 + rng() * 200;
  } else if (stale && job?.what === 'item' && w.items[me.hold]) {
    const it = w.items[me.hold];
    const slot = house.slots.findIndex((s, k) => s.takes === it.kind && filled[k] < s.n);
    if (slot < 0) return [stop, { k: 'drop' }];
    mind.job = { what: 'item', i: me.hold, slot };
    mind.until = tick + 600;
  }
  const now = mind.job;
  if (!now) return [stop];
  if (now.what === 'cheese') return [goTo({ x: house.cheese[now.i][0], y: house.cheese[now.i][1] }, room.mouse, 0.9)];
  if (now.what === 'free') return [goTo(w.mice.get(now.id)!, room.mouse)];
  if (now.what === 'heave') {
    const a = (me.id.charCodeAt(me.id.length - 1) % 8) * 0.8;
    return [goTo({ x: w.pets[1].x + Math.cos(a) * 62, y: w.pets[1].y + Math.sin(a) * 62 }, room.mouse)];
  }
  if (now.what === 'pad') {
    const pad = house.pads[now.i];
    // a signal is given at the right moment, and until then stood beside
    const early = pad.door === undefined && w.prize.state === PRIZE_UP && !!house.clock && !goodMoment(house, w.playMs + 300 + (Math.hypot(me.x - pad.x, me.y - pad.y) / (room.run * BOT_PACE)) * 1000);
    const spot = early ? { x: pad.x, y: pad.y + pad.r + 34 + (me.id.length % 3) * 8 } : { x: pad.x + ((me.id.charCodeAt(me.id.length - 1) % 5) - 2) * 11, y: pad.y + 8 };
    return [goTo(spot, room.mouse)];
  }
  const it = w.items[now.i];
  const { r } = ITEMS[it.kind];
  if (me.hold < 0) {
    if (Math.hypot(me.x - it.x, me.y - it.y) - r < GRAB_REACH * 0.6) return [stop, { k: 'grab', i: now.i }];
    return [goTo(it, room.mouse)];
  }
  // wait for somebody to take the other side
  const need = needOf(it.kind, w.mice.size);
  const on = w.holders(me.hold).length;
  const helpers = [...minds].filter(([id, m]) => id !== me.id && m.job?.what === 'item' && m.job.i === me.hold && w.mice.get(id)?.hold !== me.hold).length;
  if (on < need && helpers > 0) return [stop];
  const slot = house.slots[now.slot];
  const h = heading(house, it.x, it.y, slot, room.of(it));
  const d = Math.hypot(h.x - it.x, h.y - it.y) || 1;
  const k = BOT_PACE * Math.min(1, Math.max(0.35, d / 60));
  // the vacuum is about to cross in front: let it by
  const soon = vacAt(house, tick + 40);
  if (soon && Math.hypot(it.x + ((h.x - it.x) / d) * 60 - soon.x, it.y + ((h.y - it.y) / d) * 60 - soon.y) < STUN_THROW) return [stop];
  return [{ k: 'in', x: ((h.x - it.x) / d) * k, y: ((h.y - it.y) / d) * k }];
}
