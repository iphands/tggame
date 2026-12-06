import { describe, expect, it } from 'vitest';
import { BUMPER_BASE, COUNTDOWN_MS, KO_BEAT_MS, MAX_PLAYERS, RING_R, ROUND_END_MS, ROUNDS_TO_WIN, TICK_MS } from '../shared/src/constants';
import { join, run, runUntil, started, table } from './helpers';

/** Put a body past the rim and let one tick decide it. */
function out(g: { world: import('../server/src/world').World | null }, id: string): void {
  const w = g.world!;
  const b = w.body(id)!;
  b.x = w.cx + RING_R + 60;
  b.y = w.cy;
  b.ax = b.x;
  b.ay = b.y;
  run(g, TICK_MS * 2);
}

/** Step through the beat the round waits out while the last fall is being drawn. */
function beat(g: Parameters<typeof run>[0]): void {
  run(g, KO_BEAT_MS + TICK_MS * 2);
}

describe('the match', () => {
  it('starts with two players and steps into the first round', () => {
    const { g, ids } = table(2);
    expect(g.phase).toBe('lobby');
    g.start(ids[0]);
    expect(g.phase).toBe('countdown');
    expect(g.roundNo).toBe(1);
    expect(g.world!.bodies.length).toBe(2);
    run(g, COUNTDOWN_MS + TICK_MS);
    expect(g.phase).toBe('play');
  });

  it('refuses to start with too few', () => {
    const { g, ids } = table(1);
    g.start(ids[0]);
    expect(g.phase).toBe('lobby');
  });

  it('the last body standing wins the round, and the next one is laid', () => {
    const { g, ids } = started(3);
    out(g, ids[0]);
    expect(g.phase).toBe('play'); // two still in: the round goes on
    out(g, ids[1]);
    beat(g);
    expect(g.phase).toBe('roundover');
    expect(g.roundResult!.winner).toBe(ids[2]);
    expect(g.wins.get(ids[2])).toBe(1);
    run(g, ROUND_END_MS + TICK_MS * 2);
    expect(g.phase).toBe('countdown');
    expect(g.roundNo).toBe(2);
    expect(g.world!.bodies.length).toBe(3); // everybody is back in
  });

  it('the round waits out its beat before it is called over', () => {
    const { g, ids } = started(2);
    out(g, ids[1]);
    expect(g.phase).toBe('play'); // the fall is being drawn, not called over yet
    run(g, KO_BEAT_MS - TICK_MS * 3);
    expect(g.phase).toBe('play');
    run(g, TICK_MS * 3);
    expect(g.phase).toBe('roundover');
  });

  it('three round wins take the match', () => {
    const { g, ids } = started(2);
    for (let r = 0; r < ROUNDS_TO_WIN; r++) {
      if (r > 0) run(g, COUNTDOWN_MS + TICK_MS); // through the next countdown
      out(g, ids[1]);
      beat(g);
      expect(g.phase).toBe('roundover');
      expect(g.roundResult!.winner).toBe(ids[0]);
      run(g, ROUND_END_MS + TICK_MS);
    }
    expect(g.phase).toBe('finale');
    expect(g.result!.champion).toBe(ids[0]);
    expect(g.result!.rounds).toBe(ROUNDS_TO_WIN);
    expect(g.result!.standings[0]).toMatchObject({ id: ids[0], wins: ROUNDS_TO_WIN });
  });

  it('the last two going out together hands the round to the one nearer the middle', () => {
    const { g, ids } = started(2);
    const w = g.world!;
    // both past the rim in the same tick, one of them the further out: the ring closed too far for
    // either to stay, so the one that would have outlasted the other takes it
    const past = (id: string, dy: number): void => {
      const b = w.body(id)!;
      b.x = w.cx + RING_R + 60;
      b.y = w.cy + dy;
      b.ax = b.x;
      b.ay = b.y;
    };
    past(ids[0], 0);
    past(ids[1], 200);
    run(g, TICK_MS * 2);
    beat(g);
    expect(g.phase).toBe('roundover');
    expect(g.roundResult!.winner).toBe(ids[0]);
    expect(g.wins.get(ids[0])).toBe(1);
  });

  it('a standoff is decided by the ring closing, not by a clock', () => {
    const { g, ids } = started(2);
    const w = g.world!;
    // parked and aimed at themselves: neither will move, so only the closing ring can decide it
    const park = (id: string, d: number): void => {
      const b = w.body(id)!;
      b.x = w.cx + d;
      b.y = w.cy;
      b.ax = b.x;
      b.ay = b.y;
    };
    park(ids[0], 0);
    park(ids[1], 100);
    // under the old floor of 240 neither could ever leave, and the sixty-second clock handed the
    // round over with nobody out. The ring closes past that now and puts one of them out itself.
    const took = runUntil(g, () => g.phase === 'roundover', 90_000);
    expect(w.bodies.filter((b) => !b.alive).length).toBe(1); // somebody actually went out
    expect(g.roundResult!.winner).toBe(ids[0]); // and it was the one holding the middle
    expect(took).toBeLessThan(60_000); // decided inside the old limit, by the ring
  });

  it('a mid-round arrival watches, then gets a body next round', () => {
    const { g, ids } = started(2);
    const late = join(g, 'Late');
    expect(g.players.get(late.id)!.spectator).toBe(true);
    out(g, ids[1]);
    beat(g);
    expect(g.phase).toBe('roundover');
    run(g, ROUND_END_MS + TICK_MS);
    expect(g.phase).toBe('countdown');
    expect(g.players.get(late.id)!.spectator).toBe(false);
    expect(g.world!.body(late.id)).toBeDefined();
  });

  it('a human joining a full table mid-match shoves a Rival out to make room', () => {
    const { g, ids } = table(MAX_PLAYERS - 1); // seven humans
    g.addBot(ids[0]); // the eighth seat is a Rival: the table is full
    g.start(ids[0]);
    run(g, COUNTDOWN_MS + TICK_MS);
    expect(g.phase).toBe('play');
    const bot = [...g.players.values()].find((p) => p.bot)!;
    const late = join(g, 'Late');
    expect(g.players.has(bot.id)).toBe(false); // the Rival is out
    expect(g.world!.body(bot.id)).toBeUndefined(); // and its body has left the ring
    expect(g.players.get(late.id)!.spectator).toBe(true); // the newcomer watches this round
    for (const id of ids.slice(0, MAX_PLAYERS - 2)) out(g, id); // six of the seven left in the ring
    beat(g);
    expect(g.phase).toBe('roundover');
    expect(g.roundResult!.winner).toBe(ids[MAX_PLAYERS - 2]);
    run(g, ROUND_END_MS + TICK_MS);
    expect(g.phase).toBe('countdown');
    expect(g.roundNo).toBe(2);
    expect(g.players.get(late.id)!.spectator).toBe(false); // the newcomer took the Rival's seat
    expect(g.world!.body(late.id)).toBeDefined(); // and has a body in the ring
    expect(g.stats.get(late.id)).toMatchObject({ kos: 0, falls: 0, powers: 0 }); // with no knockouts yet
  });

  it('a full table of humans keeps every seat, and the newcomer waits it out', () => {
    const { g, ids } = table(MAX_PLAYERS);
    g.start(ids[0]);
    run(g, COUNTDOWN_MS + TICK_MS);
    const late = join(g, 'Late');
    expect(g.players.size).toBe(MAX_PLAYERS + 1); // nobody was shoved out
    expect(g.players.get(late.id)!.spectator).toBe(true);
    for (const id of ids.slice(0, MAX_PLAYERS - 1)) out(g, id); // seven of the eight
    beat(g);
    expect(g.phase).toBe('roundover');
    run(g, ROUND_END_MS + TICK_MS);
    expect(g.phase).toBe('countdown');
    expect(g.players.get(late.id)!.spectator).toBe(true); // still waiting: every seat is a human
  });

  it('a watcher joining a full table shoves nobody', () => {
    const { g, ids } = table(MAX_PLAYERS - 1);
    g.addBot(ids[0]);
    g.start(ids[0]);
    run(g, COUNTDOWN_MS + TICK_MS);
    const bot = [...g.players.values()].find((p) => p.bot)!;
    const tv = g.join('TV', undefined, true);
    if (typeof tv === 'string') throw new Error('the TV was refused');
    expect(g.players.has(bot.id)).toBe(true); // the Rival keeps its seat
    expect(g.players.get(tv.id)!.spectator).toBe(true);
    expect(g.players.get(tv.id)!.watcher).toBe(true);
  });

  it('shoving the last Rival out decides the round on the spot', () => {
    const { g, ids } = table(MAX_PLAYERS - 1);
    g.addBot(ids[0]);
    g.start(ids[0]);
    run(g, COUNTDOWN_MS + TICK_MS);
    const bot = [...g.players.values()].find((p) => p.bot)!;
    for (const id of ids.slice(0, MAX_PLAYERS - 2)) out(g, id); // the round narrows to a human and the Rival
    expect(g.world!.body(bot.id)!.alive).toBe(true);
    const last = ids[MAX_PLAYERS - 2];
    expect(g.world!.body(last)!.alive).toBe(true);
    const late = join(g, 'Late');
    expect(g.players.has(bot.id)).toBe(false);
    expect(g.phase).toBe('roundover'); // the eviction decided the round, not a shove
    expect(g.roundResult!.winner).toBe(last);
    expect(g.wins.get(last)).toBe(1);
    expect(g.players.get(late.id)!.spectator).toBe(true); // the newcomer waits for the next round
  });

  it('a dropped socket keeps its seat and its body', () => {
    const { g, ids, tokens } = started(2);
    g.drop(ids[1]);
    expect(g.players.get(ids[1])!.connected).toBe(false);
    expect(g.world!.body(ids[1])).toBeDefined();
    const back = g.join('P2', tokens[1]);
    expect(back.id).toBe(ids[1]);
    expect(g.players.get(ids[1])!.connected).toBe(true);
  });

  it('leaving for good takes the body with it', () => {
    const { g, ids } = started(2);
    g.leave(ids[1]);
    expect(g.world!.body(ids[1])).toBeUndefined();
    expect(g.players.size).toBe(1);
  });

  it('everyone gone ends the match', () => {
    const { g, ids } = started(2);
    g.leave(ids[0]);
    g.leave(ids[1]);
    expect(g.phase).toBe('lobby');
    expect(g.world).toBeNull();
  });

  it('the host can end the match, and start a new one', () => {
    const { g, ids } = started(2);
    g.abort(ids[0]);
    expect(g.phase).toBe('lobby');
    expect(g.world).toBeNull();
    g.start(ids[0]);
    expect(g.phase).toBe('countdown');
    expect(g.roundNo).toBe(1);
    expect(g.wins.size).toBe(0);
  });

  it('tells each screen who has won what', () => {
    const { g, ids } = started(2);
    out(g, ids[1]);
    beat(g);
    const view = g.viewFor(ids[0]);
    expect(view.round).toBe(1);
    expect(view.players.map((p) => p.wins)).toEqual([1, 0]);
    expect(view.roundResult!.wins).toEqual([
      { id: ids[0], wins: 1 },
      { id: ids[1], wins: 0 },
    ]);
  });

  it('is deterministic for a given seed', () => {
    const runMatch = (): string => {
      const { g, ids } = table(2, 4);
      g.addBot(ids[0]); // the bot thinks with the rng
      g.start(ids[0]);
      run(g, COUNTDOWN_MS + TICK_MS + 15_000);
      return JSON.stringify([g.phase, g.roundNo, g.world?.bodyList()]);
    };
    expect(runMatch()).toBe(runMatch());
  });

  it('carries the bumpers standing on the ring', () => {
    const { g } = started(2);
    // none until the ring starts to close, and the round is only beginning
    expect(g.snapshot()!.bumpers).toEqual([]);
  });
});

