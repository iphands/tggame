import { describe, expect, it } from 'vitest';
import { Bots } from '../server/src/bots';
import { BODY_R, WALL_T, BEAST_START_CLEAR, F_FLUNG, F_STEADY, GHOST_BUMP_COOLDOWN_MS, GHOST_FLING, GHOST_FLING_MS, GHOST_SHOVE, GHOST_SHOVE_MS, SPEEDS, F_SCARE_SHIFT, SCARE_MAX, COUNTDOWN_MS, CUTSCENE_MS, BOT_HEARS_CREAK, DREAD_STEPS, ESCAPE_CLOCK_MS, F_HELD, HEAD_START_MS, LAST_CLOCK_MS, MAX_PLAYERS, TICK_MS, TILE, WINDED_MS, tasksFor } from '../shared/src/constants';
import { T_CREAK } from '../shared/src/map';
import { MAP, MAPS } from '../shared/src/maps';
import { Game } from '../server/src/game';
import { sees, speedOf } from '../shared/src/sim';
import { join, place, run, seeded, started, table } from './helpers';

const snap = (g: Game, id: string) => g.snapFor(id, { fx: [], noisy: false })!;

describe('the lobby', () => {
  it('needs two players and the host to start', () => {
    const { g, ids } = table(1);
    g.start(ids[0]);
    expect(g.phase).toBe('lobby');
    const b = join(g, 'B');
    g.start(b.id);
    expect(g.phase).toBe('lobby');
    g.start(ids[0]);
    expect(g.phase).toBe('countdown');
  });
  it('lets only the host pick the mode', () => {
    const { g, ids } = table(2);
    g.configure(ids[1], 'escape');
    expect(g.settings.mode).toBe('last');
    g.configure(ids[0], 'escape');
    expect(g.settings.mode).toBe('escape');
  });
  it('lets the host pick the map, or leaves it to chance without a repeat', () => {
    // every map there is, not the one test house
    const g = new Game(seeded(1));
    const ids = ['A', 'B', 'C'].map((n) => join(g, n).id);
    // a random map until the host says otherwise
    g.configure(ids[1], undefined, 5);
    expect(g.settings.map).toBe(-1);
    g.configure(ids[0], undefined, 99);
    expect(g.settings.map).toBe(-1);
    g.configure(ids[0], undefined, 5);
    g.start(ids[0]);
    expect(g.viewFor(ids[0]).round!.map).toBe(5);
    expect(g.world!.map).toBe(MAPS[5]);
    g.abort(ids[0]);
    g.configure(ids[0], undefined, -1);
    let last = 5;
    for (let i = 0; i < 12; i++) {
      g.start(ids[0]);
      const now = g.viewFor(ids[0]).round!.map;
      expect(now).not.toBe(last);
      expect(g.world!.tasks).toHaveLength(0);
      last = now;
      g.abort(ids[0]);
    }
  });
  it('lets the host pick the speed: default, fast or faster, for everybody alike', () => {
    expect(SPEEDS.map((s) => s.name)).toEqual(['Default', 'Fast', 'Faster']);
    const went = SPEEDS.map((_, speed) => {
      const { g, ids } = table(3);
      g.configure(ids[1], undefined, undefined, speed);
      expect(g.settings.speed).toBe(0);
      g.configure(ids[0], undefined, undefined, 7);
      expect(g.settings.speed).toBe(0);
      g.configure(ids[0], undefined, undefined, speed);
      g.start(ids[0]);
      expect(g.viewFor(ids[0]).round!.speed).toBe(speed);
      const w = g.world!;
      const c = w.cousins()[0];
      const beast = w.beasts()[0];
      // out in the open, well apart, both heading the same way
      place(w, c.id, 15.5 * 40, 9.5 * 40);
      place(w, beast.id, 15.5 * 40, 16.5 * 40);
      beast.heldMs = 0;
      g.input(c.id, 1, 0, false, false);
      g.input(beast.id, 1, 0, false, false);
      run(g, 500);
      return [c.x - 15.5 * 40, beast.x - 15.5 * 40];
    });
    for (const [cousin, beast] of went) expect(beast).toBeCloseTo(cousin, 0);
    expect(went[1][0] / went[0][0]).toBeCloseTo(SPEEDS[1].x, 1);
    expect(went[2][0] / went[0][0]).toBeCloseTo(SPEEDS[2].x, 1);
  });
  it('seats bots up to the limit and gives a human a bot\'s seat', () => {
    const { g, ids } = table(1);
    for (let i = 0; i < MAX_PLAYERS + 6; i++) g.addBot(ids[0]);
    expect(g.players.size).toBe(MAX_PLAYERS);
    const j = join(g, 'Late');
    expect(g.players.size).toBe(MAX_PLAYERS);
    expect(g.viewFor(j.id).players.find((p) => p.id === j.id)!.spectator).toBe(false);
  });
});

