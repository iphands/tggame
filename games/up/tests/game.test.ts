import { describe, expect, it } from 'vitest';
import { join, run, runUntil, seat } from '@tggame/base/testing/party';
import { seeded } from '@tggame/base/testing/seeded';
import { Game } from '../server/src/game';
import { COUNTDOWN_MS, FINALE_MS, MAX_PLAYERS, OVER_MS, PHYS, ROUND_MS, TICK_MS } from '../shared/src/constants';
import { DID_USE, applyCmd, newCat } from '../shared/src/sim';
import { build, newDeck } from '../shared/src/tower';
import { FX_BOOP, FX_GOT, FX_LOAF } from '../shared/src/types';
import { World, unwrap } from '../server/src/world';

const table = (n: number, seed = 1) => seat(new Game(seeded(seed)), n);
function started(n: number, bots = 0, seed = 1) {
  const t = table(n, seed);
  for (let i = 0; i < bots; i++) t.g.addBot(t.ids[0]);
  t.g.start(t.ids[0]);
  run(t.g, COUNTDOWN_MS + TICK_MS);
  return t;
}
/** Put a cat on a ledge. */
function stand(g: Game, id: string, ledge: number): void {
  const c = g.world!.climbers.get(id)!.cat;
  const l = g.world!.deck.plats[ledge];
  Object.assign(c, { x: l.x + l.w / 2, y: l.y - PHYS.playerH, vx: 0, vy: 0, grounded: true, platIdx: ledge });
}

describe('a round', () => {
  it('is started by the host, alone if need be', () => {
    const { g, ids } = table(2);
    g.start(ids[1]);
    expect(g.phase).toBe('lobby');
    g.start(ids[0]);
    expect(g.phase).toBe('countdown');
    expect(g.world!.climbers.size).toBe(2);
  });
  it('holds everybody still until the count is over', () => {
    const { g, ids } = table(1);
    g.start(ids[0]);
    const { cat } = g.world!.climbers.get(ids[0])!;
    const x = cat.x;
    g.command(ids[0], { k: 'in', b: 6 });
    run(g, COUNTDOWN_MS - 100);
    expect(cat.x).toBe(x);
    run(g, 400);
    expect(g.phase).toBe('play');
    expect(cat.x).toBeGreaterThan(x);
    expect(cat.grounded).toBe(true); // a jump held down all along is not a jump
  });
  it('goes to the first to the top, and then to the lobby by way of the results', () => {
    const { g, ids } = started(3);
    stand(g, ids[2], 5);
    stand(g, ids[1], g.world!.deck.tower.goal);
    run(g, 50);
    expect(g.phase).toBe('over');
    expect(g.viewFor(ids[0]).winner).toBe(ids[1]);
    // the clock stops where it was
    const { left } = g.snapFor(ids[0], g.frame()!);
    expect(left).toBeGreaterThan(ROUND_MS - 1000);
    run(g, OVER_MS / 2);
    expect(g.snapFor(ids[0], g.frame()!).left).toBe(left);
    run(g, OVER_MS / 2);
    expect(g.phase).toBe('finale');
    expect(g.result!.standings.map((s) => s.id)).toEqual([ids[1], ids[2], ids[0]]);
    run(g, FINALE_MS);
    expect(g.phase).toBe('lobby');
  });
  it('goes to the highest when time is up', () => {
    const { g, ids } = started(3);
    stand(g, ids[1], 6);
    stand(g, ids[2], 3);
    run(g, ROUND_MS);
    expect(g.phase).toBe('over');
    expect(g.result!.winner).toBeNull();
    expect(g.result!.standings.map((s) => s.id)).toEqual([ids[1], ids[2], ids[0]]);
  });
  it('counts a long way down as a fall, and puts the cat back in its box', () => {
    const { g, ids } = started(1);
    stand(g, ids[0], g.world!.deck.tower.ledges.findIndex((l) => l.zone === 1 && l.kind === 'floor'));
    run(g, 100);
    const c = g.world!.climbers.get(ids[0])!;
    expect(c.cat.box).toBe(c.cat.platIdx);
    Object.assign(c.cat, { x: 0, y: c.cat.y + 200, grounded: false, platIdx: -1, vy: 900 }); // off the side of it
    run(g, 3000);
    expect(c.tally.falls).toBe(1);
    // and there it is, in its box
    expect(c.cat.platIdx).toBe(c.cat.box);
  });
  it.each([1, 2, 3])('is won by bots, in good time but not at once (seed %i)', (seed) => {
    const { g } = started(1, 4, seed);
    const ms = runUntil(g, () => g.phase === 'over', ROUND_MS);
    expect(g.players.get(g.world!.winner!)?.bot).toBe(true);
    console.log(`bots, seed ${seed}: ${Math.round(ms / 1000)} s`);
    expect(ms).toBeGreaterThan(70_000);
    expect(ms).toBeLessThan(330_000);
  });
});

describe('coming and going', () => {
  it('puts a late comer on the ground, there and then', () => {
    const { g } = started(1);
    const { id } = join(g, 'Late');
    expect(g.world!.climbers.has(id)).toBe(true);
  });
  it('keeps the cat of somebody who dropped off, sitting where it was, and gives it back', () => {
    const { g, ids, tokens } = started(2);
    stand(g, ids[1], 4);
    g.command(ids[1], { k: 'in', b: 2 });
    g.drop(ids[1]);
    run(g, 2000);
    expect(g.world!.climbers.get(ids[1])!.cat.platIdx).toBe(4);
    expect(g.frame()!.cats.find((c) => c[0] === ids[1])![3] & 4).toBe(4);
    expect(join(g, '', tokens[1])).toMatchObject({ id: ids[1], resumed: true });
  });
  it('gives a bot’s place to a person, and none to a watcher', () => {
    const { g } = started(1, MAX_PLAYERS - 1);
    const tv = g.join('TV', undefined, true) as { id: string };
    expect(g.world!.climbers.size).toBe(MAX_PLAYERS);
    expect(g.snapFor(tv.id, g.frame()!).me).toBeNull();
    const { id } = join(g, 'Late');
    expect(g.world!.climbers.has(id)).toBe(true);
    expect(g.world!.climbers.size).toBe(MAX_PLAYERS);
  });
  it('is over when the last player has gone', () => {
    const { g, ids } = started(1);
    g.leave(ids[0]);
    expect(g.phase).toBe('lobby');
  });
});

