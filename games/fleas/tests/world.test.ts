import { describe, expect, it } from 'vitest';
import { CAT, DOG, HOLD_CAP_MS, JUMP_R, LICK_MS, NUZZLE_MS, PATCH_MS, REEL, ROUND_MS, SCRATCH_MS, SPRAY_MS, SPUTTER_MS, TAP, TAP_MS, TICK_MS } from '../shared/src/constants';
import { GRASS, patchAt } from '../shared/src/sim';
import { put, stand, steps, yard } from './helpers';

const CATF = 1;
const DOGF = 2;
/** The cat beside the dog, its nose at the dog's middle; and the other way about. */
const catAtDog = (w: ReturnType<typeof yard>['w']): void => {
  stand(w, DOG, 0, 0, 0);
  stand(w, CAT, 0, 150, -Math.PI / 2);
};
const dogAtCat = (w: ReturnType<typeof yard>['w']): void => {
  stand(w, CAT, 0, 0, 0);
  stand(w, DOG, 0, 155, -Math.PI / 2);
};

describe('drinking', () => {
  it('scores, itches, and runs a patch dry', () => {
    const { w, stats, tick } = yard();
    const b = put(w, 'f', CATF, 0, 5);
    w.command('f', { k: 'sip', on: true }, true);
    steps(w, tick, 1000);
    expect(b.sips).toBeCloseTo(10, 0);
    expect(w.itch).toBeCloseTo(b.sips);
    steps(w, tick, PATCH_MS);
    const was = b.sips;
    expect(w.fur[CAT][patchAt(CAT, 0, 5)]).toBe(0);
    steps(w, tick, 1000);
    expect(b.sips).toBe(was);
    expect(stats.get('f')!.sips).toBeCloseTo(b.sips);
  });
  it('is not to be had from grass', () => {
    const { w, tick } = yard();
    const b = put(w, 'f', GRASS, 300, 300);
    b.sip = true;
    steps(w, tick, 1000);
    expect(b.sips).toBe(0);
  });
});

describe('a lick', () => {
  it('takes every flea in its patch, holding on or not, and none outside it', () => {
    const { w, stats, tick } = yard(['hold', 'drink', 'far']);
    catAtDog(w);
    put(w, 'hold', DOGF, 5, 0);
    put(w, 'drink', DOGF, -5, 5).sip = true;
    put(w, 'far', DOGF, 60, 0);
    w.command('cat', { k: 'groom', x: 0, y: 0 }, true);
    steps(w, tick, LICK_MS + 2 * TICK_MS);
    expect([w.bug('hold')!.on, w.bug('drink')!.on, w.bug('far')!.on]).toEqual([GRASS, GRASS, DOGF]);
    expect(stats.get('cat')!.picked).toBe(2);
    expect(stats.get('hold')!.knocked).toBe(1);
  });
  it('misses a friend who has walked off', () => {
    const { w, tick } = yard();
    catAtDog(w);
    put(w, 'f', DOGF, 0, 0);
    w.command('cat', { k: 'groom', x: 0, y: 0 }, true);
    stand(w, DOG, 0, -300, 0);
    steps(w, tick, LICK_MS + 100);
    expect(w.bug('f')!.on).toBe(DOGF);
  });
});

describe('a nuzzle', () => {
  it('takes those who drink or crawl, over a wide patch, and not those who hold on', () => {
    const { w, tick } = yard(['hold', 'drink', 'crawl']);
    dogAtCat(w);
    put(w, 'hold', CATF, 0, 0);
    put(w, 'drink', CATF, 50, 0).sip = true;
    put(w, 'crawl', CATF, -30, 0).ix = 0.01;
    w.command('dog', { k: 'groom', x: 0, y: 0 }, true);
    steps(w, tick, NUZZLE_MS + 2 * TICK_MS);
    expect([w.bug('hold')!.on, w.bug('drink')!.on, w.bug('crawl')!.on]).toEqual([CATF, GRASS, GRASS]);
  });
});

describe('a scratch', () => {
  it('reaches the neck and never the back', () => {
    const { w, tick } = yard(['neck', 'back']);
    put(w, 'neck', CATF, 60, 0).sip = true;
    put(w, 'back', CATF, -20, 0).sip = true;
    w.command('cat', { k: 'scratch' }, true);
    steps(w, tick, SCRATCH_MS + 2 * TICK_MS);
    expect([w.bug('neck')!.on, w.bug('back')!.on]).toEqual([GRASS, CATF]);
  });
});

