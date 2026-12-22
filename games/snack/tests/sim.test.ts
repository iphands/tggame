import { describe, expect, it } from 'vitest';
import { CARRY, CHIME_EVERY_MS, CHIME_MS, DRAG, GRAB_REACH, GRAB_SLACK, ITEMS, LIGHT_GRACE_MS, LIGHT_MS, RUN, STUN_MS, TICK_MS, WARN_MS } from '../shared/src/constants';
import { houseOf } from '../shared/src/houses';
import { DID_BONK, DID_DROP, DID_GRAB, applyCmd, caughtAt, chimeAt, goodMoment, lightAt, needOf, newItem, newMouse, slotFor, stepItem, stepMouse, toHand, vacAt, vacuum } from '../shared/src/sim';

const house = houseOf(1, false);
const secs = (n: number, f: () => void): void => {
  for (let t = 0; t < n * 1000 - 1e-6; t += TICK_MS) f();
};

describe('a mouse', () => {
  it('runs flat out, and half as fast on half a stick', () => {
    const m = newMouse(300, 900);
    applyCmd(m, { k: 'in', x: 1, y: 0 }, [], true);
    secs(1, () => stepMouse(m, house));
    expect(m.x - 300).toBeCloseTo(RUN, 0);
    applyCmd(m, { k: 'in', x: -0.5, y: 0 }, [], true);
    secs(1, () => stepMouse(m, house));
    expect(m.x - 300).toBeCloseTo(RUN / 2, 0);
  });
  it('is no faster on the diagonal, whatever is sent', () => {
    const m = newMouse(0, 0);
    applyCmd(m, { k: 'in', x: 1, y: 1 }, [], true);
    expect(Math.hypot(m.ix, m.iy)).toBeCloseTo(1);
  });
  it('is stopped by the furniture', () => {
    const m = newMouse(780, 700);
    applyCmd(m, { k: 'in', x: 0, y: -1 }, [], true);
    secs(2, () => stepMouse(m, house));
    expect(m.y).toBeCloseTo(600 + 13, 0);
  });
});

describe('taking hold', () => {
  const stool = newItem({ kind: 'stool', x: 500, y: 800 });
  it('needs it to be near, and to be loose', () => {
    const at = (d: number): number => applyCmd(newMouse(500 + ITEMS.stool.r + d, 800), { k: 'grab', i: 0 }, [stool], true);
    expect(at(10)).toBe(DID_GRAB);
    expect(at(GRAB_REACH + GRAB_SLACK - 1)).toBe(DID_GRAB);
    expect(at(GRAB_REACH + GRAB_SLACK + 1)).toBe(0);
    expect(applyCmd(newMouse(500, 850), { k: 'grab', i: 0 }, [{ ...stool, slot: 0 }], true)).toBe(0);
    expect(applyCmd(newMouse(500, 850), { k: 'grab', i: 0 }, [stool], false)).toBe(0);
    expect(applyCmd(newMouse(500, 850), { k: 'grab', i: 5 }, [stool], true)).toBe(0);
  });
  it('holds one thing at a time, and lets go', () => {
    const m = newMouse(500, 850);
    applyCmd(m, { k: 'grab', i: 0 }, [stool, stool], true);
    expect(applyCmd(m, { k: 'grab', i: 1 }, [stool, stool], true)).toBe(0);
    expect(applyCmd(m, { k: 'drop' }, [stool], true)).toBe(DID_DROP);
    expect(m.hold).toBe(-1);
  });
  it('picks the nearest thing to hand', () => {
    const far = newItem({ kind: 'cushion', x: 600, y: 800 });
    expect(toHand({ x: 530, y: 850 }, [far, stool])).toBe(1);
    expect(toHand({ x: 900, y: 850 }, [far, stool])).toBe(-1);
  });
});

describe('carrying', () => {
  const go = (n: number, sx = n): number => {
    const it = newItem({ kind: 'crate', x: 300, y: 800 });
    secs(2, () => stepItem(it, sx, 0, n, 3, house));
    return (it.x - 300) / 2;
  };
  it('drags with too few, and lifts with enough', () => {
    expect(go(1)).toBeLessThan(DRAG);
    expect(go(3)).toBeGreaterThan(DRAG * 1.5);
    expect(go(3)).toBeLessThan(CARRY);
  });
  it('goes nowhere when they pull against each other', () => {
    expect(go(4, 0)).toBe(0);
  });
  it('never needs the whole of a small crew', () => {
    expect(needOf('crate', 3)).toBe(2);
    expect(needOf('crate', 1)).toBe(1);
    expect(needOf('crate', 16)).toBe(3);
  });
  it('knows its own outline, and one that is full', () => {
    const it = newItem({ kind: 'stool', x: 410, y: 180 });
    expect(slotFor(it, house, [0, 0, 0])).toBe(0);
    expect(slotFor(it, house, [1, 0, 0])).toBe(-1);
    expect(slotFor({ ...it, kind: 'mat' }, house, [0, 0, 0])).toBe(-1);
  });
});

describe('the vacuum', () => {
  const pantry = houseOf(3, false);
  it('bowls a mouse over once, makes it let go, then leaves it be', () => {
    const v = vacAt(pantry, 600)!;
    const m = newMouse(v.x + 20, v.y);
    m.hold = 2;
    expect(vacuum(m, pantry, 600)).toBe(DID_BONK);
    expect(m.hold).toBe(-1);
    expect(vacuum(m, pantry, 601)).toBe(0);
    secs((STUN_MS + 2 * TICK_MS) / 1000, () => stepMouse(m, pantry));
    expect(m.stun).toBe(0);
    expect(m.safe).toBeGreaterThan(0);
  });
  it('is not in every house', () => expect(vacAt(house, 5)).toBeNull());
});

describe('the light and the clock', () => {
  it('warns, then is on, then off', () => {
    expect([-1, 0, WARN_MS - 1, WARN_MS, WARN_MS + LIGHT_MS - 1, WARN_MS + LIGHT_MS].map(lightAt)).toEqual(['off', 'warn', 'warn', 'on', 'on', 'off']);
  });
  it('forgives the first moment', () => {
    expect(caughtAt(WARN_MS + LIGHT_GRACE_MS - 1)).toBe(false);
    expect(caughtAt(WARN_MS + LIGHT_GRACE_MS)).toBe(true);
  });
  it('strikes at the end of every round of the clock', () => {
    const h = houseOf(4, false);
    expect(chimeAt(h, CHIME_EVERY_MS - CHIME_MS - 1).on).toBe(false);
    expect(chimeAt(h, CHIME_EVERY_MS - CHIME_MS).on).toBe(true);
    expect(chimeAt(h, CHIME_EVERY_MS).on).toBe(false);
    expect(chimeAt(house, CHIME_EVERY_MS - 1).on).toBe(false);
  });
  it('gives a moment for the signal a few seconds long', () => {
    const h = houseOf(4, false);
    let good = 0;
    for (let t = 0; t < CHIME_EVERY_MS; t += 100) if (goodMoment(h, t)) good += 100;
    expect(good).toBeGreaterThan(3000);
    expect(good).toBeLessThan(CHIME_MS + 500);
  });
});
