import { describe, expect, it } from 'vitest';
import {
  BASE_SPEED, BEAST_BOOST_COOLDOWN_MS, BEAST_BOOST_MS, CATCH_COOLDOWN_MS, CONVERT_MS, ENERGY_MAX, ENERGY_START,
  DASH_COOLDOWN_MS, DASH_MS, PORTALS_ON, DASH_SPEED, F_BOOST, F_CONVERT, F_DASH, F_HURT, F_SLOW, GOO_SPEED, HURT_SPEED, SPIKE_CYCLE_MS, SPIKE_ENERGY, SPIKE_UP_AT_MS, SPIKE_WARN_AT_MS, NOISE_EVERY_MS, NOISE_QUIET_MS, CHORE_ENERGY, F_FLUNG, F_STEADY, F_WINDED, GHOST_DIZZY_MS, GHOST_FLING_MS, GHOST_SHOVE_MS, GHOST_STEADY_MS, ghostWaitMs, WINDED_MS, WINDED_SPEED, PILL_BACK_MS, PILL_ENERGY, PORTAL_COOLDOWN_MS, PORTAL_TRANSIT_MS, ROLE,
  MAX_PLAYERS, TASK_WORK_MS, TICK_MS, TILE, TOUCH_R, TRAIL_TICKS, VIEW_INTERP_MS, VIEW_LAG_MAX_MS, tasksNeeded, viewTicks,
} from '../shared/src/constants';
import { T_WALL, kindAt, parseMap, spikesAt } from '../shared/src/map';
import { MAP } from '../shared/src/maps';
import { sees, speedOf } from '../shared/src/sim';
import { World } from '../server/src/world';
import { place, seeded, steps, world, YARD } from './helpers';

const at = (c: number, r: number) => [(c + 0.5) * TILE, (r + 0.5) * TILE] as const;

describe('boosts', () => {
  it('a Cousin boosts while the energy lasts, then walks', () => {
    const w = world(['beast', 'a'], 'last', YARD);
    const a = place(w, 'a', ...at(1, 4));
    a.energy = 25;
    w.setInput('a', 1, 0, true, false);
    steps(w, 500);
    expect(w.flags(a) & F_BOOST).toBeTruthy();
    expect(a.energy).toBeCloseTo(12.5, 0);
    steps(w, 700);
    expect(a.energy).toBe(0);
    expect(w.flags(a) & F_BOOST).toBeFalsy();
  });
  it('a Cousin standing still spends nothing', () => {
    const w = world(['beast', 'a'], 'last', YARD);
    const a = w.body('a')!;
    w.setInput('a', 0, 0, true, false);
    steps(w, 1000);
    expect(a.energy).toBe(ENERGY_START);
  });
  it("a Beast's burst is faster, shorter, and waits out a cooldown", () => {
    const w = world(['beast', 'a'], 'last', MAP);
    const b = place(w, 'beast', ...at(2, 1));
    place(w, 'a', ...at(30, 20));
    w.setInput('beast', 1, 0, true, false);
    const x0 = b.x;
    steps(w, 600);
    expect(b.x - x0).toBeCloseTo((BASE_SPEED * ROLE.beast.speed * ROLE.beast.boost * 600) / 1000, -1);
    steps(w, BEAST_BOOST_MS - 500);
    expect(w.flags(b) & F_BOOST).toBeFalsy();
    // holding the button does not start another
    steps(w, BEAST_BOOST_COOLDOWN_MS);
    expect(w.flags(b) & F_BOOST).toBeFalsy();
    w.setInput('beast', 0, 0, false, false);
    steps(w, TICK_MS);
    w.setInput('beast', 0, 0, true, false);
    steps(w, TICK_MS);
    expect(w.flags(b) & F_BOOST).toBeTruthy();
  });
  it('a tap that is down and up again within one tick still counts', () => {
    const w = world(['beast', 'a'], 'last', MAP);
    const b = place(w, 'beast', ...at(2, 1));
    place(w, 'a', ...at(30, 20));
    // both messages arrive between two ticks, as they do after a stall
    w.setInput('beast', 1, 0, false, true);
    w.setInput('beast', 1, 0, false, false);
    steps(w, TICK_MS);
    expect(w.flags(b) & F_DASH).toBeTruthy();
    w.setInput('beast', 1, 0, true, false);
    w.setInput('beast', 1, 0, false, false);
    steps(w, TICK_MS);
    expect(w.flags(b) & F_BOOST).toBeTruthy();
    // and a press is seen once: holding on starts nothing more when these are over
    w.setInput('beast', 1, 0, true, true);
    steps(w, BEAST_BOOST_MS + DASH_COOLDOWN_MS + BEAST_BOOST_COOLDOWN_MS);
    expect(w.flags(b) & (F_BOOST | F_DASH)).toBeFalsy();
  });

  it('the Beast cannot burst again before the cooldown is over', () => {
    const w = world(['beast', 'a'], 'last', YARD);
    const b = w.body('beast')!;
    w.setInput('beast', 0, 0, true, false);
    steps(w, BEAST_BOOST_MS + 200);
    w.setInput('beast', 0, 0, false, false);
    steps(w, TICK_MS);
    w.setInput('beast', 0, 0, true, false);
    steps(w, TICK_MS);
    expect(w.flags(b) & F_BOOST).toBeFalsy();
  });
});

