import { describe, expect, it } from 'vitest';
import { StampLead } from '../src/client/stamps.js';
import { TICK_MS } from '../src/shared/loop.js';

/** The bare lead, with the two protected doors open. */
class Lead extends StampLead<{ x: number }> {
  hear(ack: number, snapTick: number, slack: number | null): void {
    this.acked(ack, snapTick, slack);
  }
  startOver(): void {
    this.forget();
  }
  get waiting(): number {
    return this.pending.length;
  }
}

describe('the lead our commands are stamped ahead by', () => {
  it('starts from the round trip, its wander and a couple of ticks, within bounds', () => {
    const l = new Lead();
    l.seedLead(250, 20);
    expect(l.leadMs).toBeCloseTo(250 + 40 + 2 * TICK_MS);
    l.seedLead(0, 0);
    expect(l.leadMs).toBeCloseTo(2 * TICK_MS);
    l.seedLead(5000, 0);
    expect(l.leadMs).toBe(500);
  });

  it('stamps each command with the tick the lead reaches, never an earlier one than the last', () => {
    const l = new Lead();
    l.leadMs = 100;
    const a = l.command({ x: 1 }, 1000);
    expect(a).toEqual({ seq: 1, tick: Math.floor(1100 / TICK_MS) + 1 });
    const b = l.command({ x: 2 }, 900);
    expect(b).toEqual({ seq: 2, tick: a.tick });
    expect(l.waiting).toBe(2);
    l.hear(1, a.tick - 10, null);
    expect(l.waiting).toBe(1);
  });

  it('leads by more at once when commands come late, and comes back slowly', () => {
    const l = new Lead();
    l.leadMs = 100;
    l.hear(0, 0, -2);
    expect(l.late).toBe(1);
    expect(l.leadMs).toBeGreaterThan(150);
    const up = l.leadMs;
    for (let i = 0; i < 10; i++) l.hear(0, 0, 8);
    expect(l.leadMs).toBeCloseTo(up - 10);
  });

  it('does not take one stall for a slower line', () => {
    const l = new Lead();
    l.leadMs = 100;
    l.hear(0, 0, -18);
    l.hear(0, 0, -18);
    expect(l.leadMs).toBe(100);
    l.hear(0, 0, -18); // the third in a row is no stall
    expect(l.leadMs).toBeGreaterThan(100);
  });

  it('started over, forgets what was waiting and the tick it last named, but not its count', () => {
    const l = new Lead();
    l.leadMs = 100;
    l.command({ x: 1 }, 900_000); // a server that had been up a quarter of an hour
    l.startOver();
    expect(l.waiting).toBe(0);
    expect(l.active).toBe(false);
    const again = l.command({ x: 1 }, 1000); // and one that has just begun
    expect(again).toEqual({ seq: 2, tick: Math.floor(1100 / TICK_MS) + 1 });
  });
});
