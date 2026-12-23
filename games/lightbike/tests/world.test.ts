import { describe, expect, it } from 'vitest';
import { PACE_SPEED, SHRINK_AFTER_MS, SHRINK_EVERY_MS, TICK_HZ, TICK_MS, TURN_LEAD_MS, TURN_QUEUE_SERVER } from '../shared/src/constants';
import { WALL } from '../server/src/world';
import { skidFor } from '../shared/src/ride';
import { ALL_ON, PLAIN, floor, line, place, ride, steps } from './helpers';

/** Far from everything, so a bike that is not part of a test rides on undisturbed. */
const park = (w: Parameters<typeof place>[0], id: string) => place(w, id, 2, 28, 0);

describe('riding', () => {
  it('moves at the pace, one cell at a time, leaving a line behind', () => {
    const { w, stats } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    steps(w, TICK_HZ);
    expect(a.x).toBeGreaterThanOrEqual(5 + PACE_SPEED.normal - 1);
    expect(a.x).toBeLessThanOrEqual(5 + PACE_SPEED.normal);
    expect(a.y).toBe(5);
    for (let x = 5; x <= a.x; x++) expect(w.at(x, 5)).toBe(a.idx + 1);
    expect(stats.get('a')!.cells).toBe(a.x - 5);
  });

  it('turns in the next cell it reaches, never sooner', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.turn('a', 1);
    expect(a.dir).toBe(0);
    ride(w, 'a', 1);
    expect([a.x, a.y, a.dir]).toEqual([6, 5, 1]);
    ride(w, 'a', 1);
    expect([a.x, a.y]).toEqual([6, 6]);
    expect(a.pts).toEqual([5, 5, 6, 5]);
    expect(a.turns).toBe(1);
  });

  it('cannot reverse or "turn" straight on', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.turn('a', 2);
    w.turn('a', 0);
    expect(a.queue).toEqual([]);
  });

  it('makes a U-turn from two quick taps, one cell apart', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.turn('a', 1);
    w.turn('a', 2);
    expect(a.queue.map((t) => t.d)).toEqual([1, 2]);
    ride(w, 'a', 3);
    expect(a.alive).toBe(true);
    expect([a.x, a.y, a.dir]).toEqual([5, 6, 2]);
  });

  it('holds a few turns more than a client may have waiting, and no more', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    // a client is ahead of the server: turns its own bike has taken are still waiting here
    for (const d of [1, 2, 3, 0, 1, 2]) w.turn('a', d);
    expect(a.queue.map((t) => t.d)).toEqual([1, 2, 3, 0]);
    expect(a.queue.length).toBe(TURN_QUEUE_SERVER);
  });
});