describe('pills', () => {
  it('fill a Cousin once, up to the cap, and come back later', () => {
    const w = world(['beast', 'a', 'c'], 'last', MAP);
    const pill = MAP.pills[0];
    const a = place(w, 'a', pill.x, pill.y);
    const c = place(w, 'c', pill.x, pill.y);
    a.energy = 80;
    c.energy = 10;
    steps(w, TICK_MS);
    expect(a.energy).toBe(ENERGY_MAX);
    expect(c.energy).toBe(10);
    expect(w.pillBits() & 1).toBe(0);
    expect(w.fx.filter((e) => e[0] === 'p')).toHaveLength(1);
    steps(w, PILL_BACK_MS + 50);
    expect(c.energy).toBe(10 + PILL_ENERGY);
  });
  it('are left alone by Beasts and by Cousins who are full', () => {
    const w = world(['beast', 'a'], 'last', MAP);
    const pill = MAP.pills[0];
    place(w, 'beast', pill.x, pill.y);
    place(w, 'a', pill.x, pill.y).energy = ENERGY_MAX;
    steps(w, 100);
    expect(w.pillBits() & 1).toBe(1);
  });
});

describe('catching', () => {
  it('is by touch: a Beast that reaches a Cousin has caught them, and they turn', () => {
    const w = world(['beast', 'a', 'c'], 'last', YARD);
    place(w, 'beast', ...at(1, 4));
    const a = place(w, 'a', ...at(3, 4));
    place(w, 'c', ...at(8, 1));
    steps(w, 200);
    expect(a.role).toBe('cousin');
    w.setInput('beast', 1, 0, false, false);
    steps(w, 400);
    expect(a.role).toBe('beast');
    expect(w.flags(a) & F_CONVERT).toBeTruthy();
    expect(w.catches).toEqual([expect.objectContaining({ by: 'beast', who: 'a' })]);
    // frozen and harmless while it turns
    w.setInput('a', 1, 0, false, true);
    const x = a.x;
    steps(w, CONVERT_MS - 600);
    expect(a.x).toBe(x);
    steps(w, 700);
    expect(w.flags(a) & F_CONVERT).toBeFalsy();
    expect(w.catches).toHaveLength(1);
  });
  it('does not reach through a wall', () => {
    const w = world(['beast', 'a'], 'last', YARD);
    place(w, 'beast', 5 * TILE - 14, 2.5 * TILE);
    const a = place(w, 'a', 6 * TILE + 14, 2.5 * TILE);
    w.setInput('beast', 1, 0, false, false);
    steps(w, 500);
    expect(a.role).toBe('cousin');
  });
  it('takes one Cousin at a time from a huddle, the nearest first', () => {
    const w = world(['beast', 'a', 'c', 'd'], 'last', YARD);
    place(w, 'beast', 3.5 * TILE - 20, 4.5 * TILE);
    place(w, 'a', 3.5 * TILE + 4, 4.5 * TILE);
    place(w, 'c', 3.5 * TILE, 4.5 * TILE);
    place(w, 'd', 3.5 * TILE + 2, 4.5 * TILE);
    steps(w, TICK_MS);
    expect(w.catches.map((c) => c.who)).toEqual(['c']);
    steps(w, CATCH_COOLDOWN_MS - 100);
    expect(w.catches).toHaveLength(1);
    steps(w, 200);
    expect(w.catches.map((c) => c.who)).toEqual(['c', 'd']);
  });
  it('winds the Beast in Escape: slow, no boosts and harmless for a while, then herself again', () => {
    const w = world(['beast', 'a', 'c'], 'escape', YARD);
    const b = place(w, 'beast', ...at(1, 4));
    place(w, 'a', b.x + 10, b.y);
    const c = place(w, 'c', ...at(8, 1));
    // caught in the middle of a dash and a burst: neither carries on
    w.setInput('beast', 0, 0, true, true);
    steps(w, TICK_MS);
    expect(w.catches.map((x) => x.who)).toEqual(['a']);
    // (the new ghost is right on top of her: out of the way, or it bumps her)
    place(w, 'a', ...at(8, 1));
    w.setInput('beast', 0, 0, false, false);
    b.boostWaitMs = b.dashWaitMs = 0;
    steps(w, TICK_MS);
    const x0 = b.x;
    w.setInput('beast', 1, 0, true, true);
    steps(w, 1000);
    expect(b.x - x0).toBeCloseTo(BASE_SPEED * WINDED_SPEED, 0);
    expect(w.flags(b) & (F_BOOST | F_DASH)).toBe(0);
    w.setInput('beast', 0, 0, false, false);
    place(w, 'c', b.x + 5, b.y);
    steps(w, WINDED_MS - 1000 - 100);
    expect(c.ghost).toBe(false);
    steps(w, 200);
    expect(c.ghost).toBe(true);
  });
  it('is not to be had for a moment after a bump, though it drops her right beside a Cousin', () => {
    const w = world(['beast', 'a', 'c'], 'escape', YARD);
    const b = place(w, 'beast', ...at(2, 4));
    const g = place(w, 'a', b.x - 20, b.y);
    g.ghost = true;
    const c = place(w, 'c', ...at(9, 1));
    steps(w, TICK_MS);
    expect(w.fx.filter((e) => e[0] === 'g')).toHaveLength(1);
    steps(w, GHOST_SHOVE_MS);
    const landed = b.x;
    // (against the east wall: the Cousin is on the side she came from)
    place(w, 'c', b.x - 20, b.y);
    w.setInput('beast', -1, 0, true, true);
    steps(w, GHOST_DIZZY_MS - 50);
    expect(c.ghost).toBe(false);
    expect(landed - b.x).toBeLessThan(BASE_SPEED * WINDED_SPEED * 0.5 + 1);
    expect(w.flags(b) & (F_BOOST | F_DASH)).toBe(0);
    steps(w, 100);
    expect(c.ghost).toBe(true);
  });
  it('leaves her winded for no less time when a ghost bumps her straight after', () => {
    const w = world(['beast', 'a', 'c'], 'escape', YARD);
    const b = place(w, 'beast', ...at(2, 4));
    place(w, 'a', b.x + 10, b.y);
    place(w, 'c', ...at(9, 1));
    // the Cousin she caught is a ghost on top of her: it bumps her on the next tick
    steps(w, TICK_MS * 2);
    expect(w.fx.filter((e) => e[0] === 'g')).toHaveLength(1);
    expect(b.windedMs).toBeCloseTo(WINDED_MS - TICK_MS, 3);
    expect(b.catchWaitMs).toBeCloseTo(WINDED_MS - TICK_MS, 3);
  });
  const boos = (w: ReturnType<typeof world>) => w.fx.filter((e) => e[0] === 'g').map((e) => e[1]);
  it('gives her a moment after a bump in which no ghost can bump her, and a ghost that tries keeps its bump', () => {
    const w = world(['beast', 'a', 'c', 'd'], 'escape', YARD);
    const b = place(w, 'beast', ...at(2, 4));
    place(w, 'a', b.x - 20, b.y).ghost = true;
    const c = place(w, 'c', ...at(9, 1));
    c.ghost = true;
    place(w, 'd', ...at(1, 1));
    steps(w, TICK_MS);
    expect(boos(w)).toEqual(['a']);
    steps(w, GHOST_SHOVE_MS);
    // the other ghost sits on her from the moment she lands: through the dizziness, and a second more
    const sit = (ms: number) => {
      for (let t = 0; t < ms; t += TICK_MS) {
        place(w, 'c', b.x - 20, b.y);
        steps(w, TICK_MS);
      }
    };
    sit(GHOST_DIZZY_MS + 50);
    expect(w.flags(b) & F_WINDED).toBe(0);
    expect(w.flags(b) & F_STEADY).toBeTruthy();
    sit(GHOST_STEADY_MS - 150);
    expect(boos(w)).toEqual(['a']);
    expect(c.bumpWaitMs).toBeLessThanOrEqual(0);
    sit(200);
    expect(boos(w)).toEqual(['a', 'c']);
  });
  it('gives her that moment after a catch too: it counts from when she has her breath back', () => {
    const w = world(['beast', 'a', 'c'], 'escape', YARD);
    const b = place(w, 'beast', ...at(2, 4));
    place(w, 'a', b.x + 10, b.y);
    place(w, 'c', ...at(9, 1));
    steps(w, TICK_MS * 2);
    expect(boos(w)).toEqual(['a']);
    expect(b.steadyMs - b.windedMs).toBeCloseTo(GHOST_STEADY_MS, 3);
  });
  it('makes a ghost wait longer the more ghosts there are', () => {
    for (const ghosts of [1, 2, 3]) {
      const ids = ['a', 'c', 'd'].slice(0, ghosts);
      const w = world(['beast', ...ids, 'z'], 'escape', YARD);
      const b = place(w, 'beast', ...at(2, 4));
      for (const id of ids) place(w, id, ...at(9, 1)).ghost = true;
      place(w, 'z', ...at(9, 2));
      const a = place(w, 'a', b.x - 20, b.y);
      steps(w, TICK_MS);
      expect(a.bumpWaitMs).toBeCloseTo(GHOST_FLING_MS + ghostWaitMs(ghosts), 3);
    }
    expect(ghostWaitMs(3)).toBe(3 * ghostWaitMs(1));
  });
  it('sends a ghost flying that runs into her dash, and she carries on', () => {
    const w = world(['beast', 'a', 'c'], 'escape', YARD);
    const b = place(w, 'beast', ...at(1, 4));
    const g = place(w, 'a', b.x + 20, b.y);
    g.ghost = true;
    place(w, 'c', ...at(9, 1));
    const x0 = b.x;
    w.setInput('beast', 1, 0, false, true);
    steps(w, TICK_MS);
    expect(w.fx.filter((e) => e[0] === 'k' || e[0] === 'g').map((e) => e.slice(0, 3))).toEqual([['k', 'a', 'beast']]);
    expect(w.flags(g) & F_FLUNG).toBeTruthy();
    expect(g.flingX).toBeGreaterThan(0);
    expect(g.bumpWaitMs).toBeGreaterThan(GHOST_FLING_MS);
    steps(w, DASH_MS - TICK_MS * 2);
    expect(w.flags(b) & F_DASH).toBeTruthy();
    expect(w.flags(b) & (F_FLUNG | F_WINDED | F_STEADY)).toBe(0);
    expect(b.x - x0).toBeCloseTo((BASE_SPEED * ROLE.beast.speed * DASH_SPEED * (DASH_MS - TICK_MS)) / 1000, -1);
  });
  it('is not open to a Beast still held in its den, or still turning', () => {
    const w = world(['beast', 'a', 'c'], 'last', YARD);
    const b = place(w, 'beast', ...at(2, 4));
    const a = place(w, 'a', b.x + 10, b.y);
    b.heldMs = 300;
    steps(w, 200);
    expect(a.role).toBe('cousin');
    steps(w, 200);
    expect(a.role).toBe('beast');
    // the new Beast is standing on another Cousin
    const c = place(w, 'c', a.x + 5, a.y);
    place(w, 'beast', ...at(8, 1));
    steps(w, CONVERT_MS - 600);
    expect(c.role).toBe('cousin');
    steps(w, 800);
    expect(c.role).toBe('beast');
  });
});