describe('a round', () => {
  it('starts with exactly one Beast, held in its den, and everyone agrees who', () => {
    const { g, ids, w } = started(5);
    const views = ids.map((id) => g.viewFor(id).round!);
    for (const v of views) expect(v.sides).toEqual(views[0].sides);
    expect(Object.values(views[0].sides).filter((s) => s === 'b')).toHaveLength(1);
    expect(Object.values(views[0].sides).filter((s) => s === 'c')).toHaveLength(4);
    const beast = w.beasts()[0];
    expect(w.flags(beast) & F_HELD).toBeTruthy();
    run(g, HEAD_START_MS);
    expect(w.flags(beast) & F_HELD).toBeFalsy();
  });
  it('lets the Cousins run at once while the Beast is counted down for 3 seconds', () => {
    const { g, ids } = table(3);
    g.start(ids[0]);
    const w = g.world!;
    const c = w.cousins()[0];
    const beast = w.beasts()[0];
    const [cx, bx] = [c.x, beast.x];
    g.input(c.id, 1, 0, false, false);
    g.input(beast.id, 1, 0, false, false);
    run(g, 500);
    expect(c.x).toBeGreaterThan(cx);
    expect(beast.x).toBe(bx);
    // everybody is told how long is left, whoever they are
    for (const id of ids) expect(snap(g, id).go).toBeGreaterThan(HEAD_START_MS - 700);
    run(g, HEAD_START_MS - 400);
    expect(snap(g, ids[0]).go).toBe(0);
    run(g, 200);
    expect(beast.x).toBeGreaterThan(bx);
  });
  it('starts the Beast somewhere different from round to round, never in sight of a Cousin', () => {
    const { g, ids } = table(4, 7);
    const places = new Set<string>();
    for (let i = 0; i < 12; i++) {
      g.start(ids[0]);
      const w = g.world!;
      const beast = w.beasts()[0];
      places.add(`${beast.x},${beast.y}`);
      for (const c of w.cousins()) {
        expect(sees(MAP, beast.x, beast.y, c.x, c.y)).toBe(false);
        expect(Math.hypot(beast.x - c.x, beast.y - c.y)).toBeGreaterThanOrEqual(BEAST_START_CLEAR * 40);
      }
      g.abort(ids[0]);
    }
    // the test house is small: every map there is is held to more (tests/maps.test.ts)
    expect(places.size).toBeGreaterThan(1);
  });
  it('takes turns at being the Beast', () => {
    const { g, ids } = table(3, 5);
    const firsts: string[] = [];
    for (let i = 0; i < 3; i++) {
      g.start(ids[0]);
      firsts.push(g.world!.firstBeast);
      g.abort(ids[0]);
    }
    expect(new Set(firsts).size).toBe(3);
  });
  it('ignores controls from someone who is not in it', () => {
    const { g, w } = started(3);
    const late = join(g, 'Late');
    expect(g.viewFor(late.id).players.find((p) => p.id === late.id)!.spectator).toBe(true);
    g.input(late.id, 1, 0, true, true);
    expect(w.body(late.id)).toBeUndefined();
    expect(snap(g, late.id).me).toBeNull();
  });
});

describe('what a player is told', () => {
  it('leaves out the other side when a wall is in the way', () => {
    const { g, w } = started(3);
    const beast = w.beasts()[0];
    const [a, c] = w.cousins();
    // the den is far from the hall and round several corners
    const ids = (viewer: string) => snap(g, viewer).bodies.map((b) => b[0]).sort();
    expect(ids(beast.id)).toEqual([beast.id]);
    expect(ids(a.id)).toEqual([a.id, c.id].sort());
    place(w, a.id, beast.x + 60, beast.y);
    expect(ids(beast.id)).toEqual([a.id, beast.id].sort());
    expect(ids(a.id)).toEqual([a.id, beast.id, c.id].sort());
    expect(ids(c.id)).toEqual([a.id, c.id].sort());
  });
  it('shows a watcher everything', () => {
    const { g, w } = started(3);
    const late = join(g, 'Late');
    expect(snap(g, late.id).bodies).toHaveLength(w.bodies.length);
  });
  it('tells only Beasts about noises, and only those in sight about dashes', () => {
    const { g, w } = started(3, 'escape');
    const beast = w.beasts()[0];
    const [a] = w.cousins();
    const frame = { fx: [['n', 100, 100, 1], ['l', beast.id], ['d', 0]] as never, noisy: true };
    expect(g.snapFor(beast.id, frame)!.fx.map((e) => e[0])).toEqual(['n', 'l', 'd']);
    expect(g.snapFor(a.id, frame)!.fx.map((e) => e[0])).toEqual(['d']);
    a.working = true;
    expect(g.snapFor(a.id, frame)!.fx.map((e) => e[0])).toEqual(['d', 'h']);
  });
  it('carries its own energy and waits', () => {
    const { g, w } = started(2);
    const c = w.cousins()[0];
    c.energy = 37.4;
    // unrounded, as everything its own tick reads: the player's screen carries it on from here
    expect(snap(g, c.id).me).toMatchObject({ e: 37.4, x: c.x, y: c.y, k: g.tick, still: 0, ack: 0, slack: null, on: 0 });
    expect(snap(g, c.id).pl).toBe((1 << MAP.pills.length) - 1);
    expect(snap(g, c.id).rt).toBe(w.steps);
  });
  it('lets a Cousin feel a Beast coming, through walls, without saying where', () => {
    const { g, w } = started(3);
    const beast = w.beasts()[0];
    const [a, c] = w.cousins();
    const dread = (id: string) => snap(g, id).me!.dread;
    // the Beast in the Cellar, one Cousin beside it, the other at the far end of the house
    place(w, beast.id, MAP.den.x, MAP.den.y);
    place(w, c.id, 37.5 * 40, 1.5 * 40);
    // still held at the start: no threat yet
    place(w, a.id, beast.x + 60, beast.y);
    expect(dread(a.id)).toBe(0);
    run(g, HEAD_START_MS);
    expect(dread(a.id)).toBe(DREAD_STEPS);
    // and it shows: a scared Cousin shivers, for anyone who can see them, and goes no slower for it
    const scare = (id: string) => (w.flags(w.body(id)!) >> F_SCARE_SHIFT) & SCARE_MAX;
    expect(scare(a.id)).toBe(SCARE_MAX);
    expect(scare(c.id)).toBe(0);
    expect(scare(beast.id)).toBe(0);
    expect(speedOf(w.flags(a))).toBe(speedOf(0));
    expect(dread(c.id)).toBe(0);
    expect(dread(beast.id)).toBe(0);
    // the same from either side, and with a wall between: the Kitchen and the Library share one
    place(w, beast.id, 13.5 * 40, 6.5 * 40);
    place(w, a.id, 13.5 * 40 - 200, 6.5 * 40);
    place(w, c.id, 13.5 * 40 + 200, 6.5 * 40);
    expect(dread(a.id)).toBeGreaterThan(0);
    expect(dread(a.id)).toBeLessThan(DREAD_STEPS);
    expect(dread(a.id)).toBe(dread(c.id));
    expect(snap(g, a.id).bodies.map((b) => b[0])).not.toContain(beast.id);
    // further off it fades, and a Beast that is still turning does not count
    place(w, a.id, 13.5 * 40 - 400, 6.5 * 40);
    expect(dread(a.id)).toBeLessThan(dread(c.id));
    beast.convertMs = 1000;
    expect(dread(c.id)).toBe(0);
  });
});