describe('a turn booked for a cell', () => {
  it('is taken in that cell, so a client riding ahead and the server turn in the same place', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.turn('a', 1, 3);
    ride(w, 'a', 2);
    expect([a.x, a.dir]).toEqual([7, 0]);
    ride(w, 'a', 1);
    expect([a.x, a.y, a.dir, a.odo]).toEqual([8, 5, 1, 3]);
  });

  it('is taken back to its cell when it comes late, as late as the line explains', () => {
    const { w, stats } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.setPing('a', 250);
    ride(w, 'a', 4);
    const path = a.odo + a.p;
    w.turn('a', 1, 2);
    steps(w, 1);
    // as if it had turned at 7,5 all along: same distance ridden, the cells beyond free again
    expect([a.x, a.y, a.dir]).toEqual([7, 7, 1]);
    expect(a.odo + a.p).toBeCloseTo(path + PACE_SPEED.normal / TICK_HZ);
    expect([w.at(7, 5), w.at(8, 5), w.at(9, 5)]).toEqual([a.idx + 1, 0, 0]);
    expect(a.pts).toEqual([5, 5, 7, 5]);
    expect(stats.get('a')!.cells).toBe(4);
  });

  it('takes two late turns that come together, and never goes back past a corner', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.setPing('a', 250);
    ride(w, 'a', 4);
    w.turn('a', 1, 2);
    w.turn('a', 2, 3);
    steps(w, 1);
    expect(a.pts).toEqual([5, 5, 7, 5, 7, 6]);
    expect([a.x, a.y, a.dir]).toEqual([6, 6, 2]);
    w.turn('a', 1, 2); // that corner is made
    expect(a.pts.length).toBe(6);
  });

  it('is not taken back over a line it busted through, nor is anybody brought back to life', () => {
    const { w } = floor(['a', 'b', 'c'], ALL_ON);
    const a = place(w, 'a', 5, 5, 0);
    place(w, 'b', 2, 28, 0);
    const c = place(w, 'c', 8, 3, 1);
    c.alive = false;
    line(w, 'b', 7, 0, 7, 10);
    w.setPing('a', 250);
    w.bust('a');
    ride(w, 'a', 3);
    w.turn('a', 1, 1);
    expect([a.x, a.dir]).toEqual([8, 0]);
    expect(w.at(7, 5)).toBe(w.bike('b')!.idx + 1);
    expect(c.alive).toBe(false);
  });

  it('is taken in the next cell when that cell is too long behind the bike', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    ride(w, 'a', 4);
    w.turn('a', 1, 2);
    ride(w, 'a', 1);
    expect([a.x, a.dir]).toEqual([10, 1]);
  });

  it('cannot be booked far ahead, and a second one follows the first', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.turn('a', 1, 500);
    w.turn('a', 2, 0);
    // half a second of riding ahead of the next cell, at the pace
    const far = 1 + Math.ceil((PACE_SPEED.normal * TURN_LEAD_MS) / 1000);
    expect(a.queue).toEqual([{ d: 1, at: far }, { d: 2, at: far + 1 }]);
  });

  it('counts the turns the server has had, and how much time each had to spare', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    steps(w, 2); // half a cell in
    expect(w.you('a')).toEqual([0, null, 10_000, 100, Math.round(skidFor(PACE_SPEED.normal, 0)), 0]);
    w.turn('a', 1, 3, 1);
    w.turn('a', 2, 4, 2);
    const [ack, slack] = w.you('a')!;
    expect(ack).toBe(2);
    // two and a half cells to go to the first of them
    expect(slack).toBe(Math.round((2.5 / PACE_SPEED.normal) * 1000));
    expect(w.you('a')![1]).toBeNull();
    ride(w, 'a', 5);
    w.turn('a', 3, 2, 3);
    expect(w.you('a')![1]).toBeLessThan(0);
    // a rider back on a fresh page counts from one again
    w.forget('a');
    expect(w.you('a')![0]).toBe(0);
  });

  it('goes out with the snapshot until it is taken, so everybody knows it is coming', () => {
    const { w } = floor();
    place(w, 'a', 5, 5, 0);
    park(w, 'b');
    w.turn('a', 1, 2);
    expect(w.bikeList()[0].slice(8)).toEqual([1, 2]);
    ride(w, 'a', 2);
    expect(w.bikeList()[0].slice(8)).toEqual([]);
  });
});