describe('a catch is judged by what the Beast saw', () => {
  /** A Cousin running along the bottom of the yard, and a Beast whose player is `ping` ms away stood where they were `ago` ticks back. */
  const chase = (ping: number, ago: number, more: (w: World) => void = () => {}) => {
    const w = world(['beast', 'a', 'c'], 'last', YARD);
    const beast = place(w, 'beast', ...at(8, 1));
    const a = place(w, 'a', ...at(1, 4));
    place(w, 'c', ...at(9, 1));
    for (const b of w.bodies) w.settle(b);
    beast.catchWaitMs = 1e9; // not yet
    w.setView('beast', ping < 0 ? 0 : viewTicks(ping));
    w.setInput('a', 1, 0, false, false);
    const was: number[] = [];
    for (let i = 0; i < 45; i++) {
      w.step(seeded(9));
      was.push(a.x);
    }
    place(w, 'beast', was[was.length - ago], a.y);
    beast.catchWaitMs = 0;
    more(w);
    w.step(seeded(9));
    return { w, a, beast };
  };

  it('a player far away catches a running Cousin by touching where their screen shows them', () => {
    expect(chase(250, 18).a.role).toBe('beast');
    // a bot, who sees the present, is a body and a half short there
    expect(chase(-1, 18).a.role).toBe('cousin');
    expect(chase(-1, 1).a.role).toBe('beast');
  });
  it('and not by touching where they really are, which that player cannot see', () => {
    expect(chase(250, 1).a.role).toBe('cousin');
  });
  it('is the same at any distance for a Cousin standing still', () => {
    for (const ping of [0, 100, 250, 900]) {
      const w = world(['beast', 'a', 'c'], 'last', YARD);
      const beast = place(w, 'beast', ...at(3, 4));
      const a = place(w, 'a', beast.x + TOUCH_R - 2, beast.y);
      for (const b of w.bodies) w.settle(b);
      w.setView('beast', viewTicks(ping));
      steps(w, TICK_MS);
      expect(a.role, `${ping} ms`).toBe('beast');
    }
  });
  it('looks back no further than 300 ms, however far away the player is', () => {
    expect(viewTicks(0)).toBe(Math.round(VIEW_INTERP_MS / TICK_MS));
    expect(viewTicks(5000)).toBe(Math.round(VIEW_LAG_MAX_MS / TICK_MS));
    expect(viewTicks(5000)).toBeLessThan(TRAIL_TICKS);
    expect(chase(5000, 18).a.role).toBe('beast');
    expect(chase(5000, 30).a.role).toBe('cousin');
  });
  it('does not catch somebody who has got out since', () => {
    expect(chase(250, 18, (w) => void (w.body('a')!.out = true)).a.role).toBe('cousin');
  });
  it('after a pause everybody has long been where they stand: nothing from before it counts', () => {
    const { a } = chase(250, 18, (w) => {
      for (let i = 0; i < 40; i++) w.rest();
    });
    expect(a.role).toBe('cousin');
  });
});

