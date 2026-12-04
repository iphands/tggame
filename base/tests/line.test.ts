import { describe, expect, it } from 'vitest';
import { PretendLine } from '../src/testing/line.js';

describe('the pretend line for tests', () => {
  it('brings each message a trip later, as a copy', () => {
    const line = new PretendLine<{ n: number }, string>({ lagMs: 100 });
    const sent = { n: 1 };
    line.up(sent);
    line.down('hello');
    line.tick(99);
    expect(line.arrivedUp()).toEqual([]);
    line.tick(1);
    const got = line.arrivedUp();
    expect(got).toEqual([{ n: 1 }]);
    expect(got[0]).not.toBe(sent);
    expect(line.arrivedDown()).toEqual(['hello']);
    expect(line.rttMs).toBe(200);
  });

  it('is uneven by a seeded amount, the same every run, and never out of order', () => {
    const arrivals = (seed: number): number[] => {
      const line = new PretendLine<number, never>({ lagMs: 50, jitterMs: 40, seed });
      const at: number[] = [];
      for (let i = 0; i < 200; i++) {
        if (i < 40) line.up(i);
        for (const n of line.arrivedUp()) at[n] = line.now;
        line.tick(5);
      }
      return at;
    };
    const a = arrivals(7);
    expect(a).toEqual(arrivals(7));
    expect(a).not.toEqual(arrivals(8));
    expect(a.length).toBe(40);
    for (let i = 1; i < a.length; i++) expect(a[i]).toBeGreaterThanOrEqual(a[i - 1]);
    expect(Math.max(...a.map((t, i) => t - i * 5))).toBeGreaterThan(70);
  });

  it('a stall lets go of everything it held at once', () => {
    const line = new PretendLine<number, never>({ lagMs: 100 });
    line.stall(300, 600);
    const got: [number, number][] = [];
    for (let i = 0; i < 80; i++) {
      line.up(i);
      for (const n of line.arrivedUp()) got.push([n, line.now]);
      line.tick(10);
    }
    // sent at 150 arrives at 250; sent at 200 would arrive at 300, and waits for 600
    expect(got.find(([n]) => n === 15)![1]).toBe(250);
    expect(got.filter(([, at]) => at === 600).map(([n]) => n)).toEqual(Array.from({ length: 31 }, (_, i) => 20 + i));
    expect(got.find(([n]) => n === 51)![1]).toBe(610);
  });
});