describe('the knockback rule', () => {
  it('is the host\'s to pick, in the lobby, and everybody sees it', () => {
    const { g, ids } = table(2);
    expect(g.viewFor(ids[0]).settings).toEqual({ knockback: 'classic', bumpers: true });
    g.configure(ids[1], 'blast'); // not the host
    expect(g.settings.knockback).toBe('classic');
    g.configure(ids[0], 'nonsense'); // and not a mode that is not there
    expect(g.settings.knockback).toBe('classic');
    g.configure(ids[0], 'middle');
    expect(g.viewFor(ids[1]).settings.knockback).toBe('middle');
  });

  it('runs the round on it, and stops once a match is on', () => {
    const { g, ids } = table(2);
    g.configure(ids[0], 'momentum');
    g.start(ids[0]);
    expect(g.world!.knockback).toBe('momentum');
    g.configure(ids[0], 'blast'); // mid-match: ignored
    expect(g.settings.knockback).toBe('momentum');
    run(g, COUNTDOWN_MS + TICK_MS * 2);
    expect(g.phase).toBe('play');
    expect(g.world!.knockback).toBe('momentum');
  });

  it('keeps the pick for the next match', () => {
    const { g, ids } = table(2);
    g.configure(ids[0], 'sumo');
    g.start(ids[0]);
    g.abort(ids[0]); // back to the lobby
    expect(g.phase).toBe('lobby');
    g.start(ids[0]);
    expect(g.world!.knockback).toBe('sumo');
  });
});