describe('the dash', () => {
  it('is a quick extra burst on its own cooldown', () => {
    const w = world(['beast', 'a'], 'last', MAP);
    const b = place(w, 'beast', ...at(15, 1));
    place(w, 'a', ...at(30, 20));
    w.setInput('beast', 1, 0, false, true);
    const x0 = b.x;
    steps(w, DASH_MS);
    expect(w.flags(b) & F_DASH).toBeTruthy();
    expect(b.x - x0).toBeCloseTo((BASE_SPEED * ROLE.beast.speed * DASH_SPEED * DASH_MS) / 1000, -1);
    expect(w.fx).toContainEqual(['l', 'beast']);
    steps(w, 100);
    expect(w.flags(b) & F_DASH).toBeFalsy();
    // not again until the cooldown is over
    w.setInput('beast', 0, 0, false, false);
    steps(w, TICK_MS);
    w.setInput('beast', 0, 0, false, true);
    steps(w, TICK_MS * 2);
    expect(w.flags(b) & F_DASH).toBeFalsy();
    w.setInput('beast', 0, 0, false, false);
    steps(w, DASH_COOLDOWN_MS);
    w.setInput('beast', 0, 0, false, true);
    steps(w, TICK_MS * 2);
    expect(w.flags(b) & F_DASH).toBeTruthy();
  });
  it('can be used together with the big boost', () => {
    const w = world(['beast', 'a'], 'last', YARD);
    const b = w.body('beast')!;
    place(w, 'a', ...at(8, 1));
    w.setInput('beast', 0, 0, true, true);
    steps(w, TICK_MS * 2);
    expect(w.flags(b) & F_DASH).toBeTruthy();
    expect(w.flags(b) & F_BOOST).toBeTruthy();
  });
});

