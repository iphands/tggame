import { describe, expect, it } from 'vitest';
import { FLAG_DEAD } from '../shared/src/constants';
import type { ArenaMessage, SnapMessage } from '../shared/src/protocol';
import type { BikeSnap, Fx } from '../shared/src/types';
import { Predictor, type FloorEvent } from '../client/src/predict';

const arena = (trails: ArenaMessage['trails']): ArenaMessage => ({ type: 'arena', seq: 1, name: 'Test', w: 40, h: 30, blocks: [], ring: 0, trails, speed: 15, slip: false });
/** `[id, x, y, dir, p, speed, flags, energy, turns, odo, …booked]` with the usual values filled in. */
const bike = (id: string, x: number, y: number, dir: number, more: Partial<{ p: number; flags: number; odo: number; booked: number[] }> = {}): BikeSnap => [
  id, x, y, dir, more.p ?? 0, 150, more.flags ?? 0, 100, 0, more.odo ?? 0, ...(more.booked ?? []),
];

/** A floor and a way to hand it snapshots a thirtieth of a second apart, arriving the moment they are made. */
function floor(trails: ArenaMessage['trails'], selfId = '') {
  const p = new Predictor();
  p.selfId = selfId;
  const events: FloorEvent[] = [];
  p.onEvent = (e) => events.push(e);
  p.onArena(arena(trails));
  let t = 0;
  const snap = (bikes: BikeSnap[], fx: Fx[] = [], more: Partial<SnapMessage> = {}): void => {
    t += 1000 / 30;
    p.onSnap({ type: 'snap', simTimeMs: Math.round(t), age: Math.round(t), cd: 0, calm: 9000, bikes, fx, ...more }, t);
  };
  return { p, events, snap, now: () => t };
}

describe('the floor as the client knows it', () => {
  it('starts from the floor message, lines and all', () => {
    const { p } = floor([['a', 0, [5, 5]], ['b', 1, [9, 9, 9, 12]]]);
    expect([p.w, p.h, p.name, p.base]).toEqual([40, 30, 'Test', 15]);
    expect(p.lines.get('a')).toMatchObject({ x: 5, y: 5, dead: false, idx: 0 });
    expect(p.lines.get('b')).toMatchObject({ x: 9, y: 12, dead: true, idx: 1 });
  });

  it('keeps what the server says of each bike, its booked turns too, and grows the lines corner by corner', () => {
    const { p, snap } = floor([['a', 0, [5, 5]]]);
    snap([bike('a', 7, 5, 0, { p: 50, odo: 2, booked: [1, 3] })]);
    expect(p.lines.get('a')).toMatchObject({ x: 7, y: 5, p: 0.5, speed: 15, odo: 2, queue: [{ d: 1, at: 3 }] });
    snap([bike('a', 8, 6, 1, { odo: 4 })], [['c', 'a', 8, 5]]);
    expect(p.lines.get('a')).toMatchObject({ pts: [5, 5, 8, 5], dir: 1, queue: [] });
  });

  it("draws another rider where the server has them, and a turn it has booked for them before they take it", () => {
    const { p, snap, now } = floor([['me', 0, [5, 20]], ['a', 0, [5, 5]]], 'me');
    snap([bike('me', 5, 20, 0), bike('a', 7, 5, 0, { p: 50, odo: 2, booked: [1, 3] })]);
    const f = p.frame(now(), 250)!;
    const a = f.bikes.find((b) => b.id === 'a')!;
    expect([a.x, a.y, a.dir]).toEqual([8, 5.5, 0]);
    // by our own bike's time it will have turned down at the next cell and ridden on
    expect(a.ahead).toEqual([8, 5]);
    expect(a.tipX).toBe(8.5);
    expect(a.tipY).toBeGreaterThan(8);
    // and those cells are as good as taken for our own bike
    expect(f.tipMs - f.edgeMs).toBeGreaterThan(250);
  });

  it('a crash ends the line there, an erase starts it fading, and both are passed on', () => {
    const { p, events, snap, now } = floor([['me', 0, [5, 5]], ['b', 0, [20, 20]]], 'me');
    snap([bike('me', 5, 5, 0), bike('b', 20, 20, 2)]);
    expect(p.riding).toBe(true);
    snap([bike('me', 8, 5, 0, { flags: FLAG_DEAD }), bike('b', 19, 20, 2)], [['x', 'me', 'b', 8, 5, 'line'], ['e', 'me'], ['b', 'b'], ['s', 1]]);
    const me = p.lines.get('me')!;
    expect(me).toMatchObject({ dead: true, pts: [5, 5, 8, 5] });
    expect(me.goneAt).toBeGreaterThan(0);
    expect(p.ring).toBe(1);
    expect(p.riding).toBe(false);
    expect(events.map((e) => e.kind)).toEqual(['crash', 'bust', 'shrink']);
    expect(events[0]).toMatchObject({ id: 'me', x: 8, y: 5, by: 'b', how: 'line' });
    // whoever is out is not drawn as a bike any more, and nothing is ridden ahead for a watcher
    const f = p.frame(now(), 250)!;
    expect(f.bikes.map((b) => b.id)).toEqual(['b']);
    expect(f.me).toBeNull();
    expect(f.tipMs).toBe(f.edgeMs);
  });

  it('stops our own bike at the face of what it would hit, and leaves the crash to the server', () => {
    const { p, snap, now } = floor([['me', 0, [5, 5]], ['b', 0, [8, 0, 8, 10]]], 'me');
    // b's line crosses three cells ahead; b itself is long gone down the floor
    snap([bike('me', 5, 5, 0), bike('b', 8, 20, 1)]);
    const f = p.frame(now(), 250)!;
    expect(f.me).toMatchObject({ held: true, y: 5.5 });
    expect(f.me!.x).toBe(8);
    expect(p.lines.get('me')!.dead).toBe(false);
  });

  it('eases away a small correction and takes a big one at once', () => {
    const { p, snap, now } = floor([['a', 0, [5, 5]], ['w', 0, [30, 20]]], 'w');
    snap([bike('w', 30, 20, 0), bike('a', 5, 5, 0)]);
    const before = p.frame(now(), 0)!.bikes.find((b) => b.id === 'a')!;
    // the server has it a cell further on than riding on from the last word would
    snap([bike('w', 30, 20, 0, { p: 50 }), bike('a', 6, 5, 0, { p: 50, odo: 1 })]);
    const after = p.frame(now(), 0)!.bikes.find((b) => b.id === 'a')!;
    expect(after.x - before.x).toBeLessThan(0.6); // still drawn about where it was, and closing
    snap([bike('w', 30, 20, 0), bike('a', 20, 5, 0, { odo: 15 })]);
    const far = p.frame(now(), 0)!.bikes.find((b) => b.id === 'a')!;
    expect(far.x).toBeGreaterThan(20);
  });

  it('counts down and warns of the rim on the clock our own bike rides by', () => {
    const { p, snap, now } = floor([['me', 0, [5, 5]]], 'me');
    snap([bike('me', 5, 5, 0)].map((b) => ((b[5] = 0), b)), [], { go: 1000 });
    const f = p.frame(now(), 250)!;
    // a round trip and a little ahead of the snapshot, so that much less to wait
    expect(p.countdown(f.tipMs)).toBeCloseTo(1000 - 33 - p.leadMs, -1);
    expect(f.me).toMatchObject({ x: 5.5, y: 5.5 });
    expect(p.calm(f.tipMs)).toBeGreaterThan(30_000);
  });
});