describe('the hose', () => {
  it('soaks both when the dog has brought it and the cat has turned the tap', () => {
    const { w, tick } = yard(['a', 'b', 'jumper']);
    put(w, 'a', CATF, 0, 0);
    put(w, 'b', DOGF, 0, 0);
    put(w, 'jumper', CATF, 0, -40);
    stand(w, DOG, REEL.x, REEL.y, 0);
    w.command('dog', { k: 'hose' }, true);
    expect(w.pets[DOG].carry).toBe(true);
    stand(w, DOG, TAP.x + 60, TAP.y + 120, 0);
    steps(w, tick, TICK_MS);
    w.command('dog', { k: 'hose' }, true);
    stand(w, CAT, TAP.x, TAP.y + 60, -Math.PI / 2);
    // the tank is still filling
    w.command('cat', { k: 'tap' }, true);
    expect(w.pets[CAT].act).toBe(0);
    w.tapMs = 0;
    w.command('cat', { k: 'tap' }, true);
    steps(w, tick, TAP_MS + 2 * TICK_MS);
    expect(w.waterMs).toBeGreaterThanOrEqual(0);
    stand(w, CAT, w.hose.x, w.hose.y, 0);
    steps(w, tick, SPUTTER_MS / 2);
    w.command('jumper', { k: 'jump', f: GRASS, x: w.hose.x, y: w.hose.y - 180 }, true);
    steps(w, tick, SPUTTER_MS / 2);
    expect([w.bug('a')!.knocked, w.bug('b')!.knocked]).toEqual([true, true]);
    expect(w.bug('jumper')!.knocked).toBe(false);
    // and then it winds itself back
    steps(w, tick, SPRAY_MS + 100);
    expect(w.hose).toEqual({ x: REEL.x, y: REEL.y });
    expect(w.tapReady).toBe(false);
  });
});

describe('judged by what the flea saw', () => {
  const lick = () => {
    const y = yard();
    catAtDog(y.w);
    put(y.w, 'f', DOGF, 25, 0);
    y.w.remote = () => true;
    y.w.command('cat', { k: 'groom', x: 0, y: 0 }, true);
    steps(y.w, y.tick, LICK_MS - TICK_MS * 0.5);
    return y;
  };
  it('a flea who crawls out before its own screen shows the lick land is safe', () => {
    const { w, tick } = lick();
    expect(w.bug('f')!.on).toBe(DOGF);
    const landed = tick.n;
    w.command('f', { k: 'in', x: 1, y: 0, f: DOGF }, true, landed - 20);
    steps(w, tick, 200);
    w.command('f', { k: 'in', x: 1, y: 0, f: DOGF }, true, landed + 1);
    steps(w, tick, 200);
    expect(w.bug('f')!.on).toBe(DOGF);
  });
  it('one who has seen it land under it is taken then', () => {
    const { w, tick } = lick();
    w.command('f', { k: 'in', x: 0, y: 0, f: DOGF }, true, tick.n + 1);
    steps(w, tick, 2 * TICK_MS);
    expect(w.bug('f')!.on).toBe(GRASS);
  });
  it('and one who says nothing is taken when the wait runs out', () => {
    const { w, tick } = lick();
    steps(w, tick, HOLD_CAP_MS - 50);
    expect(w.bug('f')!.on).toBe(DOGF);
    steps(w, tick, 100);
    expect(w.bug('f')!.on).toBe(GRASS);
  });
});

describe('a jump to an animal', () => {
  it('lands though the animal has moved a little since it was aimed', () => {
    const { w } = yard();
    stand(w, CAT, 0, 0, 0);
    put(w, 'f', GRASS, 0, JUMP_R + 100);
    w.command('f', { k: 'jump', f: CATF, x: 0, y: 0 }, true);
    expect(w.bug('f')!.on).toBe(CATF);
  });
  it('and falls short on the grass from across the yard', () => {
    const { w } = yard();
    stand(w, CAT, -400, 0, 0);
    put(w, 'f', GRASS, 400, 0);
    w.command('f', { k: 'jump', f: CATF, x: 0, y: 0 }, true);
    expect(w.bug('f')!.on).toBe(GRASS);
    expect(w.bug('f')!.u).toBeCloseTo(400 - JUMP_R);
  });
});

describe('the end', () => {
  it('is bath time, or too much itch', () => {
    const a = yard();
    a.w.playMs = ROUND_MS;
    expect(a.w.over).toBe('bath');
    a.w.itch = a.w.cap;
    expect(a.w.over).toBe('itch');
  });
});