/** Turn a Cousin by hand, as a catch would. */
function turn(g: Game, id: string): void {
  // by nobody: a catch by a Beast would stop the round for the cutscene, which has its own tests
  (g.world as unknown as { convert(c: unknown, by: string): void }).convert(g.world!.body(id), '');
}

describe('Last Cousin Standing', () => {
  it('has no chores', () => {
    const { g, ids, w } = started(4);
    expect(w.tasks).toHaveLength(0);
    expect(g.viewFor(ids[0]).round!.tasks).toEqual([]);
    expect(snap(g, ids[0]).tk).toEqual([]);
  });
  it('is won by the last Cousin left', () => {
    const { g, ids, w } = started(4);
    const [a, b, c] = w.cousins().map((x) => x.id);
    turn(g, a);
    run(g, TICK_MS * 2);
    expect(g.phase).toBe('play');
    turn(g, b);
    run(g, TICK_MS * 2);
    expect(g.phase).toBe('finale');
    const r = g.viewFor(ids[0]).result!;
    expect(r).toMatchObject({ winner: 'cousins', why: 'last', survivors: [c] });
    expect(r.catches.map((x) => x.who)).toEqual([a, b]);
  });
  it('goes to the Beasts when the last two fall together', () => {
    const { g, ids, w } = started(3);
    for (const c of w.cousins()) turn(g, c.id);
    run(g, TICK_MS * 2);
    expect(g.viewFor(ids[0]).result).toMatchObject({ winner: 'beasts', why: 'caught', survivors: [] });
  });
  it('with two players, the Cousin must outlast the clock', () => {
    const { g, ids } = started(2);
    run(g, 5000);
    expect(g.phase).toBe('play');
    run(g, LAST_CLOCK_MS);
    expect(g.viewFor(ids[0]).result).toMatchObject({ winner: 'cousins', why: 'clock' });
  });
});

