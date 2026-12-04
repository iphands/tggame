import { describe, expect, it } from 'vitest';
import { MAX_LEAD_TICKS, MAX_QUEUED, due, enqueue, newLine, told } from '../src/server/stamped.js';

describe("a player's line of stamped commands", () => {
  it('keeps a command for the tick it names, and hands it over then', () => {
    const line = newLine<string>();
    enqueue(line, 100, { seq: 1, tick: 104 }, 'jump');
    expect(due(line, 103)).toEqual([]);
    expect(due(line, 104)).toEqual([{ seq: 1, tick: 104, act: 'jump' }]);
    expect(line.ack).toBe(1);
    expect(line.queue).toEqual([]);
  });

  it('says how many ticks the commands had to spare, the least of them, once', () => {
    const line = newLine<string>();
    expect(told(line)).toEqual({ ack: 0, slack: null });
    enqueue(line, 100, { seq: 1, tick: 104 }, 'a'); // three to spare: the next tick is 101
    enqueue(line, 100, { seq: 2, tick: 102 }, 'b');
    expect(told(line)).toEqual({ ack: 0, slack: 1 });
    expect(told(line).slack).toBeNull();
    expect(told(undefined)).toEqual({ ack: 0, slack: null });
  });

  it('does a late one on the very next tick, and says how late it was', () => {
    const line = newLine<string>();
    enqueue(line, 100, { seq: 1, tick: 97 }, 'late');
    expect(line.queue[0].tick).toBe(101);
    expect(told(line).slack).toBe(-4);
  });

  it('never lets one overtake the one before it, nor name a tick far ahead', () => {
    const line = newLine<string>();
    enqueue(line, 100, { seq: 1, tick: 110 }, 'a');
    enqueue(line, 100, { seq: 2, tick: 105 }, 'b');
    enqueue(line, 100, { seq: 3, tick: 5000 }, 'c');
    expect(line.queue.map((q) => q.tick)).toEqual([110, 110, 101 + MAX_LEAD_TICKS]);
    expect(due(line, 110).map((q) => q.act)).toEqual(['a', 'b']);
    expect(line.ack).toBe(2);
  });

  it('gives up on timing when the line floods: everything is done at once', () => {
    const line = newLine<number>();
    for (let i = 1; i <= MAX_QUEUED + 1; i++) enqueue(line, 100, { seq: i, tick: 110 }, i);
    expect(line.queue.every((q) => q.tick === 101)).toBe(true);
    expect(due(line, 101).length).toBe(MAX_QUEUED + 1);
  });
});