describe('paws', () => {
  /** Two cats side by side on a floor, the first looking at the second, with the count long over. */
  function pair() {
    const t = started(2);
    const { g, ids } = t;
    const l = g.world!.deck.tower.ledges.findIndex((x) => x.kind === 'floor');
    stand(g, ids[0], l);
    stand(g, ids[1], l);
    const [a, b] = ids.map((id) => g.world!.climbers.get(id)!);
    b.cat.x = a.cat.x + 50;
    run(g, 40);
    g.frame();
    return { ...t, a, b };
  }
  it('boops whoever is in front, and off they go', () => {
    const { g, ids, a, b } = pair();
    const x = b.cat.x;
    g.command(ids[0], { k: 'paw' });
    run(g, 200);
    expect(b.cat.x).toBeGreaterThan(x + 40);
    expect([a.tally.boops, b.tally.booped]).toEqual([1, 1]);
    expect(g.frame()!.fx.some((f) => f[0] === FX_BOOP && f[1] === ids[0] && f[2] === ids[1])).toBe(true);
    // not again at once
    g.command(ids[0], { k: 'paw' });
    run(g, 100);
    expect(b.tally.booped).toBe(1);
  });
  it('goes by what the booper saw, up to a point', () => {
    const { g, ids, b } = pair();
    for (const [ago, hit] of [[12, 1], [60, 1]]) {
      // it was right there `ago` ticks back, and has gone since
      b.tally.booped = 0;
      b.cat.safe = 0;
      g.world!.climbers.get(ids[0])!.cat.pawNext = 0;
      const near = [g.world!.climbers.get(ids[0])!.cat.x + 40, b.cat.y] as [number, number];
      b.trail = Array.from({ length: 22 }, (_, i) => (i < 12 ? near : [near[0] + 400, near[1]]));
      b.cat.x = near[0] + 400;
      g.world!.command(ids[0], { k: 'paw', seen: g.world!.deck.k - ago }, true);
      expect(b.tally.booped, `${ago} ticks ago`).toBe(hit);
    }
    b.tally.booped = 0;
    b.cat.safe = 0;
    g.world!.climbers.get(ids[0])!.cat.pawNext = 0;
    g.world!.command(ids[0], { k: 'paw' }, true); // no: now, it is nowhere near
    expect(b.tally.booped).toBe(0);
  });
  it('does not boop a loaf: the booper goes flying', () => {
    const { g, ids, a, b } = pair();
    b.cat.loaf = g.tick + 300;
    const x = b.cat.x;
    g.command(ids[0], { k: 'paw' });
    run(g, 100);
    expect(b.cat.x).toBe(x);
    expect(a.cat.vx).toBeLessThan(0);
    expect(g.frame()!.fx.some((f) => f[0] === FX_LOAF)).toBe(true);
  });
  it('finds something in a parcel, once, and it is back later', () => {
    const { g, a } = pair();
    const p = g.world!.deck.tower.parcels[0];
    Object.assign(a.cat, { x: p.x - 16, y: -p.h - 10, grounded: false, platIdx: -1, box: -1 });
    run(g, 40);
    expect(a.cat.item).toBeGreaterThan(0);
    const f = g.frame()!;
    expect(f.gone).toEqual([0]);
    expect(f.fx.some((x) => x[0] === FX_GOT)).toBe(true);
    run(g, 8000);
    expect(g.world!.taken.size).toBe(0);
  });
  it('helps whoever is behind the most', () => {
    const share = (behind: number, item: number): number => Array.from({ length: 200 }, (_, i) => unwrap(behind, i / 200)).filter((x) => x === item).length;
    expect(share(1, 2)).toBeGreaterThan(share(0, 2) * 3);
    expect(share(0, 4)).toBeGreaterThan(share(1, 4) * 2);
  });
  it('does something with every single thing', () => {
    const d = newDeck(build([0, 0, 0]));
    d.k = 100;
    for (const item of [1, 2, 3, 4, 5]) {
      const c = newCat(400);
      c.item = item;
      expect(applyCmd(d, c, { k: 'paw' }, true)).toBe(DID_USE);
      expect(c.item).toBe(0);
      expect(Math.max(c.zoom, c.tuna, c.toast, c.loaf, c.pull)).toBeGreaterThan(100);
    }
    expect(d.ropes.length).toBe(1);
  });
  it('is not for the winner: it stands by the glass', () => {
    const w = new World(build([1, 1, 1]), ['a', 'b'], seeded(1));
    const { cat } = w.climbers.get('a')!;
    const top = w.deck.plats[w.deck.tower.goal];
    Object.assign(cat, { x: top.x + 20, y: top.y - PHYS.playerH, platIdx: w.deck.tower.goal });
    w.begin(1);
    w.step();
    expect(w.winner).toBe('a');
    const { x } = cat;
    for (let k = 2; k < 200; k++) {
      w.begin(k);
      w.command('a', { k: 'in', b: 1 }, true);
      w.step();
    }
    expect(cat.x).toBe(x);
  });
});