describe('Escape', () => {
  it('has two exits, and which opens first changes from round to round', () => {
    const { g, ids } = table(3);
    g.configure(ids[0], 'escape');
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) {
      g.start(ids[0]);
      const no = g.viewFor(ids[0]).round!.exit;
      expect(g.world!.exit).toBe(MAP.exits[no]);
      seen.add(no);
      g.abort(ids[0]);
    }
    expect(seen.size).toBe(2);
  });
  it('lays out one chore more than there are Cousins', () => {
    const { g, ids, w } = started(4, 'escape');
    expect(w.tasks).toHaveLength(tasksFor(3));
    expect(g.viewFor(ids[0]).round!.tasks).toHaveLength(tasksFor(3));
    expect(snap(g, ids[0]).tk).toHaveLength(tasksFor(3));
  });
  it('tells everyone that the Beast is winded and for how long, whether they can see her or not', () => {
    const { g, ids, w } = started(4, 'escape');
    const beast = w.beasts()[0];
    const [a, b] = w.cousins();
    run(g, HEAD_START_MS);
    for (const id of ids) expect(snap(g, id).w).toBe(0);
    w.settle(place(w, a.id, beast.x + 10, beast.y));
    run(g, TICK_MS * 2);
    expect(a.ghost).toBe(true);
    // it does not run down while the catch is being shown
    run(g, CUTSCENE_MS - 100);
    for (const id of ids) expect(snap(g, id).w).toBe(WINDED_MS);
    run(g, 1100);
    const far = snap(g, b.id);
    expect(far.bodies.map((s) => s[0])).not.toContain(beast.id);
    expect(far.w).toBeGreaterThan(WINDED_MS - 1100);
    expect(far.w).toBeLessThan(WINDED_MS - 900);
    // (a ghost may bump her at the last moment: keep it off)
    a.bumpWaitMs = 1e9;
    run(g, WINDED_MS);
    for (const id of ids) expect(snap(g, id).w).toBe(0);
  });
  it('tells only the Cousin who was at a finished chore of the energy it gave', () => {
    const { g, ids, w } = started(4, 'escape');
    const [a] = w.cousins();
    const t = w.tasks[0];
    t.progress = 0.999;
    place(w, a.id, t.x, t.y);
    a.energy = 0;
    w.fx = [];
    g.input(a.id, 0, 0, false, true);
    run(g, 100);
    const frame = g.frame()!;
    const told = ids.filter((id) => g.snapFor(id, frame)!.fx.some((e) => e[0] === 'e'));
    expect(told).toEqual([a.id]);
  });
  it('goes on until every Cousin still free has got out or been caught', () => {
    const { g, ids, w } = started(4, 'escape');
    for (const t of w.tasks) t.progress = 1;
    w.open = 1;
    const [a, b, c] = w.cousins();
    for (const x of [a, b]) {
      place(w, x.id, w.exit.x, w.exit.y);
      g.input(x.id, 0, 0, false, true);
    }
    run(g, 2000);
    // two are out, one is still in the house: the round is not over
    expect(w.escaped).toEqual([a.id, b.id]);
    expect(g.phase).toBe('play');
    expect(g.viewFor(ids[0]).round!.sides[a.id]).toBe('x');
    // someone who is out sees the whole house
    expect(snap(g, a.id).bodies.map((s) => s[0])).toContain(w.firstBeast);
    turn(g, c.id);
    run(g, TICK_MS * 2);
    expect(g.viewFor(ids[0]).result).toMatchObject({ winner: 'cousins', why: 'escaped', escaped: [a.id, b.id], survivors: [] });
  });
  it('ends at once when the last Cousin in the house gets out', () => {
    const { g, ids, w } = started(3, 'escape');
    for (const t of w.tasks) t.progress = 1;
    w.open = 1;
    for (const x of w.cousins()) {
      place(w, x.id, w.exit.x, w.exit.y);
      g.input(x.id, 0, 0, false, true);
    }
    run(g, 2000);
    expect(g.viewFor(ids[0]).result).toMatchObject({ winner: 'cousins', why: 'escaped' });
    expect(g.viewFor(ids[0]).result!.escaped).toHaveLength(2);
  });
  it('counts whoever got out if the clock runs out on the rest', () => {
    const { g, ids, w } = started(4, 'escape');
    for (const t of w.tasks) t.progress = 1;
    w.open = 1;
    const [a, b, c] = w.cousins();
    place(w, a.id, w.exit.x, w.exit.y);
    g.input(a.id, 0, 0, false, true);
    run(g, 2000);
    // the Beast and the other two stand apart for the rest of the night
    place(w, w.firstBeast, MAP.den.x, MAP.den.y);
    place(w, b.id, MAP.cousinStarts[0].x, MAP.cousinStarts[0].y);
    place(w, c.id, MAP.cousinStarts[1].x, MAP.cousinStarts[1].y);
    run(g, ESCAPE_CLOCK_MS);
    expect(g.viewFor(ids[0]).result).toMatchObject({ winner: 'cousins', why: 'escaped', escaped: [a.id], survivors: [b.id, c.id] });
  });
  it('goes to the Beasts when everyone is caught, or the clock runs out', () => {
    const one = started(3, 'escape');
    for (const c of one.w.cousins()) turn(one.g, c.id);
    run(one.g, TICK_MS * 2);
    expect(one.g.viewFor(one.ids[0]).result).toMatchObject({ winner: 'beasts', why: 'caught' });
    const two = started(3, 'escape');
    run(two.g, ESCAPE_CLOCK_MS + 100);
    expect(two.g.viewFor(two.ids[0]).result).toMatchObject({ winner: 'beasts', why: 'clock' });
  });
  it('does not end when only one Cousin is left', () => {
    const { g, w } = started(4, 'escape');
    const [a, b] = w.cousins();
    turn(g, a.id);
    turn(g, b.id);
    run(g, TICK_MS * 2);
    expect(g.phase).toBe('play');
  });
});

/** Exactly so many ticks, one at a time. */
const ticks = (g: { step(ms: number): void }, n: number): void => {
  for (let i = 0; i < n; i++) g.step(TICK_MS);
};

