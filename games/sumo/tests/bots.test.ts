import { describe, expect, it } from 'vitest';
import { BOT_EDGE_MARGIN, BOT_THINK_MS, BUMPER_BASE, DEFAULT_KNOCKBACK, RING_R, TICK_MS } from '../shared/src/constants';
import { botThink } from '../server/src/bots';
import { World } from '../server/src/world';
import { arena, place, seeded } from './helpers';

describe('bots', () => {
  it('works round to the centre side of a rival it is beyond', () => {
    const { w } = arena(['a', 'b']);
    // a is further from the middle than b: it must swing in, not charge out through it
    place(w, 'a', w.cx, w.cy - 300);
    place(w, 'b', w.cx, w.cy - 150);
    botThink(w, w.body('a')!, seeded(1), true);
    const a = w.body('a')!;
    // the aim is a point on b's centre side: below b, toward the middle
    expect(a.ay).toBeGreaterThan(w.cy - 150);
  });

  it('charges through a rival when it is on the centre side', () => {
    const { w } = arena(['a', 'b']);
    // a is between the middle and b: charging means going out through b
    place(w, 'a', w.cx, w.cy - 40);
    place(w, 'b', w.cx, w.cy - 150);
    botThink(w, w.body('a')!, seeded(1), true);
    const a = w.body('a')!;
    expect(a.ay).toBeLessThan(w.cy - 150); // aiming beyond b, toward the rim
  });

  it('keeps off the rim', () => {
    const { w } = arena(['a', 'b']);
    place(w, 'a', w.cx, w.cy - (RING_R - BOT_EDGE_MARGIN / 2)); // hugging the rim
    place(w, 'b', w.cx + 60, w.cy - 200);
    botThink(w, w.body('a')!, seeded(1), true);
    const a = w.body('a')!;
    // wherever the plan was, the aim points back toward the middle
    expect(a.ay).toBeGreaterThan(a.y);
  });

  it('dashes when lined up on a close rival', () => {
    const { w } = arena(['a', 'b']);
    place(w, 'a', w.cx, w.cy - 100);
    place(w, 'b', w.cx, w.cy - 200); // b is beyond a, close: a is on the centre side
    const before = Math.hypot(w.body('a')!.vx, w.body('a')!.vy);
    botThink(w, w.body('a')!, seeded(1), true);
    const a = w.body('a')!;
    expect(Math.hypot(a.vx, a.vy)).toBeGreaterThan(before); // the lunge added speed
    expect(w.fx).toContainEqual(['dash', 'a']);
  });

  it('does not dash a rival it is beyond', () => {
    const { w } = arena(['a', 'b']);
    place(w, 'a', w.cx, w.cy - 200); // a is further out than b
    place(w, 'b', w.cx, w.cy - 100);
    botThink(w, w.body('a')!, seeded(1), true);
    expect(w.fx).not.toContainEqual(['dash', 'a']);
  });

  it('shove each other out: a full bot round ends', () => {
    const { w } = arena(['a', 'b', 'c', 'd']);
    const rng = seeded(7);
    let think = 0;
    let ms = 0;
    while (w.aliveCount > 1 && ms < 90_000) {
      think -= TICK_MS;
      if (think <= 0) {
        think = BOT_THINK_MS;
        for (const b of w.bodies) if (b.alive) botThink(w, b, rng, true);
      }
      w.step(rng, true);
      ms += TICK_MS;
    }
    expect(w.aliveCount).toBeLessThanOrEqual(1);
  });
});

describe('bots and bumpers', () => {
  it('aims around a bumper sitting on its charge line', () => {
    const { w } = arena(['a', 'b']);
    place(w, 'a', w.cx, w.cy - 40);
    place(w, 'b', w.cx, w.cy - 150);
    w.bumpers.push({ id: 1, x: w.cx, y: w.cy - 280 }); // on the line a charge would take
    botThink(w, w.body('a')!, seeded(1), true);
    const a = w.body('a')!;
    // the aim swings around the bumper instead of running straight through it…
    expect(a.ax).toBeLessThan(w.cx - 150);
    // …and stays on the ring
    expect(Math.hypot(a.ax - w.cx, a.ay - w.cy)).toBeLessThan(RING_R);
  });

  it('does not dash through a bumper', () => {
    const { w } = arena(['a', 'b']);
    place(w, 'a', w.cx, w.cy - 60);
    place(w, 'b', w.cx, w.cy - 240); // close, and a is on the centre side: a dash is on the table
    w.bumpers.push({ id: 1, x: w.cx + 100, y: w.cy - 300 }); // on the lunge's line, clear of both bodies
    botThink(w, w.body('a')!, seeded(1), true);
    expect(w.fx).not.toContainEqual(['dash', 'a']);
  });

  it('shove each other out around the bumpers: a full bot round ends', () => {
    const stats = new Map(['a', 'b', 'c', 'd'].map((id) => [id, { id, kos: 0, falls: 0, powers: 0 }]));
    const w = new World(['a', 'b', 'c', 'd'], stats, DEFAULT_KNOCKBACK, { on: true, max: BUMPER_BASE });
    const rng = seeded(7);
    let think = 0;
    let ms = 0;
    while (w.aliveCount > 1 && ms < 90_000) {
      think -= TICK_MS;
      if (think <= 0) {
        think = BOT_THINK_MS;
        for (const b of w.bodies) if (b.alive) botThink(w, b, rng, true);
      }
      w.step(rng, true);
      ms += TICK_MS;
    }
    expect(w.aliveCount).toBeLessThanOrEqual(1);
  });
});