// the doors are switched off for now (PORTALS_ON); these run again the day they come back
describe.skipIf(!PORTALS_ON)('Beast doors', () => {
  it('is on', () => expect(PORTALS_ON).toBe(true));
  it('carry a Beast to the other end, once per cooldown', () => {
    const w = world(['beast', 'a'], 'last', MAP);
    const [from, to] = MAP.portals;
    const b = place(w, 'beast', from.x, from.y);
    steps(w, TICK_MS);
    expect([b.x, b.y]).toEqual([to.x, to.y]);
    expect(b.portalMs).toBeGreaterThan(0);
    expect(w.fx).toContainEqual(['t', 'beast', 0, 1]);
    // out of sight and out of action on the way
    w.setInput('beast', 1, 0, false, true);
    steps(w, PORTAL_TRANSIT_MS - 100);
    expect([b.x, b.y]).toEqual([to.x, to.y]);
    expect(b.dashMs).toBe(0);
    w.setInput('beast', 0, 0, false, false);
    steps(w, PORTAL_COOLDOWN_MS - 200);
    expect([b.x, b.y]).toEqual([to.x, to.y]);
    steps(w, 400);
    expect([b.x, b.y]).toEqual([from.x, from.y]);
  });
  it('do nothing for a Cousin', () => {
    const w = world(['beast', 'a'], 'last', MAP);
    const from = MAP.portals[0];
    const a = place(w, 'a', from.x, from.y);
    steps(w, 500);
    expect([a.x, a.y]).toEqual([from.x, from.y]);
  });
});

