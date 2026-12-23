import { describe, expect, it } from 'vitest';
import { createJolt, createMotes, createSteps } from '../src/client/gl/motes';
import { groundSharp } from '../src/client/gl/picture';

describe('motes', () => {
  it('never holds more than it is allowed', () => {
    const m = createMotes(10);
    m.burst(0, 0, 50, 100, {});
    expect(m.n()).toBe(10);
    m.add(0, 0, {});
    expect(m.n()).toBe(10);
  });

  it('lets go of each when its time is up, and uses it again', () => {
    const m = createMotes(4);
    m.add(1, 0, { life: 50 });
    m.add(2, 0, { life: 500 });
    m.step(55);
    expect(m.n()).toBe(1);
    expect(m.all[0].x).toBe(2);
    m.add(3, 0, { life: 500 });
    expect(m.n()).toBe(2);
    expect(m.all.length).toBe(2);
    expect(m.all[1].t).toBe(0);
  });

  it('moves by its speed, falls, and does not leap over a long frame', () => {
    const m = createMotes();
    m.add(0, 0, { vx: 100, fall: 100, life: 5000 });
    m.step(50);
    expect(m.all[0].x).toBeCloseTo(5);
    expect(m.all[0].vy).toBeCloseTo(5);
    m.step(4000);
    expect(m.all[0].x).toBeLessThan(12);
  });
});

describe('steps', () => {
  it('says when a body has gone far enough, and not for a jump', () => {
    const s = createSteps();
    expect(s.went('a', 0, 0, 10)).toBe(0);
    expect(s.went('a', 6, 0, 10)).toBe(0);
    expect(s.went('a', 12, 0, 10)).toBe(12);
    expect(s.went('a', 500, 0, 10)).toBe(0);
    expect(s.walked('a')).toBe(12);
  });
});

describe('jolt', () => {
  it('dies out, and a small one never cuts a big one short', () => {
    const j = createJolt(() => false);
    j.hit(0, 10, 200);
    j.hit(20, 1, 1000);
    expect(Math.hypot(j.at(30).x, j.at(30).y)).toBeGreaterThan(1.5);
    expect(j.at(201)).toEqual({ x: 0, y: 0 });
  });

  it('is still for those who asked for less motion', () => {
    const j = createJolt(() => true);
    j.hit(0, 10);
    expect(j.at(20)).toEqual({ x: 0, y: 0 });
  });
});

describe('groundSharp', () => {
  it('steps up to what is wanted and never past the longest texture', () => {
    expect(groundSharp(0.6, 1000, 2560)).toBe(0.75);
    expect(groundSharp(3, 2000, 2560)).toBeCloseTo(1.28);
  });
});