describe('controls that name their tick', () => {
  const stamped = (g: ReturnType<typeof started>['g'], id: string, seq: number, tick: number, x = 1, y = 0, b = false, a = false) => g.input(id, x, y, b, a, { seq, tick });

  it('wait for it, and are done on it', () => {
    const { g, w } = started(2);
    const c = w.cousins()[0];
    const x0 = c.x;
    stamped(g, c.id, 1, g.tick + 4);
    run(g, TICK_MS * 3);
    expect(c.x).toBe(x0);
    expect(snap(g, c.id).me).toMatchObject({ ack: 0, slack: 3 });
    run(g, TICK_MS);
    expect(c.x).toBeGreaterThan(x0);
    expect(snap(g, c.id).me).toMatchObject({ ack: 1, slack: null });
  });

  it('are done on the very next tick when they come late, and say how late', () => {
    const { g, w } = started(2);
    const c = w.cousins()[0];
    const x0 = c.x;
    stamped(g, c.id, 1, g.tick - 5);
    run(g, TICK_MS);
    expect(c.x).toBeGreaterThan(x0);
    expect(snap(g, c.id).me).toMatchObject({ ack: 1, slack: -6 });
  });

  it('without a stamp are done as they arrive, as a bot or a script sends them', () => {
    const { g, w } = started(2);
    const c = w.cousins()[0];
    const x0 = c.x;
    g.input(c.id, 1, 0, false, false);
    run(g, TICK_MS);
    expect(c.x).toBeGreaterThan(x0);
    expect(snap(g, c.id).me!.ack).toBe(0);
  });

  it('are taken while a catch is shown too, so nothing piles up, and the round stands still for whole ticks', () => {
    const { g, w } = started(4);
    const beast = w.beasts()[0];
    const [a, b] = w.cousins();
    run(g, HEAD_START_MS);
    place(w, a.id, beast.x + 10, beast.y);
    run(g, TICK_MS);
    const still = snap(g, b.id).me!.still;
    expect(still).toBe(Math.round(CUTSCENE_MS / TICK_MS));
    const at = b.x;
    stamped(g, b.id, 1, g.tick + 2);
    ticks(g, 3);
    expect(snap(g, b.id).me).toMatchObject({ ack: 1, still: still - 3, ix: 1 });
    expect(b.x).toBe(at);
    // and it moves on the very tick the count runs out
    const steps = w.steps;
    ticks(g, still - 3);
    expect([snap(g, b.id).me!.still, w.steps, b.x]).toEqual([0, steps, at]);
    ticks(g, 1);
    expect(w.steps).toBe(steps + 1);
    expect(b.x).toBeGreaterThan(at);
  });

  it('a press made while a catch is shown is not kept for when the round goes on', () => {
    const { g, w } = started(4);
    const beast = w.beasts()[0];
    const [a] = w.cousins();
    run(g, HEAD_START_MS);
    place(w, a.id, beast.x + 10, beast.y);
    run(g, TICK_MS);
    g.input(beast.id, 0, 0, false, true);
    run(g, CUTSCENE_MS + 200);
    expect(beast.dashMs).toBeLessThanOrEqual(0);
  });

  it("a player's round trip decides how late they see the others, until a bot takes over", () => {
    const { g, w } = started(3);
    const c = w.cousins()[0];
    expect(c.view).toBe(0);
    g.notePing(c.id, 250);
    expect(c.view).toBe(18);
    g.drop(c.id);
    expect(c.view).toBe(0);
    g.notePing(c.id, 250); // (a last word from the socket on its way out)
    expect(c.view).toBe(0);
  });

  it('are forgotten when the player goes, drops off or comes back on a new page', () => {
    const { g, w, tokens, ids } = started(4);
    const c = w.cousins()[0];
    const token = tokens[ids.indexOf(c.id)];
    stamped(g, c.id, 7, g.tick + 1);
    run(g, TICK_MS);
    expect(snap(g, c.id).me!.ack).toBe(7);
    // dropped: what was waiting is not done, and the bot takes over
    stamped(g, c.id, 8, g.tick + 10);
    g.drop(c.id);
    run(g, TICK_MS * 12);
    expect(snap(g, c.id).me!.ack).toBe(7);
    // back on a fresh page, which counts from one again and has let go of everything
    join(g, 'whoever', token);
    expect(snap(g, c.id).me).toMatchObject({ ack: 0, ix: 0, iy: 0, held: 0 });
    stamped(g, c.id, 1, g.tick + 1);
    run(g, TICK_MS);
    expect(snap(g, c.id).me!.ack).toBe(1);
    // somebody only watching has nothing to steer
    const tv = g.join('TV', undefined, true) as { id: string };
    stamped(g, tv.id, 1, g.tick + 1);
    run(g, TICK_MS);
    expect(snap(g, tv.id).me).toBeNull();
  });
});

