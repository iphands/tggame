import { describe, expect, it } from 'vitest';
import { CATCH_MS, CATCH_R, HALF_L, HOLD_CAP_MS, TICK_MS } from '../shared/src/constants';
import type { Fx } from '../shared/src/types';
import { court, place, steps } from './helpers';

/** Every event so far, and the ones of a kind. */
const kinds = (fx: Fx[], k: Fx[0]): Fx[] => fx.filter((e) => e[0] === k);

/** `a` (team 0) holds a ball and throws it at `to`, on tick `tick.n`. */
function lob(w: ReturnType<typeof court>['w'], tick: { n: number }, from: string, to: { x: number; y: number }): number {
  const b = w.body(from)!;
  b.ball = true;
  w.command(from, { k: 'throw', x: to.x, y: to.y }, tick.n, true);
  return w.balls[w.balls.length - 1].t1;
}

describe('a landing', () => {
  it('on an enemy sends them to jail, behind the thrower\'s back line, and drops what they held', () => {
    const { w, stats, tick } = court();
    place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 50);
    b.ball = true;
    const t1 = lob(w, tick, 'a', { x: 300, y: 50 });
    steps(w, tick, (t1 - tick.n) * TICK_MS);
    expect(b.jailed).toBe(true);
    expect(b.ball).toBe(false);
    expect(b.x).toBeLessThan(-HALF_L); // team 1's jail is behind team 0
    expect(stats.get('a')!.hits).toBe(1);
    expect(stats.get('b')!.outs).toBe(1);
    expect(kinds(w.fx, 'h')).toEqual([['h', 1, 'b', '']]);
    expect(w.onCourt(1)).toBe(0);
  });

  it('comes down at t1 and not a tick before', () => {
    const { w, tick } = court();
    place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 0);
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n - 1) * TICK_MS);
    expect(b.jailed).toBe(false);
    steps(w, tick, TICK_MS);
    expect(b.jailed).toBe(true);
  });

  it('on nobody, or on a teammate, or on somebody already in jail, is only a splash', () => {
    const { w, tick } = court(['a', 'a2'], ['b']);
    place(w, 'a', -300, 0);
    const mate = place(w, 'a2', -100, 0);
    place(w, 'b', 300, 300);
    let t1 = lob(w, tick, 'a', { x: -100, y: 0 });
    t1 = Math.max(t1, lob(w, tick, 'a2', { x: 300, y: -200 }));
    steps(w, tick, (t1 - tick.n) * TICK_MS);
    expect(mate.jailed).toBe(false);
    expect(kinds(w.fx, 'l')).toHaveLength(2);
    expect(kinds(w.fx, 'h')).toHaveLength(0);
  });

  it('picks the nearest when it could land on two', () => {
    const { w, tick } = court(['a'], ['b', 'c']);
    place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 30);
    const c = place(w, 'c', 300, -10);
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n) * TICK_MS);
    expect(c.jailed).toBe(true);
    expect(b.jailed).toBe(false);
  });

  it('is caught by an enemy with arms out: the thrower goes to jail and the catcher holds the ball', () => {
    const { w, stats, tick } = court();
    const a = place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 0);
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n) * TICK_MS - CATCH_MS / 2);
    w.command('b', { k: 'catch' }, tick.n, true);
    steps(w, tick, CATCH_MS);
    expect(b.jailed).toBe(false);
    expect(b.ball).toBe(true);
    expect(a.jailed).toBe(true);
    expect(stats.get('b')!.catches).toBe(1);
    expect(kinds(w.fx, 'c')).toEqual([['c', 1, 'b', 'a', '']]);
  });

  it('on the edge of its splash is a hit even with arms out: a catch needs it right on you', () => {
    const { w, tick } = court();
    const a = place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, CATCH_R + 12);
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n) * TICK_MS - CATCH_MS / 2);
    w.command('b', { k: 'catch' }, tick.n, true);
    steps(w, tick, CATCH_MS);
    expect(b.jailed).toBe(true);
    expect(a.jailed).toBe(false);
  });

  it('caught frees the catcher\'s teammate who has been in jail longest', () => {
    const { w, tick } = court(['a'], ['b', 'c', 'd']);
    place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 0);
    const c = w.body('c')!;
    const d = w.body('d')!;
    // c went to jail first, then d
    for (const [who, y] of [
      [c, -250],
      [d, 250],
    ] as const) {
      place(w, who.id, 300, y);
      const t = lob(w, tick, 'a', { x: 300, y });
      steps(w, tick, (t - tick.n) * TICK_MS);
      expect(who.jailed).toBe(true);
    }
    w.body('a')!.jailed = false;
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n) * TICK_MS - CATCH_MS / 2);
    w.command('b', { k: 'catch' }, tick.n, true);
    steps(w, tick, CATCH_MS);
    expect(b.ball).toBe(true);
    expect(c.jailed).toBe(false);
    expect(d.jailed).toBe(true);
    expect(c.x).toBeGreaterThan(0); // back on its own half
  });

  it('from jail, on an enemy, sets the thrower free', () => {
    const { w, stats, tick } = court(['a'], ['b', 'c']);
    const b = place(w, 'b', 300, 0);
    place(w, 'a', -300, 0);
    let t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n) * TICK_MS);
    expect(b.jailed).toBe(true);
    // b throws from its jail (behind team 0) at a
    const a = w.body('a')!;
    t1 = lob(w, tick, 'b', { x: a.x, y: a.y });
    steps(w, tick, (t1 - tick.n) * TICK_MS);
    expect(a.jailed).toBe(true);
    expect(b.jailed).toBe(false);
    expect(b.x).toBeGreaterThan(0);
    expect(stats.get('b')!.frees).toBe(1);
    expect(kinds(w.fx, 'h').at(-1)).toEqual(['h', 2, 'a', 'b']);
  });

  it('waits for a player whose commands up to it are not all in, and a late catch stamped in time is a catch', () => {
    const { w, tick } = court();
    const a = place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 0);
    w.heard = (id) => (id === 'b' ? 0 : Infinity);
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n) * TICK_MS);
    expect(b.jailed).toBe(false); // held
    steps(w, tick, 5 * TICK_MS);
    // the catch arrives now, stamped for a few ticks before the landing
    w.lateCatch('b', t1 - 4, tick.n);
    expect(b.jailed).toBe(false);
    expect(b.ball).toBe(true);
    expect(a.jailed).toBe(true);
    expect(kinds(w.fx, 'h')).toHaveLength(0);
    expect(kinds(w.fx, 'c')).toHaveLength(1);
  });

  it('held, is settled the moment their commands reach its tick', () => {
    const { w, tick } = court();
    place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 0);
    let heard = 0;
    w.heard = () => heard;
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n + 3) * TICK_MS);
    expect(b.jailed).toBe(false);
    heard = t1;
    steps(w, tick, TICK_MS);
    expect(b.jailed).toBe(false); // a command for the landing's own tick could still be behind this one
    heard = t1 + 1;
    steps(w, tick, TICK_MS);
    expect(b.jailed).toBe(true);
  });

  it('held, is a hit once the cap runs out, and a catch stamped too early or too late does not count', () => {
    const { w, tick } = court();
    place(w, 'a', -300, 0);
    const b = place(w, 'b', 300, 0);
    w.heard = () => 0;
    const t1 = lob(w, tick, 'a', { x: 300, y: 0 });
    steps(w, tick, (t1 - tick.n) * TICK_MS);
    w.lateCatch('b', t1 - Math.ceil(CATCH_MS / TICK_MS) - 2, tick.n);
    w.lateCatch('b', t1 + 1, tick.n);
    expect(b.jailed).toBe(false);
    steps(w, tick, HOLD_CAP_MS - 2 * TICK_MS);
    expect(b.jailed).toBe(false);
    steps(w, tick, 3 * TICK_MS);
    expect(b.jailed).toBe(true);
  });

  it('in the count before the round, nothing is thrown and nothing lands', () => {
    const { w, tick } = court();
    const a = place(w, 'a', -300, 0);
    a.ball = true;
    w.command('a', { k: 'throw', x: 300, y: 0 }, tick.n, false);
    expect(w.balls).toHaveLength(0);
    expect(a.ball).toBe(true);
    steps(w, tick, 500, false);
    expect(w.steps).toBe(0);
  });
});

describe('the squeeze', () => {
  it('closes the halves in as the round goes on', () => {
    const { w, tick } = court();
    const half = w.half;
    steps(w, tick, 70_000);
    expect(w.half).toBeLessThan(half);
    expect(Math.abs(w.body('b')!.x)).toBeLessThanOrEqual(w.half);
  });
});
