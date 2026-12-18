import { describe, expect, it } from 'vitest';
import { Game } from '../server/src/game';
import { COUNTDOWN_MS, type BotSkill, FINALE_MS, LAST_BEAT_MS, MAX_PLAYERS, MAX_ROUND_MS, ROUND_END_MS, TICK_MS } from '../shared/src/constants';
import { join, run, runUntil, seeded, started, table } from './helpers';

const teamOf = (g: Game, id: string): number => g.teams.get(id) ?? -1;
const sizes = (g: Game): [number, number] => {
  const n: [number, number] = [0, 0];
  for (const p of g.players.values()) {
    const t = g.teams.get(p.id);
    if (!p.spectator && t !== undefined) n[t]++;
  }
  return n;
};
/** Jail everybody on `team`, as if a ball had found each of them. */
function jailAll(g: Game, team: number): void {
  for (const b of g.world!.bodies) if (b.team === team) b.jailed = true;
}
/** Keep `team` in jail (a bot in there could free itself) until the round is called. */
function loseRound(g: Game, team: number): void {
  runUntil(
    g,
    () => {
      jailAll(g, team);
      return g.phase === 'roundover';
    },
    5_000,
  );
}

describe('teams', () => {
  it('one human alone gets a bot on the other side', () => {
    const { g, ids } = table(1);
    g.start(ids[0]);
    expect(sizes(g)).toEqual([1, 1]);
    expect(g.botCount()).toBe(1);
    expect(g.phase).toBe('countdown');
  });

  it('deals humans to each side in turn, then evens the sides with bots', () => {
    const { g, ids } = table(3);
    g.start(ids[0]);
    expect(teamOf(g, ids[0])).toBe(0);
    expect(teamOf(g, ids[1])).toBe(1);
    expect(teamOf(g, ids[2])).toBe(0);
    expect(sizes(g)).toEqual([2, 2]);
  });

  it('lets a bot go rather than leave the sides uneven', () => {
    const { g, ids } = table(2);
    g.addBot(ids[0]);
    g.start(ids[0]);
    expect(sizes(g)).toEqual([1, 1]);
    expect(g.botCount()).toBe(0);
  });

  it('never deals a watcher in', () => {
    const { g, ids } = table(2);
    const tv = g.join('TV', undefined, true);
    if (tv === 'full') throw new Error('full');
    g.start(ids[0]);
    expect(teamOf(g, tv.id)).toBe(-1);
    expect(g.world!.body(tv.id)).toBeUndefined();
    expect(g.viewFor(tv.id).players.find((p) => p.id === tv.id)!.team).toBe(-1);
  });

  it('seats a newcomer at the next round, on the smaller side, and keeps the sides even', () => {
    const { g, ids } = started(2);
    const late = join(g, 'Late');
    expect(g.players.get(late.id)!.spectator).toBe(true);
    loseRound(g, 1);
    run(g, ROUND_END_MS + 2 * TICK_MS);
    expect(g.phase).toBe('countdown');
    expect(g.roundNo).toBe(2);
    expect(g.world!.body(late.id)).toBeDefined();
    expect(sizes(g)).toEqual([2, 2]);
    expect(teamOf(g, ids[0])).toBe(0);
  });

  it('when every seat is taken, a newcomer mid-match takes a bot\'s place at the next round', () => {
    const { g, ids } = table(1);
    for (let i = 0; i < MAX_PLAYERS - 1; i++) g.addBot(ids[0]);
    g.start(ids[0]);
    run(g, COUNTDOWN_MS + TICK_MS);
    const late = join(g, 'Late');
    loseRound(g, 1);
    run(g, ROUND_END_MS + 2 * TICK_MS);
    expect(g.world!.body(late.id)).toBeDefined();
    expect(sizes(g)).toEqual([MAX_PLAYERS / 2, MAX_PLAYERS / 2]);
  });
});