describe('a creaky board', () => {
  it('sends a bot Beast to look about six times in ten, and a chore always does', () => {
    const { w } = started(3);
    const heard = (chance: number): number => {
      const rng = seeded(4);
      let n = 0;
      for (let i = 0; i < 500; i++) {
        const bots = new Bots();
        const beast = w.beasts()[0];
        bots.think(w, beast, rng, 150); // (it has a mind from its first thought on)
        bots.hear(100, 100, chance, rng);
        const mind = (bots as unknown as { minds: Map<string, { heard: unknown }> }).minds.get(beast.id)!;
        if (mind.heard) n++;
      }
      return n / 500;
    };
    expect(heard(BOT_HEARS_CREAK)).toBeGreaterThan(0.53);
    expect(heard(BOT_HEARS_CREAK)).toBeLessThan(0.67);
    expect(heard(1)).toBe(1);
  });

  it('is heard once by the bots, though the events are sent off and cleared in between', () => {
    const { g, w } = started(3);
    const bots = (g as unknown as { bots: Bots }).bots;
    const calls: number[] = [];
    bots.hear = (_x, _y, chance) => void calls.push(chance);
    const c = w.cousins()[0];
    const i = [...MAP.kind].findIndex((k) => k === T_CREAK);
    for (const odd of [0, 1]) {
      place(w, c.id, ((i % MAP.cols) + 0.5) * TILE, (Math.floor(i / MAP.cols) + 0.5) * TILE);
      c.creakMs = 0;
      g.input(c.id, 0.1, 0, false, false);
      // whichever tick it falls on: the server drains the events after every other one
      for (let t = 0; t < 4; t++) {
        g.step(TICK_MS);
        if (t % 2 === odd) g.frame();
      }
    }
    expect(calls).toEqual([BOT_HEARS_CREAK, BOT_HEARS_CREAK]);
  });
});

describe('a catch', () => {
  it('stops the whole round for the cutscene, then lets it go on', () => {
    const { g, ids, w } = started(4);
    const beast = w.beasts()[0];
    const [a, b] = w.cousins();
    run(g, HEAD_START_MS);
    const played = snap(g, ids[0]).rt;
    place(w, a.id, beast.x + 10, beast.y);
    run(g, TICK_MS);
    expect(a.role).toBe('beast');
    expect(snap(g, ids[0]).hold).toBeGreaterThan(CUTSCENE_MS - 100);
    // nobody moves, the clock stands still, nobody else is caught
    const at = b.x;
    g.input(b.id, 1, 0, false, false);
    place(w, b.id, at, b.y);
    run(g, CUTSCENE_MS - 200);
    expect(b.x).toBe(at);
    expect(snap(g, ids[0]).rt).toBe(played + 1);
    expect(snap(g, ids[0]).hold).toBeGreaterThan(0);
    run(g, 400);
    expect(snap(g, ids[0]).hold).toBe(0);
    expect(b.x).toBeGreaterThan(at);
  });
  it('can be forced on a test server', () => {
    const { g, w } = started(3);
    expect(g.debugCatch()).toBe(false);
    run(g, HEAD_START_MS);
    expect(g.debugCatch()).toBe(true);
    run(g, TICK_MS);
    expect(w.catches).toHaveLength(1);
  });
  it('that ends the round is shown before the result', () => {
    const { g, w } = started(2);
    const beast = w.beasts()[0];
    const [a] = w.cousins();
    run(g, HEAD_START_MS);
    place(w, a.id, beast.x + 10, beast.y);
    run(g, TICK_MS * 2);
    expect(g.phase).toBe('play');
    run(g, CUTSCENE_MS);
    expect(g.phase).toBe('finale');
  });
});

