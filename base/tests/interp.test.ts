import { describe, expect, it } from 'vitest';
import { INTERP_DELAY_MS, MAX_EXTRAP_MS, SnapshotBuffer, lerp, lerpPlayer, lerpScroll } from '../src/client/interp.js';

type Snap = { simTimeMs: number; x: number };

/** Feed snapshots every 33 ms of sim time, each arriving `late(i)` ms after an even line would bring it. */
function feed(buf: SnapshotBuffer<Snap>, count: number, late: (i: number) => number = () => 0, from = 0): number {
  let local = 0;
  for (let i = from; i < from + count; i++) {
    local = 1000 + i * 33 + late(i);
    buf.renderTime(local); // a frame is drawn about as often as a snapshot comes
    buf.push({ simTimeMs: i * 33, x: i * 33 }, local);
  }
  return local;
}

describe('SnapshotBuffer', () => {
  it('on a steady line draws INTERP_DELAY_MS behind, exactly as it always did', () => {
    const buf = new SnapshotBuffer<Snap>();
    const local = feed(buf, 200);
    expect(buf.delayMs).toBe(INTERP_DELAY_MS);
    expect(buf.renderTime(local)).toBeCloseTo(local - 1000 - INTERP_DELAY_MS);
    expect(buf.underruns).toBe(0);
  });

  it('holds snapshots longer on an uneven line, and comes back when it steadies', () => {
    const buf = new SnapshotBuffer<Snap>();
    feed(buf, 300, (i) => (i % 2 ? 40 : 0));
    expect(buf.jitterMs).toBeGreaterThan(30);
    expect(buf.delayMs).toBeGreaterThan(INTERP_DELAY_MS + 40);
    expect(buf.delayMs).toBeLessThanOrEqual(250);
    feed(buf, 400, () => 0, 300);
    expect(buf.delayMs).toBe(INTERP_DELAY_MS);
  });

  it('changes the delay slowly, never in a jump', () => {
    const buf = new SnapshotBuffer<Snap>();
    feed(buf, 100);
    const before = buf.delayMs;
    feed(buf, 4, () => 60, 100);
    expect(buf.delayMs - before).toBeLessThan(10);
  });

  it('when it runs dry, carries on along the last heading for a moment, then holds', () => {
    const buf = new SnapshotBuffer<Snap>();
    const local = feed(buf, 60);
    const newest = 59 * 33;
    // 50 ms past the newest snapshot: still moving
    const soon = buf.bracket(local + INTERP_DELAY_MS + 50)!;
    expect(soon.alpha).toBeGreaterThan(1);
    expect(lerp(soon.a.x, soon.b.x, soon.alpha)).toBeCloseTo(newest + 50, 0);
    // a second past it: no further than the cap
    const late = buf.bracket(local + INTERP_DELAY_MS + 1000)!;
    expect(lerp(late.a.x, late.b.x, late.alpha)).toBeCloseTo(newest + MAX_EXTRAP_MS, 0);
    expect(buf.underruns).toBe(1);
  });
});

type Body = { x: number; y: number; life: string };
type World = { simTimeMs: number; players: Body[] };
const body = (x: number, y = 100, life = 'alive'): Body => ({ x, y, life });
const world = (t: number, x: number): World => ({ simTimeMs: t, players: [body(x)] });

describe('snapshot interpolation', () => {
  it('renders INTERP_DELAY_MS behind the server clock and interpolates between bracketing snapshots', () => {
    const buf = new SnapshotBuffer<World>();
    // server time t arrives at local time 1000 + t (constant latency)
    for (let t = 0; t <= 200; t += 33) buf.push(world(t, t), 1000 + t);
    const local = 1000 + 198;
    expect(buf.renderTime(local)).toBeCloseTo(198 - INTERP_DELAY_MS);
    const br = buf.bracket(local)!;
    expect(br.a.simTimeMs).toBeLessThanOrEqual(buf.renderTime(local));
    expect(br.b.simTimeMs).toBeGreaterThanOrEqual(buf.renderTime(local));
    const p = lerpPlayer(br.a.players[0], br.b.players[0], br.alpha);
    expect(p.x).toBeCloseTo(198 - INTERP_DELAY_MS, 0);
  });

  it('ignores duplicates and resets on a server restart', () => {
    const buf = new SnapshotBuffer<World>();
    buf.push(world(5000, 1), 0);
    buf.push(world(5000, 2), 1);
    expect(buf.latest!.players[0].x).toBe(1);
    buf.push(world(10, 3), 2);
    expect(buf.latest!.simTimeMs).toBe(10);
  });

  it('jitter: late packets do not drag the clock backwards', () => {
    const buf = new SnapshotBuffer<World>();
    buf.push(world(0, 0), 1000);
    buf.push(world(33, 0), 1033);
    const before = buf.renderTime(2000);
    buf.push(world(66, 0), 1200); // arrived 100ms late
    expect(buf.renderTime(2000)).toBeLessThanOrEqual(before);
    expect(before - buf.renderTime(2000)).toBeLessThan(10);
  });

  it('a stall: what it held back arrives together and does not move the clock', () => {
    const buf = new SnapshotBuffer<World>();
    let local = 0;
    for (let i = 0; i < 60; i++) buf.push(world(i * 33, 0), (local = 1000 + i * 33));
    const before = buf.simTime(local + 400)!;
    // ten snapshots held for up to 300 ms, let go in the same instant, then the line is itself again
    for (let i = 60; i < 70; i++) buf.push(world(i * 33, 0), 1000 + 69 * 33 + 3);
    expect(Math.abs(buf.simTime(local + 400)! - before)).toBeLessThan(1);
    for (let i = 70; i < 80; i++) buf.push(world(i * 33, 0), 1000 + i * 33);
    expect(Math.abs(buf.simTime(local + 400)! - before)).toBeLessThan(1);
  });

  it('a line that has become slower for good is followed, slowly', () => {
    const buf = new SnapshotBuffer<World>();
    let local = 0;
    for (let i = 0; i < 30; i++) buf.push(world(i * 33, 0), (local = 1000 + i * 33));
    const before = buf.simTime(local + 5000)!;
    // every snapshot 50 ms later than it used to be, for three seconds
    for (let i = 30; i < 120; i++) buf.push(world(i * 33, 0), 1050 + i * 33);
    const moved = before - buf.simTime(local + 5000)!;
    expect(moved).toBeGreaterThan(35);
    expect(moved).toBeLessThanOrEqual(50);
  });

  it('does not smear teleports or interpolate dead players', () => {
    expect(lerpPlayer(body(0), body(600), 0.5).x).toBe(600);
    expect(lerpPlayer(body(0, 100, 'respawning'), body(10), 0.5).x).toBe(10);
    expect(lerpPlayer(body(0), body(10), 0.5).x).toBe(5);
  });

  it('the screen scroll pans smoothly forward but cuts on a new round', () => {
    expect(lerpScroll(100, 110, 0.5)).toBe(105);
    expect(lerpScroll(100, 100, 0.5)).toBe(100);
    expect(lerpScroll(5000, 0, 0.5)).toBe(0); // restart: never pan backwards across the course
    expect(lerpScroll(0, 900, 0.5)).toBe(900); // a jump that big is a cut
  });
});
