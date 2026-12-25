import { describe, expect, it } from 'vitest';
import { GameLog, PeopleLog, places, statLine, took, type Person } from '../src/server/stats.js';

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, bot: false, connected: true, watcher: false, ...extra });

function setup(...people: Person[]) {
  const table = new Map(people.map((p) => [p.id, p]));
  const lines: string[] = [];
  const clock = { t: 0 };
  const games = new GameLog(() => table.values(), () => clock.t);
  games.sink = (l) => void lines.push(l);
  const crowd = new PeopleLog(() => table.values(), () => 'lobby', (l) => void lines.push(l), () => clock.t);
  const drain = (): string[] => lines.splice(0);
  return { table, games, crowd, clock, drain };
}

describe('statLine', () => {
  it('rounds numbers, says yes and no, and leaves out what is undefined', () => {
    expect(statLine('x', { a: 1.6, b: true, c: false, d: undefined, e: 'raw' })).toBe('STAT x a=2 b=yes c=no e=raw');
  });
  it('tells a time in minutes and seconds', () => {
    expect([took(40_000), took(221_000), took(-5)]).toEqual(['0m40s', '3m41s', '0m00s']);
  });
  it('gives equals the same place', () => {
    expect(places([5, 5, 3, 1, 1], (n) => n)).toEqual([1, 1, 3, 4, 4]);
  });
});

describe('PeopleLog', () => {
  it('tells of coming, renaming, dropping off, coming back and going, and is silent otherwise', () => {
    const { table, crowd, clock, drain } = setup();
    table.set('b1', person('b1', 'Tank', { bot: true }));
    table.set('p1', person('p1', 'Ian'));
    crowd.check();
    crowd.check();
    expect(drain()).toEqual(['STAT join name="Ian" players=1 bots=1 phase=lobby']);
    table.get('p1')!.name = 'Big Ian';
    crowd.check();
    table.get('p1')!.connected = false;
    crowd.check();
    table.get('p1')!.connected = true;
    crowd.check();
    clock.t = 842_000;
    table.delete('p1');
    crowd.check();
    expect(drain()).toEqual([
      'STAT rename from="Ian" to="Big Ian"',
      'STAT lost name="Big Ian" phase=lobby',
      'STAT back name="Big Ian" phase=lobby',
      'STAT leave name="Big Ian" stayed=14m02s players=0 bots=1',
    ]);
  });

  it('counts a watcher as nobody until they ask to play', () => {
    const { table, crowd, drain } = setup(person('p1', 'TV', { watcher: true }));
    crowd.check();
    table.get('p1')!.watcher = false;
    crowd.check();
    expect(drain()).toEqual(['STAT watch name="TV" players=0 bots=0 phase=lobby', 'STAT join name="TV" players=1 bots=0 phase=lobby']);
  });
});

describe('GameLog', () => {
  it('tells a game from start to end, with the names of those who left before it was over', () => {
    const { table, games, clock, drain } = setup(person('p1', 'Ian'), person('p2', 'Sam'), person('b1', 'Tank', { bot: true }));
    games.start(table.values());
    table.delete('p1');
    games.round({ winner: games.name('p1') });
    clock.t = 60_000;
    games.end({ winner: games.name('b1') }, [{ id: 'b1', place: 1, stats: { kos: 2 } }, { id: 'p2', stats: { kos: 0 } }]);
    games.abort();
    expect(drain()).toEqual([
      'STAT start game=1 players="Ian,Sam" bots="Tank"',
      'STAT round game=1 no=1 winner="Ian"',
      'STAT end game=1 took=1m00s rounds=1 winner="Tank"',
      'STAT player game=1 place=1 name="Tank" bot=yes kos=2',
      'STAT player game=1 name="Sam" kos=0',
    ]);
  });

  it('tells of a game stopped early, once, and numbers the next one after it', () => {
    const { table, games, clock, drain } = setup(person('p1', 'Ian'));
    games.start(table.values());
    clock.t = 40_000;
    games.abort();
    games.abort();
    games.end({}, []);
    games.start(table.values());
    expect(drain()).toEqual(['STAT start game=1 players="Ian" bots=""', 'STAT abort game=1 took=0m40s', 'STAT start game=2 players="Ian" bots=""']);
  });

  it('stops the clock when the play is over, though the result comes later', () => {
    const { table, games, clock, drain } = setup(person('p1', 'Ian'));
    games.start(table.values());
    clock.t = 10_000;
    games.stop();
    clock.t = 99_000;
    games.end({}, []);
    expect(drain()[1]).toBe('STAT end game=1 took=0m10s');
  });
});
