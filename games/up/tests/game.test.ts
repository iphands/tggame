import { describe, expect, it } from 'vitest';
import { join, run, runUntil, seat } from '@tggame/base/testing/party';
import { seeded } from '@tggame/base/testing/seeded';
import { Game } from '../server/src/game';
import { COUNTDOWN_MS, FINALE_MS, MAX_PLAYERS, OVER_MS, PHYS, ROUND_MS, TICK_MS } from '../shared/src/constants';
import { TOWER } from '../shared/src/tower';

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
    stand(g, ids[1], TOWER.goal);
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
  it('counts a long way down as a fall', () => {
    const { g, ids } = started(1);
    stand(g, ids[0], TOWER.ledges.findIndex((l) => l.h > 1000 && l.moves));
    run(g, 100);
    g.world!.climbers.get(ids[0])!.cat.x = 0; // off the side of it
    run(g, 3000);
    expect(g.world!.climbers.get(ids[0])!.falls).toBe(1);
  });
  it.each([1, 2, 3])('is won by bots, in good time but not at once (seed %i)', (seed) => {
    const { g } = started(1, 4, seed);
    const ms = runUntil(g, () => g.phase === 'over', ROUND_MS);
    expect(g.world!.winner).toMatch(/^b/);
    expect(ms).toBeGreaterThan(25_000);
    expect(ms).toBeLessThan(150_000);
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
    expect(g.frame()!.find((c) => c[0] === ids[1])![3] & 4).toBe(4);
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