describe('chores and exits', () => {
  function escapeWorld(ids = ['beast', 'a', 'c']) {
    const w = world(ids, 'escape', MAP, [0, 1]);
    place(w, 'beast', MAP.den.x, MAP.den.y);
    return w;
  }
  it('get done by standing still with the action held, and stay done', () => {
    const w = escapeWorld();
    const t = w.tasks[0];
    place(w, 'a', t.x + 20, t.y);
    w.setInput('a', 0, 0, false, true);
    steps(w, TASK_WORK_MS / 2);
    expect(t.progress).toBeCloseTo(0.5, 1);
    // walking off keeps what was done
    w.setInput('a', 1, 0, false, true);
    steps(w, 200);
    const kept = t.progress;
    expect(kept).toBeCloseTo(0.5, 1);
    w.setInput('a', 0, 0, false, false);
    steps(w, 500);
    expect(t.progress).toBe(kept);
  });
  it('go faster with help, but not twice as fast', () => {
    const w = escapeWorld();
    const t = w.tasks[0];
    place(w, 'a', t.x + 20, t.y);
    place(w, 'c', t.x - 20, t.y);
    w.setInput('a', 0, 0, false, true);
    w.setInput('c', 0, 0, false, true);
    steps(w, TASK_WORK_MS / 2);
    expect(t.progress).toBeGreaterThan(0.75);
    expect(t.progress).toBeLessThan(0.85);
  });
  it('are quiet at first, once for each chore, however often the work is broken off', () => {
    const w = escapeWorld();
    const t = w.tasks[0];
    place(w, 'a', t.x, t.y);
    const noises = () => w.fx.filter((e) => e[0] === 'n').length;
    const work = (ms: number) => {
      w.setInput('a', 0, 0, false, true);
      steps(w, ms);
      w.setInput('a', 0, 0, false, false);
      steps(w, NOISE_EVERY_MS + 100);
    };
    work(NOISE_QUIET_MS / 2);
    work(NOISE_QUIET_MS / 2 - 100);
    expect(noises()).toBe(0);
    work(200);
    expect(noises()).toBe(1);
    // and from now on, at once
    work(TICK_MS);
    expect(noises()).toBe(2);
  });
  it('give energy to everyone at them when they are finished, and to nobody else', () => {
    const w = world(['beast', 'a', 'c', 'd'], 'escape', MAP, [0, 1]);
    place(w, 'beast', MAP.den.x, MAP.den.y);
    const t = w.tasks[0];
    t.progress = 0.999;
    const a = place(w, 'a', t.x + 20, t.y);
    const c = place(w, 'c', t.x - 20, t.y);
    const d = place(w, 'd', t.x, t.y);
    a.energy = 10;
    c.energy = ENERGY_MAX - 5;
    d.energy = 10;
    w.setInput('a', 0, 0, false, true);
    w.setInput('c', 0, 0, false, true);
    steps(w, 100);
    expect([a.energy, c.energy, d.energy]).toEqual([10 + CHORE_ENERGY, ENERGY_MAX, 10]);
    expect(w.fx.filter((e) => e[0] === 'e')).toEqual([['e', 'a'], ['e', 'c']]);
  });
  it('are heard by the Beasts: once the quiet is over, then every few seconds, never exactly', () => {
    const w = escapeWorld();
    const t = w.tasks[0];
    place(w, 'a', t.x, t.y);
    w.setInput('a', 0, 0, false, true);
    steps(w, NOISE_QUIET_MS + TICK_MS);
    expect(w.fx.filter((e) => e[0] === 'n')).toHaveLength(1);
    steps(w, NOISE_EVERY_MS + 100);
    const noises = w.fx.filter((e) => e[0] === 'n');
    expect(noises).toHaveLength(2);
    expect(noises.some((e) => e[1] !== Math.round(t.x) || e[2] !== Math.round(t.y))).toBe(true);
  });
  it('open the exits only when every chore is done; then a Cousin can get out', () => {
    const w = escapeWorld();
    const exit = w.exit;
    const other = place(w, 'c', w.exits[1].x, w.exits[1].y);
    const a = place(w, 'a', exit.x, exit.y);
    steps(w, 500);
    expect(a.out).toBe(false);
    w.tasks[0].progress = 1;
    w.tasks[1].progress = 0.999;
    const c = place(w, 'c', w.tasks[1].x, w.tasks[1].y);
    w.setInput('c', 0, 0, false, true);
    steps(w, 100, seeded(3));
    expect(w.exitsOpen).toBe(true);
    expect(w.fx).toContainEqual(['o', 1]);
    expect(c.out).toBe(false);
    // a touch is enough: nothing to hold
    expect(a.out).toBe(true);
    expect(other).toBe(c);
    expect(w.escaped).toEqual(['a']);
    expect(w.cousins().map((b) => b.id)).toEqual(['c']);
  });
  it('open one exit with the last chore but one, and the other with the last', () => {
    const w = world(['beast', 'a', 'c'], 'escape', MAP, [0, 1, 2, 3]);
    place(w, 'beast', MAP.den.x, MAP.den.y);
    expect(tasksNeeded(4)).toBe(3);
    expect(w.exits).toHaveLength(2);
    const finish = (i: number): void => {
      w.tasks[i].progress = 0.999;
      place(w, 'a', w.tasks[i].x, w.tasks[i].y);
      w.setInput('a', 0, 0, false, true);
      steps(w, 100, seeded(3));
    };
    finish(0);
    finish(2);
    expect(w.open).toBe(0);
    // any third one will do: here the last in the list, leaving chore 1 undone
    finish(3);
    expect(w.open).toBe(1);
    expect(w.fx).toContainEqual(['o', 0]);
    expect(w.fx).not.toContainEqual(['o', 1]);
    // only the first exit lets anyone out yet
    const c = place(w, 'c', w.exits[1].x, w.exits[1].y);
    w.setInput('c', 0, 0, false, false);
    steps(w, 200);
    expect(c.out).toBe(false);
    // the last chore opens the other, and now it does
    place(w, 'c', MAP.cousinStarts[0].x, MAP.cousinStarts[0].y);
    finish(1);
    expect(w.open).toBe(2);
    expect(w.fx).toContainEqual(['o', 1]);
    place(w, 'c', w.exits[1].x, w.exits[1].y);
    steps(w, 50);
    expect(c.out).toBe(true);
  });
  it('are not for Beasts', () => {
    const w = escapeWorld();
    const t = w.tasks[0];
    place(w, 'beast', t.x, t.y);
    w.setInput('beast', 0, 0, false, true);
    steps(w, 1000);
    expect(t.progress).toBe(0);
  });
});