describe('the bumpers pick', () => {
  it('is on by default, the host\'s to change, in the lobby, and everybody sees it', () => {
    const { g, ids } = table(2);
    expect(g.viewFor(ids[0]).settings.bumpers).toBe(true);
    g.configure(ids[1], undefined, false); // not the host
    expect(g.settings.bumpers).toBe(true);
    g.configure(ids[0], undefined, false);
    expect(g.viewFor(ids[1]).settings.bumpers).toBe(false);
  });

  it('hands the plan to every round, one more bumper allowed per round', () => {
    const { g, ids } = table(2);
    g.configure(ids[0], undefined, false);
    g.start(ids[0]);
    expect(g.world!.bumperPlan).toEqual({ on: false, max: BUMPER_BASE });
    run(g, COUNTDOWN_MS + TICK_MS); // into the round, where a fall counts
    out(g, ids[1]);
    beat(g);
    run(g, ROUND_END_MS + TICK_MS);
    expect(g.roundNo).toBe(2);
    expect(g.world!.bumperPlan).toEqual({ on: false, max: BUMPER_BASE + 1 });
  });

  it('stops once a match is on', () => {
    const { g, ids } = table(2);
    g.start(ids[0]);
    g.configure(ids[0], undefined, false); // mid-match: ignored
    expect(g.settings.bumpers).toBe(true);
    expect(g.world!.bumperPlan.on).toBe(true);
  });
});
