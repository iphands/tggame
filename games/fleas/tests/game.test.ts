import { describe, expect, it } from 'vitest';
import { COUNTDOWN_MS, FINALE_MS, MAX_PLAYERS, MIN_FLEAS, ROUND_END_MS, ROUND_MS, TICK_MS } from '../shared/src/constants';
import { join, run, runUntil, started, table } from './helpers';

const ONE_ROUND = COUNTDOWN_MS + ROUND_MS + ROUND_END_MS + 1000;

/** Play a match out: the pair of every round. */
function pairs(n: number, turns = 1): { pairs: [string, string][]; ids: string[] } {
  const { g, ids } = table(n);
  g.configure(ids[0], turns);
  g.start(ids[0]);
  const out: [string, string][] = [];
  while (g.phase !== 'finale') {
    out.push([...g.world!.pair] as [string, string]);
    const no = g.roundNo;
    runUntil(g, () => g.roundNo !== no || g.phase === 'finale', ONE_ROUND);
  }
  return { pairs: out, ids };
}

describe('whose turn it is', () => {
  it('two people are the pair every round, and swap', () => {
    const { pairs: p, ids } = pairs(2);
    expect(p).toEqual([[ids[0], ids[1]], [ids[1], ids[0]]]);
  });
  it('one person is the cat, the dog, and then a flea', () => {
    const { pairs: p, ids } = pairs(1);
    expect(p.length).toBe(3);
    expect(p[0][0]).toBe(ids[0]);
    expect(p[1][1]).toBe(ids[0]);
    expect(p[2]).not.toContain(ids[0]);
  });
  it.each([3, 6, 16])('%i people all get a turn', (n) => {
    const { pairs: p, ids } = pairs(n);
    expect(p.length).toBe(Math.ceil(n / 2));
    for (const id of ids) expect(p.flat()).toContain(id);
  }, 30_000);
  it('with two turns each, everybody is the cat once and the dog once', () => {
    const { pairs: p, ids } = pairs(4, 2);
    expect(p.length).toBe(4);
    for (const id of ids) {
      expect(p.filter((x) => x[0] === id).length).toBe(1);
      expect(p.filter((x) => x[1] === id).length).toBe(1);
    }
  });
});

describe('a round', () => {
  it('has bots to make up the fleas', () => {
    const { g } = started(2);
    expect(g.world!.bugs.length).toBe(MIN_FLEAS);
    expect(g.phase).toBe('play');
  });
  it('nothing bites in the count', () => {
    const { g, ids } = table(3);
    g.start(ids[0]);
    g.command(ids[2], { k: 'sip', on: true });
    run(g, COUNTDOWN_MS - 200);
    expect(g.phase).toBe('countdown');
    expect(g.world!.itch).toBe(0);
  });
  it('is bots all the way with nobody pressing anything, and always ends', () => {
    const { g, ids } = started(1, 9);
    g.drop(ids[0]);
    runUntil(g, () => g.phase === 'roundover', ROUND_MS + 1000);
    expect(g.roundResult!.drank.length).toBe(MIN_FLEAS);
    expect(g.roundResult!.drank[0].sips).toBeGreaterThan(0);
  });
});

describe('coming and going', () => {
  it('a player who comes back has the same body', () => {
    const { g, ids, tokens } = started(3);
    g.drop(ids[2]);
    expect(g.world!.bug(ids[2])).toBeTruthy();
    expect(join(g, 'P3', tokens[2])).toMatchObject({ id: ids[2], resumed: true });
  });
  it('the cat leaving for good does not end the round', () => {
    const { g, ids } = started(3);
    const cat = g.world!.pair[0];
    expect(ids).toContain(cat);
    g.leave(cat);
    run(g, 3000);
    expect(g.phase).toBe('play');
    expect(g.world!.pair[0]).toBe('');
  });
  it('somebody joining mid-round watches it, and plays the next', () => {
    const { g } = started(2);
    const late = join(g, 'Late').id;
    expect(g.snapFor(late, g.frame()!)!.me).toBeNull();
    const no = g.roundNo;
    runUntil(g, () => g.roundNo !== no, ONE_ROUND);
    expect(!!g.world!.bug(late) || !!g.world!.petOf(late)).toBe(true);
  });
  it('a watcher is never dealt in, and costs no bot its seat', () => {
    const { g, ids } = table(1);
    for (let i = 1; i < MAX_PLAYERS; i++) g.addBot(ids[0]);
    g.start(ids[0]);
    const tv = g.join('TV', undefined, true) as { id: string };
    expect(g.botCount()).toBe(MAX_PLAYERS - 1);
    runUntil(g, () => g.roundNo === 2, ONE_ROUND);
    expect(g.world!.bug(tv.id) ?? g.world!.petOf(tv.id)).toBeUndefined();
  });
  it('a full match lets a bot go for somebody who came to play', () => {
    const { g, ids } = table(1);
    for (let i = 1; i < MAX_PLAYERS; i++) g.addBot(ids[0]);
    g.start(ids[0]);
    join(g, 'Late');
    expect(g.botCount()).toBe(MAX_PLAYERS - 2);
  });
});

describe('the finale', () => {
  it('names the best pair and the best flea, and goes back to the lobby by itself', () => {
    const { g, ids } = table(3);
    g.start(ids[0]);
    runUntil(g, () => g.phase === 'finale', 2 * ONE_ROUND);
    const r = g.result!;
    expect(r.rounds.length).toBe(2);
    expect(r.rounds).toContainEqual(r.bestPair);
    expect(r.standings[0].id).toBe(r.bestFlea);
    run(g, FINALE_MS + TICK_MS);
    expect(g.phase).toBe('lobby');
  });
  it('only the host picks, and only in the lobby', () => {
    const { g, ids } = table(2);
    g.configure(ids[1], 2);
    expect(g.settings.turns).toBe(1);
    g.configure(ids[0], 2, 'high');
    expect(g.settings).toEqual({ turns: 2, botSkill: 'high' });
    g.start(ids[0]);
    g.configure(ids[0], 1);
    expect(g.settings.turns).toBe(2);
  });
});