describe('traps', () => {
  // goo at columns 3 and 4 of the walkway, spikes at 6 and 7, a creaky board at 8
  const TRAPS = parseMap(['############', '#..........#', '#..~~.^^!..#', '############']);
  const row = 2.5 * TILE;
  it('goo slows a Cousin and not a Beast', () => {
    const w = world(['beast', 'a'], 'last', TRAPS);
    const a = place(w, 'a', 3.2 * TILE, row);
    const b = place(w, 'beast', 3.2 * TILE, 1.5 * TILE);
    b.catchWaitMs = 1e9;
    w.setInput('a', 1, 0, false, false);
    steps(w, 200);
    expect(w.flags(a) & F_SLOW).toBeTruthy();
    expect(a.x - 3.2 * TILE).toBeCloseTo(BASE_SPEED * GOO_SPEED * 0.2, -1);
    place(w, 'beast', 3.2 * TILE, row);
    w.setInput('beast', 1, 0, false, false);
    const x0 = b.x;
    steps(w, 200);
    expect(w.flags(b) & F_SLOW).toBeFalsy();
    expect(b.x - x0).toBeCloseTo(BASE_SPEED * 0.2, -1);
  });
  it('spikes hurt a Cousin who is on them when they are up, once, and cost energy and the boost', () => {
    const w = world(['beast', 'a'], 'last', TRAPS);
    const a = place(w, 'a', 6.5 * TILE, row);
    a.energy = 100;
    // (6 + 2) is even: this square is down until SPIKE_UP_AT_MS
    steps(w, SPIKE_WARN_AT_MS);
    expect(a.energy).toBe(100);
    expect(spikesAt(w.timeMs, 6, 2)).toBe(1);
    steps(w, SPIKE_UP_AT_MS - SPIKE_WARN_AT_MS + 50);
    expect(a.energy).toBe(100 - SPIKE_ENERGY);
    expect(w.flags(a) & F_HURT).toBeTruthy();
    expect(w.fx.filter((e) => e[0] === 's')).toHaveLength(1);
    // limping: no boost, and the spikes cannot hurt again yet
    w.setInput('a', 0, 0, true, false);
    steps(w, 300);
    expect(w.flags(a) & F_BOOST).toBeFalsy();
    expect(a.energy).toBe(100 - SPIKE_ENERGY);
    expect(speedOf(w.flags(a))).toBeCloseTo(BASE_SPEED * HURT_SPEED);
  });
  it('spikes next to each other take turns', () => {
    for (let t = 0; t < SPIKE_CYCLE_MS; t += 50) expect(spikesAt(t, 6, 2) === 2 && spikesAt(t, 7, 2) === 2).toBe(false);
  });
  it('spikes do nothing to a Beast', () => {
    const w = world(['beast', 'a'], 'last', TRAPS);
    const b = place(w, 'beast', 6.5 * TILE, row);
    place(w, 'a', 1.5 * TILE, 1.5 * TILE);
    steps(w, SPIKE_CYCLE_MS);
    expect(w.flags(b) & F_HURT).toBeFalsy();
    expect(w.fx.filter((e) => e[0] === 's')).toHaveLength(0);
  });
  it('a creaky board gives a moving Cousin away to the Beasts', () => {
    const w = world(['beast', 'a'], 'last', TRAPS);
    place(w, 'a', 8.5 * TILE, row);
    steps(w, 300);
    expect(w.fx.filter((e) => e[0] === 'n')).toHaveLength(0);
    w.setInput('a', 0, -0.1, false, false);
    steps(w, 100);
    expect(w.fx.filter((e) => e[0] === 'n')).toHaveLength(1);
  });
});