describe('rounds and the match', () => {
  it('a side with nobody left on the court loses the round, after a beat', () => {
    const { g } = started(2);
    jailAll(g, 1);
    run(g, LAST_BEAT_MS - 100);
    expect(g.phase).toBe('play');
    run(g, 200);
    expect(g.phase).toBe('roundover');
    expect(g.roundResult).toMatchObject({ no: 1, winner: 0, why: 'out', wins: [1, 0] });
  });

  it('first team to the host\'s number of round wins takes the match', () => {
    const { g, ids } = table(2);
    g.configure(ids[0], 2);
    g.start(ids[0]);
    for (let r = 0; r < 2; r++) {
      runUntil(g, () => g.phase === 'play', 10_000);
      loseRound(g, 0);
    }
    run(g, ROUND_END_MS + TICK_MS);
    expect(g.phase).toBe('finale');
    expect(g.result).toMatchObject({ winner: 1, rounds: 2, wins: [0, 2] });
    expect(g.result!.standings.map((s) => s.id).sort()).toEqual([...ids].sort());
  });

  it('the finale counts itself out and puts everybody back in the lobby', () => {
    const { g, ids } = table(2);
    g.configure(ids[0], 2);
    g.start(ids[0]);
    for (let r = 0; r < 2; r++) {
      runUntil(g, () => g.phase === 'play', 10_000);
      loseRound(g, 0);
      run(g, ROUND_END_MS + TICK_MS);
    }
    expect(g.phase).toBe('finale');
    // a tick is 1000/60, so keep a margin either side of the count-out
    run(g, FINALE_MS - 2 * TICK_MS);
    expect(g.phase).toBe('finale');
    expect(g.result).not.toBeNull();
    // a socket dropping mid-countdown must not break the carry
    g.leave(ids[1]);
    run(g, 3 * TICK_MS);
    expect(g.phase).toBe('lobby');
    expect(g.result).toBeNull();
  });

  it('only the host picks the match settings, from the lists, in the lobby', () => {
    const { g, ids } = table(2);
    g.configure(ids[1], 5);
    expect(g.settings.rounds).toBe(3);
    g.configure(ids[0], 4);
    expect(g.settings.rounds).toBe(3);
    g.configure(ids[0], 5);
    expect(g.settings.rounds).toBe(5);
    g.configure(ids[1], undefined, 'high');
    expect(g.settings.botSkill).toBe('med');
    g.configure(ids[0], undefined, 'nope' as BotSkill);
    expect(g.settings.botSkill).toBe('med');
    g.configure(ids[0], undefined, 'high');
    expect(g.settings.botSkill).toBe('high');
  });

  it('the guard ends a round that will not end, for the side with more left', () => {
    const { g } = started(4, 2);
    // nobody throws: the bots are taken away from the round
    for (const b of g.world!.bodies) if (b.team === 0) b.jailed = b === g.world!.bodies.find((o) => o.team === 0);
    // keep the court as it is: commands only from here
    for (const p of g.players.values()) p.bot = false;
    run(g, MAX_ROUND_MS + 100);
    expect(g.roundResult).toMatchObject({ winner: 1, why: 'clock' });
  });

  it('a side whose last player leaves loses the round', () => {
    const { g, ids } = started(2);
    g.leave(ids[1]);
    expect(g.phase).toBe('roundover');
    expect(g.roundResult).toMatchObject({ winner: 0, why: 'left' });
  });
});