describe('crashing', () => {
  it('into the rim', () => {
    const { w, stats } = floor();
    const a = place(w, 'a', 37, 5, 0);
    park(w, 'b');
    ride(w, 'a', 5);
    expect(a.alive).toBe(false);
    expect([a.x, a.y]).toEqual([39, 5]);
    expect(stats.get('a')!.walls).toBe(1);
    expect(w.out).toEqual([{ id: 'a', by: '', how: 'wall' }]);
  });

  it("into somebody's line gives them the cut-off, and every survivor a point", () => {
    const { w, stats } = floor(['a', 'b', 'c']);
    const a = place(w, 'a', 5, 5, 0);
    line(w, 'b', 8, 0, 8, 10);
    place(w, 'b', 2, 28, 0);
    place(w, 'c', 2, 20, 0);
    ride(w, 'a', 5);
    expect(a.alive).toBe(false);
    expect(a.x).toBe(7);
    expect(w.out).toEqual([{ id: 'a', by: 'b', how: 'line' }]);
    expect(stats.get('b')).toMatchObject({ score: 2, cuts: 1 });
    expect(stats.get('c')).toMatchObject({ score: 1, cuts: 0 });
    expect(stats.get('a')).toMatchObject({ score: 0, firsts: 1 });
    expect(w.gained.get('b')).toBe(2);
  });

  it('into your own line is nobody else\'s doing', () => {
    const { w, stats } = floor();
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    line(w, 'a', 8, 0, 8, 10);
    ride(w, 'a', 5);
    expect(w.out).toEqual([{ id: 'a', by: 'a', how: 'own' }]);
    expect(stats.get('a')!.own).toBe(1);
    expect(stats.get('b')).toMatchObject({ score: 1, cuts: 0 });
  });

  it('nose to nose takes both out, with no credit', () => {
    for (const gap of [1, 2]) {
      const { w, stats } = floor();
      const a = place(w, 'a', 10, 5, 0);
      const b = place(w, 'b', 10 + gap + 1, 5, 2);
      steps(w, 30);
      expect([a.alive, b.alive], `gap ${gap}`).toEqual([false, false]);
      expect(w.out.map((o) => [o.id, o.by, o.how]).sort()).toEqual([['a', 'b', 'headon'], ['b', 'a', 'headon']]);
      expect(stats.get('a')!.cuts + stats.get('b')!.cuts).toBe(0);
    }
  });

  it('two bikes into one cell in the same instant both go', () => {
    const { w } = floor();
    const a = place(w, 'a', 9, 5, 0);
    const b = place(w, 'b', 10, 4, 1);
    steps(w, 10);
    expect([a.alive, b.alive]).toEqual([false, false]);
  });

  it('a line stays as an obstacle unless the host has erase on', () => {
    const kept = floor(['a', 'b'], PLAIN);
    place(kept.w, 'a', 36, 5, 0);
    park(kept.w, 'b');
    ride(kept.w, 'a', 5);
    expect(kept.w.at(37, 5)).toBe(1);
    expect(kept.w.trails().map((t) => [t[0], t[1]])).toEqual([['a', 1], ['b', 0]]);

    const wiped = floor(['a', 'b'], { ...PLAIN, erase: true });
    place(wiped.w, 'a', 36, 5, 0);
    park(wiped.w, 'b');
    ride(wiped.w, 'a', 5);
    expect(wiped.w.at(37, 5)).toBe(0);
    expect(wiped.w.fx).toContainEqual(['e', 'a']);
    expect(wiped.w.trails().map((t) => t[0])).toEqual(['b']);
  });

  it('a rider who leaves takes bike and line along, and nobody scores', () => {
    const { w, stats } = floor(['a', 'b'], PLAIN);
    const a = place(w, 'a', 5, 5, 0);
    park(w, 'b');
    ride(w, 'a', 3);
    w.retire('a');
    expect(a.alive).toBe(false);
    expect(w.at(6, 5)).toBe(0);
    expect(stats.get('b')!.score).toBe(0);
    expect(w.out).toEqual([]);
    expect(w.bikeList().map((b) => b[0])).toEqual(['b']);
  });
});

