import { describe, expect, it } from 'vitest';
import { BOT_EDGE_MARGIN, BOT_THINK_MS, RING_R, TICK_MS } from '../shared/src/constants';
import { botThink } from '../server/src/bots';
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