describe('commands', () => {
  it('a stamped command waits for its tick; an unstamped one is done at once', () => {
    const { g, ids } = started(2);
    const b = g.world!.body(ids[0])!;
    g.command(ids[0], { k: 'in', x: 0, y: 1 }, { seq: 1, tick: g.tick + 6 });
    run(g, 4 * TICK_MS);
    expect(b.iy).toBe(0);
    run(g, 3 * TICK_MS);
    expect(b.iy).toBe(1);
    g.command(ids[0], { k: 'in', x: 0, y: -1 });
    expect(b.iy).toBe(-1);
  });

  it('a throw goes up on its tick, under the thrower\'s stamp', () => {
    const { g, ids } = started(2);
    const b = g.world!.body(ids[0])!;
    b.ball = true;
    const tick = g.tick + 3;
    g.command(ids[0], { k: 'throw', x: 300, y: 0 }, { seq: 7, tick });
    run(g, 5 * TICK_MS);
    const ball = g.world!.balls.find((o) => o.owner === ids[0])!;
    expect(ball.t0).toBe(tick);
    expect(ball.seq).toBe(7);
  });

  it('a landing on a player waits until their commands up to its tick are in', () => {
    const { g, ids } = started(2);
    const w = g.world!;
    const [me, foe] = [w.body(ids[1])!, w.body(ids[0])!];
    me.x = 300;
    me.y = 0;
    foe.ball = true;
    g.command(ids[1], { k: 'in', x: 0, y: 0 }, { seq: 1, tick: g.tick + 2 });
    g.command(ids[0], { k: 'throw', x: 300, y: 0 });
    const ball = w.balls[0];
    runUntil(g, () => g.tick >= ball.t1 + 3, 5000);
    expect(me.jailed).toBe(false);
    expect(w.heard(ids[0])).toBe(Infinity); // the thrower sent nothing stamped
    // their next word is for a tick past the landing: nothing more can change it
    g.command(ids[1], { k: 'in', x: 0, y: 0 }, { seq: 2, tick: g.tick + 2 });
    run(g, TICK_MS);
    expect(me.jailed).toBe(true);
  });

  it('nobody is waited for when they are a bot, or dropped off', () => {
    const { g, ids } = started(2);
    g.command(ids[1], { k: 'in', x: 0, y: 0 }, { seq: 1, tick: g.tick + 2 });
    expect(g.world!.heard(ids[1])).toBe(g.tick + 2);
    g.drop(ids[1]);
    expect(g.world!.heard(ids[1])).toBe(Infinity);
  });

  it('a late catch, stamped in time for a landing held for it, is a catch', () => {
    const { g, ids } = started(2);
    const w = g.world!;
    const [me, foe] = [w.body(ids[1])!, w.body(ids[0])!];
    me.x = 300;
    me.y = 0;
    me.ix = me.iy = 0;
    foe.ball = true;
    // the player has been heard from up to here, and no further
    g.command(ids[1], { k: 'in', x: 0, y: 0 }, { seq: 1, tick: g.tick + 2 });
    g.command(ids[0], { k: 'throw', x: 300, y: 0 });
    const ball = w.balls[0];
    runUntil(g, () => g.tick >= ball.t1 + 3, 5000);
    expect(me.jailed).toBe(false);
    g.command(ids[1], { k: 'catch' }, { seq: 2, tick: ball.t1 - 3 });
    expect(me.ball).toBe(true);
    expect(foe.jailed).toBe(true);
  });

  it('nothing is done for somebody only watching, or outside a round', () => {
    const { g, ids } = table(2);
    g.command(ids[0], { k: 'in', x: 1, y: 0 });
    expect(g.world).toBeNull();
    const tv = join(g, 'TV');
    g.watch(tv.id, true);
    g.start(ids[0]);
    g.command(tv.id, { k: 'in', x: 1, y: 0 });
    expect(g.world!.body(tv.id)).toBeUndefined();
  });
});

describe('snapshots', () => {
  it('give each player their own body in full, and every ball in the air to a screen that has just come', () => {
    const { g, ids, tokens } = started(2);
    const w = g.world!;
    w.body(ids[0])!.ball = true;
    g.command(ids[0], { k: 'throw', x: 300, y: 0 });
    let frame = g.frame()!;
    const first = g.snapFor(ids[0], frame)!;
    expect(first.me).not.toBeNull();
    expect(first.fx.some((e) => e[0] === 'b')).toBe(true);
    expect(first.balls).toHaveLength(1); // the first snapshot since joining
    frame = g.frame()!;
    expect(g.snapFor(ids[0], frame)!.balls).toBeUndefined();
    // back from a dropped line: the whole list again
    g.drop(ids[0]);
    join(g, 'P1', tokens[0]);
    expect(g.snapFor(ids[0], g.frame()!)!.balls).toHaveLength(1);
  });

  it('count the sim time in whole ticks', () => {
    const { g, ids } = started(2);
    const s = g.snapFor(ids[0], g.frame()!)!;
    expect(s.simTimeMs).toBe(Math.round(s.k * TICK_MS));
    expect(s.cd).toBe(0);
    expect(s.rt).toBeGreaterThan(0);
  });
});

describe('bots', () => {
  it('play a whole match out among themselves', () => {
    const g = new Game(seeded(5));
    const host = join(g, 'Host');
    g.watch(host.id, true);
    for (let i = 0; i < 6; i++) g.addBot(host.id);
    g.start(host.id);
    let throws = 0;
    runUntil(
      g,
      () => {
        throws += g.world?.fx.filter((e) => e[0] === 'b').length ?? 0;
        g.frame();
        return g.phase === 'finale';
      },
      20 * 60_000,
    );
    expect(throws).toBeGreaterThan(20);
    const hits = g.result!.standings.reduce((n, s) => n + s.hits, 0);
    expect(hits).toBeGreaterThan(5);
  });
});