describe('Beast doors, while they are off', () => {
  it.skipIf(PORTALS_ON)('do nothing, even for a Beast', () => {
    const w = world(['beast', 'a'], 'last', MAP);
    const from = MAP.portals[0];
    const b = place(w, 'beast', from.x, from.y);
    steps(w, 500);
    expect([b.x, b.y]).toEqual([from.x, from.y]);
    expect(w.fx.filter((e) => e[0] === 't')).toHaveLength(0);
  });
});

describe('a full house', () => {
  it('starts every Cousin on the floor, no two on the very same spot, none in sight of the Beast', () => {
    const ids = ['beast', ...Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => `c${i}`)];
    const w = new World('last', ids, 'beast', [], MAP);
    const cousins = w.cousins();
    expect(cousins).toHaveLength(MAX_PLAYERS - 1);
    const seen = new Set(cousins.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`));
    expect(seen.size).toBe(MAX_PLAYERS - 1);
    for (const c of cousins) {
      expect(kindAt(MAP, c.x, c.y)).not.toBe(T_WALL);
      expect(sees(MAP, MAP.den.x, MAP.den.y, c.x, c.y)).toBe(false);
    }
  });
});

describe('leaving', () => {
  it('turns a Cousin when the last Beast walks out', () => {
    const w = world(['beast', 'a', 'c', 'd'], 'last', MAP);
    w.remove('beast', seeded(2));
    expect(w.beasts()).toHaveLength(1);
    expect(w.cousins()).toHaveLength(2);
  });
});