describe('ghosts', () => {
  it('are what a caught Cousin becomes in Escape: the Beast stays alone', () => {
    const { g, ids, w } = started(4, 'escape');
    const beast = w.beasts()[0];
    const [a, b] = w.cousins();
    run(g, HEAD_START_MS);
    place(w, a.id, beast.x + 10, beast.y);
    run(g, TICK_MS * 2);
    expect(a.ghost).toBe(true);
    expect(a.role).toBe('cousin');
    expect(w.beasts()).toHaveLength(1);
    expect(w.cousins()).toHaveLength(2);
    expect(g.viewFor(ids[0]).round!.sides[a.id]).toBe('g');
    expect(g.phase).toBe('play');
    // cannot be caught again, and does not stop the Beast, once she has her breath back, catching someone else behind it
    run(g, CUTSCENE_MS + WINDED_MS + 100);
    expect(w.catches).toHaveLength(1);
    place(w, b.id, beast.x + 12, beast.y);
    run(g, TICK_MS * 2);
    expect(b.ghost).toBe(true);
  });
  it('see everyone and are seen by nobody living', () => {
    const { g, w } = started(4, 'escape');
    const beast = w.beasts()[0];
    const [a, b] = w.cousins();
    turn(g, a.id);
    const seen = (id: string) => snap(g, id).bodies.map((s) => s[0]);
    expect(seen(a.id)).toHaveLength(4);
    expect(seen(b.id)).not.toContain(a.id);
    place(w, a.id, beast.x + 40, beast.y);
    expect(seen(beast.id)).not.toContain(a.id);
    expect(snap(g, a.id).me!.dread).toBe(0);
    // another ghost does see them
    turn(g, b.id);
    expect(seen(b.id)).toContain(a.id);
  });
  it('drift through walls but not out of the house, and can do nothing', () => {
    const { g, w } = started(3, 'escape');
    const [a] = w.cousins();
    for (const t of w.tasks) t.progress = 0;
    turn(g, a.id);
    place(w, a.id, MAP.cousinStarts[0].x, MAP.cousinStarts[0].y);
    g.input(a.id, -1, 0, true, false);
    run(g, 20_000);
    // from the Hall, through every wall, to the inside of the west wall
    expect(a.x).toBe(40);
    const t = w.tasks[0];
    place(w, a.id, t.x, t.y);
    g.input(a.id, 0, 0, false, true);
    run(g, 2000);
    expect(t.progress).toBe(0);
    const pill = MAP.pills[0];
    a.energy = 0;
    place(w, a.id, pill.x, pill.y);
    run(g, 100);
    expect(a.energy).toBe(0);
  });
  it('can bump the Beast: a throw for her, a longer one back and a wait for the ghost', () => {
    const { g, w } = started(4, 'escape');
    const beast = w.beasts()[0];
    const [a] = w.cousins();
    run(g, HEAD_START_MS);
    turn(g, a.id);
    // out in the Hall, the ghost just to the west of her
    place(w, beast.id, 14.5 * 40, 9.5 * 40);
    place(w, a.id, 14.5 * 40 - 20, 9.5 * 40);
    run(g, TICK_MS);
    expect(w.flags(a) & F_FLUNG).toBeTruthy();
    // she is thrown east, whatever her stick says, and can catch no one on the way
    expect(w.flags(beast) & F_FLUNG).toBeTruthy();
    g.input(beast.id, -1, 0, false, false);
    run(g, GHOST_SHOVE_MS);
    expect(w.flags(beast) & F_FLUNG).toBeFalsy();
    expect(beast.x - 14.5 * 40).toBeGreaterThan(GHOST_SHOVE - 20);
    expect(beast.x - 14.5 * 40).toBeLessThan(GHOST_SHOVE + 20);
    g.input(beast.id, 0, 0, false, false);
    // she feels it, but still cannot see who did it
    expect(snap(g, beast.id).bodies.find((s) => s[0] === a.id)).toBeUndefined();
    expect(w.fx.filter((e) => e[0] === 'g')).toEqual([['g', a.id, beast.id, 14.5 * 40, 9.5 * 40]]);
    // thrown west, whatever the stick says, well away and through the wall
    g.input(a.id, 1, 0, false, false);
    run(g, Math.max(0, GHOST_FLING_MS + 50 - GHOST_SHOVE_MS));
    expect(w.flags(a) & F_FLUNG).toBeFalsy();
    expect(14.5 * 40 - a.x).toBeGreaterThan(GHOST_FLING - 120);
    // straight back at her: nothing happens until the wait is over
    place(w, beast.id, 14.5 * 40, 9.5 * 40);
    const at = beast.x;
    place(w, a.id, beast.x - 20, beast.y);
    g.input(a.id, 0, 0, false, false);
    run(g, GHOST_BUMP_COOLDOWN_MS - 200);
    expect(beast.x).toBe(at);
    run(g, 400);
    expect(w.flags(beast) & F_FLUNG).toBeTruthy();
    run(g, GHOST_SHOVE_MS);
    expect(beast.x - at).toBeGreaterThan(GHOST_SHOVE - 20);
  });
  it('tells a ghost its wait, whoever sees her that she cannot be bumped, and of a bounce off her dash only those who see her', () => {
    const { g, w } = started(5, 'escape');
    const beast = w.beasts()[0];
    const [a, near, far] = w.cousins();
    run(g, HEAD_START_MS);
    turn(g, a.id);
    expect(snap(g, a.id).me!.bw).toBeUndefined();
    place(w, beast.id, 14.5 * 40, 9.5 * 40);
    place(w, near.id, 14.5 * 40, 9.5 * 40 + 90);
    place(w, far.id, 38.5 * 40, 3.5 * 40);
    place(w, a.id, 14.5 * 40 - 20, 9.5 * 40);
    g.input(beast.id, 1, 0, false, true);
    run(g, TICK_MS);
    const frame = g.frame()!;
    const bonks = (id: string) => g.snapFor(id, frame)!.fx.filter((e) => e[0] === 'k').length;
    expect([beast, a, near, far].map((b) => bonks(b.id))).toEqual([1, 1, 1, 0]);
    expect(snap(g, a.id).me!.bw).toBe(GHOST_FLING_MS + GHOST_BUMP_COOLDOWN_MS);
    expect(snap(g, near.id).me!.bw).toBeUndefined();
    // and a bump, once the dash is over
    run(g, 500);
    a.bumpWaitMs = 0;
    place(w, a.id, beast.x - 20, beast.y);
    run(g, TICK_MS);
    place(w, near.id, beast.x, beast.y + 90);
    expect(snap(g, near.id).bodies.find((s) => s[0] === beast.id)![3] & F_STEADY).toBeTruthy();
  });
  it('cannot shove the Beast through a wall, or bump one still held at the start', () => {
    const { g, w } = started(3, 'escape');
    const beast = w.beasts()[0];
    const [a] = w.cousins();
    turn(g, a.id);
    place(w, a.id, beast.x - 20, beast.y);
    run(g, 200);
    expect(w.fx.filter((e) => e[0] === 'g')).toHaveLength(0);
    run(g, HEAD_START_MS);
    // hard against the east wall of the house
    place(w, beast.id, 39 * 40 - 13, 3.5 * 40);
    a.bumpWaitMs = 0;
    place(w, a.id, 39 * 40 - 33, 3.5 * 40);
    run(g, TICK_MS);
    expect(w.flags(a) & F_FLUNG).toBeTruthy();
    expect(w.flags(beast) & F_FLUNG).toBeTruthy();
    run(g, GHOST_SHOVE_MS);
    // as far as the face of the wall, and no further
    expect(beast.x).toBeCloseTo(39 * 40 + (40 - WALL_T) / 2 - BODY_R, 0);
  });
  it('do not happen in Last Cousin Standing', () => {
    const { g, w } = started(4);
    const [a] = w.cousins();
    turn(g, a.id);
    expect(a.ghost).toBe(false);
    expect(a.role).toBe('beast');
  });
  it('are not who takes over when the Beast leaves', () => {
    const { g, w } = started(5, 'escape');
    const [a] = w.cousins();
    turn(g, a.id);
    g.leave(w.firstBeast);
    expect(w.beasts()).toHaveLength(1);
    expect(w.beasts()[0].ghost).toBe(false);
    expect(g.phase).toBe('play');
  });
});

