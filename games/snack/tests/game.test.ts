import { describe, expect, it } from 'vitest';
import { BIG_CREW, COUNTDOWN_MS, FINALE_MS, MAX_PLAYERS, MIN_CREW, ROUND_END_MS } from '../shared/src/constants';
import { NIGHTS } from '../shared/src/houses';
import { join, run, runUntil, started, table } from './helpers';

const NIGHT = COUNTDOWN_MS + 160_000 + ROUND_END_MS + 3000;

/** Lose the night that is on: the sun comes up. */
function lose(g: ReturnType<typeof table>['g']): void {
  runUntil(g, () => g.phase === 'play', NIGHT);
  g.world!.playMs = g.world!.house.ms;
  runUntil(g, () => g.phase !== 'play', NIGHT);
}
/** Win it: the prize appears in the bed. */
function win(g: ReturnType<typeof table>['g']): void {
  runUntil(g, () => g.phase === 'play', NIGHT);
  g.world!.ending = 'home';
  runUntil(g, () => g.phase !== 'play', NIGHT);
}

describe('a match', () => {
  it('has bots to make up the crew, and everybody a mouse', () => {
    const { g, ids } = started(1);
    expect(g.world!.mice.size).toBe(MIN_CREW);
    expect(g.world!.mice.has(ids[0])).toBe(true);
    expect(g.phase).toBe('play');
  });
  it('gives a big crew the bigger house', () => {
    expect(started(2).g.big).toBe(false);
    expect(started(BIG_CREW).g.big).toBe(true);
  });
  it('goes night by night to a feast', () => {
    const { g } = started(3);
    for (let n = 1; n <= NIGHTS; n++) {
      expect(g.night).toBe(n);
      win(g);
      expect(g.phase).toBe('roundover');
      runUntil(g, () => g.phase !== 'roundover', ROUND_END_MS + 100);
    }
    expect(g.phase).toBe('finale');
    expect(g.result!.nights.map((x) => [x.how, x.go])).toEqual(Array(NIGHTS).fill(['home', 1]));
    run(g, FINALE_MS + 50);
    expect(g.phase).toBe('lobby');
  });
  it('has the same night again after a bad one, until it is won, and the next one starts afresh', () => {
    const { g } = started(3);
    for (let n = 1; n <= 6; n++) {
      expect([g.night, g.go, g.tries]).toEqual([1, n, n]);
      lose(g);
      expect(g.nightResult).toMatchObject({ how: 'dawn', go: n });
      runUntil(g, () => g.phase !== 'roundover', ROUND_END_MS + 100);
      expect(g.phase).toBe('countdown');
    }
    win(g);
    expect(g.nights).toMatchObject([{ no: 1, how: 'home', go: 7 }]);
    runUntil(g, () => g.phase !== 'roundover', ROUND_END_MS + 100);
    expect([g.night, g.go]).toEqual([2, 1]);
  });
  it('is as long as the host says, and only the host', () => {
    const { g, ids } = table(2);
    g.configure(ids[1], 3);
    expect(g.settings.nights).toBe(5);
    g.configure(ids[0], 3, 'high');
    expect(g.settings).toEqual({ nights: 3, level: 'high' });
    g.start(ids[1]);
    expect(g.phase).toBe('lobby');
  });
});

describe('coming and going', () => {
  it('somebody who turns up late comes out of the hole at once, in place of a bot', () => {
    const { g } = started(1);
    const late = join(g, 'Late');
    expect(g.world!.mice.has(late.id)).toBe(true);
  });
  it('a full crew is full', () => {
    const { g } = started(MAX_PLAYERS);
    const j = g.join('One more', undefined);
    expect(typeof j === 'string' || !g.world!.mice.has(j.id)).toBe(true);
  });
  it('one who only watches has no mouse, and is told so', () => {
    const { g } = started(2);
    const tv = join2(g, 'TV');
    expect(g.world!.mice.has(tv)).toBe(false);
    const snap = g.snapFor(tv, g.frame()!)!;
    expect(snap.me).toBeNull();
    expect(snap.mice.length).toBe(MIN_CREW);
  });
  it('a mouse whose player dropped off carries on, and is theirs again when they are back', () => {
    const { g, ids, tokens } = started(2);
    g.drop(ids[1]);
    const m = g.world!.mice.get(ids[1])!;
    const at = [m.x, m.y];
    run(g, 6000);
    expect(Math.hypot(m.x - at[0], m.y - at[1])).toBeGreaterThan(30);
    expect(join(g, 'P2', tokens[1])).toMatchObject({ id: ids[1], resumed: true });
    expect(m.ix === 0 && m.iy === 0 && m.hold === -1).toBe(true);
  });
  it('one who leaves drops what they held', () => {
    const { g, ids } = started(3);
    const w = g.world!;
    const it = w.items[0];
    Object.assign(w.mice.get(ids[1])!, { x: it.x, y: it.y + 40 });
    g.command(ids[1], { k: 'grab', i: 0 });
    expect(w.holders(0).length).toBe(1);
    g.leave(ids[1]);
    expect(w.holders(0).length).toBe(0);
    run(g, 200);
  });
});

function join2(g: ReturnType<typeof table>['g'], name: string): string {
  const j = g.join(name, undefined, true);
  if (typeof j === 'string') throw new Error(j);
  return j.id;
}

describe('bots by themselves', () => {
  // (whoever sleeps deeply: it is the houses that are on trial here, not how quiet a bot is)
  it.each([3, 12])('%i of them get every prize home', (n) => {
    const { g, ids } = table(1, 7);
    for (let i = 1; i < n; i++) g.addBot(ids[0]);
    g.settings.level = 'low';
    g.start(ids[0]);
    g.drop(ids[0]);
    const token = g.players.get(ids[0]);
    expect(token).toBeTruthy();
    // (a night may be lost and played again, but if it takes more than this there is something wrong with it)
    for (let go = 0; go < NIGHTS + 3 && g.phase !== 'finale'; go++) {
      runUntil(g, () => g.phase === 'roundover', NIGHT);
      runUntil(g, () => g.phase !== 'roundover', ROUND_END_MS + 100);
    }
    expect(g.nights.map((x) => x.how)).toEqual(Array(NIGHTS).fill('home'));
    expect(g.phase).toBe('finale');
  }, 60_000);
});
