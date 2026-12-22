import { describe, expect, it } from 'vitest';
import { MouseLife, PetLife, blinking } from '../client/src/lively';
import { CAT, DOG } from '../shared/src/constants';
import { ACT_IDLE, ACT_LEAP, ACT_WALK } from '../shared/src/types';

const at = (o: Partial<Parameters<PetLife['frame']>[0]> = {}): Parameters<PetLife['frame']>[0] => ({ x: 0, y: 0, a: 0, up: 0, act: ACT_IDLE, stride: 0, walk: 0, ...o });

describe('a pet', () => {
  it('flies long, lands short, and settles', () => {
    const cat = new PetLife(CAT);
    const seen: number[] = [];
    let now = 1000;
    for (let up = 0; up <= 1; up += 0.04) seen.push(cat.frame(at({ up: Math.min(1, up), act: ACT_LEAP }), (now += 16), 16, null, false).stretch);
    for (let i = 0; i < 12; i++) seen.push(cat.frame(at({ up: 1 }), (now += 16), 16, null, false).stretch);
    expect(Math.max(...seen)).toBeGreaterThan(0.08);
    expect(Math.min(...seen.slice(-12))).toBeLessThan(-0.05);
    for (let i = 0; i < 120; i++) cat.frame(at({ up: 1 }), (now += 16), 16, null, false);
    expect(Math.abs(cat.frame(at({ up: 1 }), now, 16, null, false).stretch)).toBeLessThan(0.005);
  });
  it('turns his ears to a noise, and forgets it', () => {
    const cat = new PetLife(CAT);
    const heard = { x: 0, y: 100, at: 200 };
    let ears = [0, 0];
    for (let now = 200; now < 500; now += 16) ears = cat.frame(at(), now, 16, heard, false).ears;
    expect(ears[0]).toBeGreaterThan(0.2);
    expect(ears[1]).toBeGreaterThan(0.2);
    for (let now = 2200; now < 3300; now += 16) ears = cat.frame(at(), now, 16, heard, false).ears;
    expect(Math.abs(ears[0])).toBeLessThan(0.02);
  });
  it('flops Obie\'s ears out with every step, both the same way out', () => {
    const dog = new PetLife(DOG);
    let most = 0;
    for (let i = 0; i < 120; i++) {
      const [l, r] = dog.frame(at({ act: ACT_WALK, walk: 1, stride: i * 0.12 }), i * 16, 16, null, false).ears;
      most = Math.max(most, l - r);
    }
    expect(most).toBeGreaterThan(0.25);
  });
  it('is not flung about by a long frame', () => {
    const dog = new PetLife(DOG);
    for (let i = 0; i < 40; i++) {
      const o = dog.frame(at({ a: i * 2.5, up: i % 2 ? 0.5 : 0, walk: 1, stride: i }), i * 4000, 4000, { x: 9, y: 9, at: i * 4000 }, true);
      for (const n of [o.stretch, ...o.ears]) expect(Math.abs(n)).toBeLessThanOrEqual(1);
    }
  });
});

describe('a mouse', () => {
  it('hops when it takes hold, and is still again', () => {
    const m = new MouseLife();
    expect(m.frame(true, 32)).toBeLessThan(-0.03);
    for (let i = 0; i < 100; i++) m.frame(true, 16);
    expect(Math.abs(m.frame(true, 16))).toBeLessThan(0.005);
  });
  it('blinks for a moment every few seconds', () => {
    let shut = 0;
    for (let now = 0; now < 60000; now += 10) shut += blinking(now, 4) ? 10 : 0;
    expect(shut).toBeGreaterThan(1200);
    expect(shut).toBeLessThan(4000);
  });
});