describe('only watching', () => {
  it('gives up the seat, is never dealt in, and sees the whole house', () => {
    const { g, ids } = table(3);
    const tv = join(g, 'TV');
    g.watch(tv.id, true);
    const me = () => g.viewFor(tv.id).players.find((p) => p.id === tv.id)!;
    expect(me()).toMatchObject({ spectator: true, watcher: true });
    g.start(ids[0]);
    run(g, COUNTDOWN_MS + TICK_MS);
    const w = g.world!;
    expect(w.bodies).toHaveLength(3);
    expect(snap(g, tv.id).bodies).toHaveLength(3);
    expect(snap(g, tv.id).me).toBeNull();
    // still only watching in the next lobby, and the host is still a player
    g.abort(ids[0]);
    expect(me()).toMatchObject({ spectator: true, watcher: true });
    expect(g.hostId()).toBe(ids[0]);
    g.watch(tv.id, false);
    expect(me()).toMatchObject({ spectator: false, watcher: false });
  });
  it('does not take up a seat or count toward the two a round needs', () => {
    const { g, ids } = table(1);
    const tv = join(g, 'TV');
    g.watch(tv.id, true);
    g.start(ids[0]);
    expect(g.phase).toBe('lobby');
    for (let i = 0; i < MAX_PLAYERS + 6; i++) g.addBot(ids[0]);
    expect(g.viewFor(ids[0]).players.filter((p) => !p.spectator)).toHaveLength(MAX_PLAYERS);
  });
  it('chosen mid-round takes the body out of the round', () => {
    const { g, ids, w } = started(4);
    const c = w.cousins()[0];
    g.watch(c.id, true);
    expect(w.body(c.id)).toBeUndefined();
    expect(g.phase).toBe('play');
    expect(g.viewFor(ids[0]).round!.sides[c.id]).toBeUndefined();
  });
});

describe('coming and going', () => {
  it('keeps a dropped player\'s body, plays it, and hands it back', () => {
    const { g, ids, tokens, w } = started(3);
    g.drop(ids[1]);
    expect(g.viewFor(ids[0]).players.find((p) => p.id === ids[1])!.connected).toBe(false);
    expect(w.body(ids[1])).toBeDefined();
    const back = join(g, 'whoever', tokens[1]);
    expect(back).toMatchObject({ id: ids[1], resumed: true });
  });
  it('gives the hunt to a Cousin when the only Beast leaves', () => {
    const { g, w } = started(4);
    g.leave(w.firstBeast);
    expect(g.phase).toBe('play');
    expect(w.beasts()).toHaveLength(1);
    expect(w.cousins()).toHaveLength(2);
  });
  it('ends the round when a leaving Cousin leaves one behind', () => {
    const { g, ids, w } = started(3);
    const [a, b] = w.cousins();
    g.leave(a.id);
    expect(g.phase).toBe('finale');
    expect(g.viewFor(ids[0]).result).toMatchObject({ winner: 'cousins', survivors: [b.id] });
  });
  it('goes back to the lobby when one player is left', () => {
    const { g, ids } = started(2);
    g.leave(ids[1]);
    expect(g.phase).toBe('lobby');
  });
  it('goes back to the lobby after the result, with watchers seated', () => {
    const { g, ids, w } = started(3);
    const late = join(g, 'Late');
    for (const c of w.cousins()) turn(g, c.id);
    run(g, TICK_MS * 2);
    g.again(ids[0]);
    expect(g.phase).toBe('lobby');
    expect(g.viewFor(late.id).players.every((p) => !p.spectator)).toBe(true);
  });
  it('clears an abandoned table', () => {
    const g = new Game(seeded(1));
    const a = join(g, 'A');
    g.addBot(a.id);
    g.start(a.id);
    g.reset();
    expect(g.players.size).toBe(0);
    expect(g.phase).toBe('lobby');
  });
});