describe('the skid: a moment at the face of something before a bike is out', () => {
  /** Ride a into b's line three cells on, and stop when it is first held there. */
  const meet = (ping: number) => {
    const f = floor(['a', 'b', 'c']);
    const a = place(f.w, 'a', 5, 5, 0);
    place(f.w, 'b', 2, 28, 0);
    place(f.w, 'c', 2, 20, 0);
    line(f.w, 'b', 8, 0, 8, 10);
    f.w.setPing('a', ping);
    for (let i = 0; i < 60 && !a.heldMs; i++) f.w.step();
    return { ...f, a };
  };
  const ticksHeld = (ping: number): number => {
    const { w, a } = meet(ping);
    let n = 1;
    for (; a.alive && n < 200; n++) w.step();
    return n;
  };

  it('lasts a cell of riding, and as much longer as the rider is far away, up to a limit', () => {
    expect(ticksHeld(0) * TICK_MS).toBeLessThan(100);
    expect(ticksHeld(250) * TICK_MS).toBeGreaterThan(300);
    expect(ticksHeld(250) * TICK_MS).toBeLessThan(350);
    expect(ticksHeld(5000)).toBe(ticksHeld(300));
  });

  it('is got out of by a turn, in the cell the bike stands in', () => {
    const { w, a, stats } = meet(250);
    steps(w, 10);
    expect([a.x, a.alive]).toEqual([7, true]);
    w.turn('a', 1, a.odo + 1);
    steps(w, 12);
    expect([a.alive, a.x, a.dir, a.heldMs]).toEqual([true, 7, 1, 0]);
    expect(a.y).toBeGreaterThan(5);
    expect(a.pts).toEqual([5, 5, 7, 5]);
    expect(stats.get('b')!.score).toBe(0);
    // what was used of it comes back with riding
    const left = a.skid;
    steps(w, 30);
    expect(a.skid).toBeGreaterThan(left);
  });

  it('holds a turn made at the wall until the time it was made', () => {
    const { w, a } = meet(250);
    w.now = 1000;
    w.turn('a', 1, a.odo + 1, 1, 1050);
    steps(w, 2);
    expect(a.dir).toBe(0);
    w.now = 1050;
    steps(w, 1);
    expect(a.dir).toBe(1);
  });

  it('ends well when what was in the way goes', () => {
    const { w, a } = meet(250);
    w.retire('b');
    steps(w, 8);
    expect(a.alive).toBe(true);
    expect(a.x).toBeGreaterThan(7);
  });

  it('cannot be spun out for ever by turning from one wall to the next', () => {
    const { w, a } = meet(250);
    line(w, 'b', 7, 4, 7, 4);
    line(w, 'b', 7, 6, 7, 6);
    for (let i = 0; i < 60 && a.alive; i++) {
      w.turn('a', (a.dir + 1) % 4, a.odo + 1);
      w.step();
    }
    expect(a.alive).toBe(false);
  });

  it('does not let a rider far away outlive one who crashed after them', () => {
    const { w, a, stats } = meet(300);
    const c = w.bike('c')!;
    // c meets a wall a moment later, and is out long before a
    place(w, 'c', 38, 20, 0);
    while (c.alive) w.step();
    expect(a.alive).toBe(true);
    expect(w.settled).toBe(false);
    while (a.alive) w.step();
    expect(w.out.map((o) => o.id)).toEqual(['a', 'c']);
    expect([stats.get('a')!.score, stats.get('c')!.score]).toEqual([0, 1]);
    expect(stats.get('b')!.score).toBe(3); // outlived both, and it was b's line
    expect(w.settled).toBe(true);
  });
});

describe('the rim closes in', () => {
  it('one cell at a time once the round has gone on long enough', () => {
    const { w } = floor();
    const a = place(w, 'a', 5, 0, 0);
    const b = place(w, 'b', 5, 15, 0);
    w.stop();
    // stand still: only the clock matters here
    const tick = (): void => {
      a.p = b.p = 0;
      w.step();
    };
    for (let t = 0; t < SHRINK_AFTER_MS - TICK_MS * 2; t += TICK_MS) tick();
    expect(w.ring).toBe(0);
    for (let i = 0; i < 4; i++) tick();
    expect(w.ring).toBe(1);
    expect(w.at(20, 0)).toBe(WALL);
    expect(w.at(20, 1)).toBe(0);
    expect(a.alive).toBe(false);
    expect(b.alive).toBe(true);
    for (let t = 0; t < SHRINK_EVERY_MS + TICK_MS; t += TICK_MS) tick();
    expect(w.ring).toBe(2);
    expect(w.fx).toContainEqual(['s', 2]);
  });
});

describe('snapshots', () => {
  it('carry cell, heading, progress, speed and flags', () => {
    const { w } = floor(['a', 'b'], ALL_ON);
    place(w, 'a', 5, 5, 0);
    park(w, 'b');
    steps(w, 3);
    const [id, x, y, dir, p, speed, flags, odo] = w.bikeList()[0];
    expect([id, x, y, dir, flags, odo]).toEqual(['a', 5, 5, 0, 0, 0]);
    expect(p).toBe(750);
    expect(speed).toBe(PACE_SPEED.normal * 100);
  });
});
