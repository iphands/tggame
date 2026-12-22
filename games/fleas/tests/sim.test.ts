import { describe, expect, it } from 'vitest';
import { CAT, DOG, HOP_R, JUMP_MS, JUMP_R, LICK_MS, PETS, TICK_MS, YARD_W } from '../shared/src/constants';
import {
  ACT_GROOM, DID_GROOM, DID_JUMP, GRASS, aimJump, applyFleaCmd, applyPetCmd, crawls, dirIn, drinks, fleaAt, frameOf, grips, groomSpot, keepIn, newFlea, newPet, patchAt, patchMid,
  patchOnFur, stepFlea, stepPet, toFrame, toWorld, type Pet,
} from '../shared/src/sim';

const YARD = { hoseX: 0, hoseY: 0, tapReady: true };
const at = (kind: 0 | 1, x: number, y: number, a: number): Pet => ({ ...newPet(kind), x, y, a });

describe('frames', () => {
  const pets = [at(CAT, 100, -50, 1.1), at(DOG, -200, 80, -2.4)] as const;
  it('go there and back', () => {
    for (const f of [0, 1, 2]) {
      const w = toWorld(f, 30, -20, pets);
      const b = toFrame(f, w.x, w.y, pets);
      expect(b.u).toBeCloseTo(30);
      expect(b.v).toBeCloseTo(-20);
    }
  });
  it('turn a direction the same way as a point', () => {
    const d = dirIn(1, 1, 0, pets);
    const o = toWorld(1, 0, 0, pets);
    const p = toWorld(1, d.x, d.y, pets);
    expect(p.x - o.x).toBeCloseTo(1);
    expect(p.y - o.y).toBeCloseTo(0);
  });
  it('keep a flea on the fur, and every patch has its middle in it', () => {
    const e = keepIn(1, 500, 0);
    expect(e.u).toBeCloseTo(PETS[CAT].a);
    for (const kind of [CAT, DOG] as const) for (let i = 0; i < 32; i++) {
      const m = patchMid(kind, i);
      expect(patchAt(kind, m.u, m.v)).toBe(i);
    }
    expect(patchOnFur(CAT, 0)).toBe(false);
    expect(patchOnFur(CAT, patchAt(CAT, 0, 0))).toBe(true);
  });
});

describe('an animal', () => {
  it('turns toward the stick and walks the way it faces, and stays in the yard', () => {
    const p = at(CAT, 0, 0, 0);
    applyPetCmd(p, { k: 'in', x: 0, y: 1, f: 0 }, YARD, true);
    for (let i = 0; i < 60; i++) stepPet(p);
    expect(p.a).toBeCloseTo(Math.PI / 2, 1);
    expect(p.y).toBeGreaterThan(80);
    applyPetCmd(p, { k: 'in', x: 1, y: 0, f: 0 }, YARD, true);
    for (let i = 0; i < 900; i++) stepPet(p);
    expect(p.x).toBeCloseTo(YARD_W / 2 - PETS[CAT].b, 0);
  });
  it('stands still while it licks, and the lick lands when it is done', () => {
    const p = at(CAT, 0, 0, 0);
    p.ix = 1;
    applyPetCmd(p, { k: 'groom', x: 10, y: 5 }, YARD, true);
    expect(p.act).toBe(ACT_GROOM);
    let n = 0;
    while (!(stepPet(p) & DID_GROOM)) n++;
    expect((n + 1) * TICK_MS).toBeCloseTo(LICK_MS, -2);
    expect(Math.abs(p.x)).toBeLessThan(1);
    // and not again at once
    expect(applyPetCmd(p, { k: 'groom', x: 0, y: 0 }, YARD, true)).toBe(0);
  });
  it('reaches only a friend who is near', () => {
    const cat = at(CAT, -150, 0, 0);
    expect(groomSpot(cat, CAT, [cat, at(DOG, 0, 0, Math.PI / 2)])).toBeTruthy();
    expect(groomSpot(cat, CAT, [cat, at(DOG, 300, 0, Math.PI / 2)])).toBeNull();
  });
  it('turns the tap only if it is the cat, and carries the hose only if it is the dog', () => {
    expect(applyPetCmd(at(DOG, -330, -300, 0), { k: 'tap' }, YARD, true)).toBe(0);
    expect(applyPetCmd(at(CAT, -330, -300, 0), { k: 'tap' }, YARD, true)).not.toBe(0);
    expect(applyPetCmd(at(CAT, -330, -300, 0), { k: 'tap' }, { ...YARD, tapReady: false }, true)).toBe(0);
    expect(applyPetCmd(at(CAT, 0, 0, 0), { k: 'hose' }, YARD, true)).toBe(0);
    const dog = at(DOG, 0, 0, 0);
    applyPetCmd(dog, { k: 'hose' }, YARD, true);
    expect(dog.carry).toBe(true);
    applyPetCmd(dog, { k: 'hose' }, YARD, true);
    expect(dog.carry).toBe(false);
  });
});

describe('a flea', () => {
  it('drinks, crawls or holds on: one at a time', () => {
    const b = newFlea(1, 0, 0);
    expect(grips(b)).toBe(true);
    b.ix = 1;
    expect([crawls(b), grips(b)]).toEqual([true, false]);
    b.sip = true;
    expect([drinks(b), crawls(b), grips(b)]).toEqual([true, false, false]);
  });
  it('lets go of a stick meant for another frame', () => {
    const b = newFlea(1, 0, 0);
    applyFleaCmd(b, { k: 'in', x: 1, y: 0, f: 0 }, true);
    stepFlea(b);
    expect(b.u).toBe(0);
    expect(grips(b)).toBe(true);
  });
  it('jumps to where it says, and is there when it lands, wherever the animal has gone', () => {
    const b = newFlea(GRASS, 100, 0);
    expect(applyFleaCmd(b, { k: 'jump', x: 20, y: 10, f: 1 }, true) & DID_JUMP).toBeTruthy();
    for (let i = 0; i < Math.round(JUMP_MS / TICK_MS) + 1; i++) stepFlea(b);
    expect(b.air).toBeNull();
    const pets = [at(CAT, 400, 300, 2), at(DOG, 0, 0, 0)] as const;
    expect(fleaAt(b, pets)).toMatchObject(toWorld(1, 20, 10, pets));
    // and not again at once
    expect(applyFleaCmd(b, { k: 'jump', x: 0, y: 0, f: 0 }, true)).toBe(0);
  });
  it('hops no further than a hop along the same back', () => {
    const b = newFlea(2, -100, 0);
    applyFleaCmd(b, { k: 'jump', x: 100, y: 0, f: 2 }, true);
    expect(b.u).toBeCloseTo(-100 + HOP_R);
  });
});

describe('aiming a jump', () => {
  const cat = at(CAT, 0, 0, 0);
  it('takes the other animal when it is that way and in reach', () => {
    const pets = [cat, at(DOG, 0, 170, 0)] as const;
    expect(aimJump(newFlea(1, 0, 30), 0, 1, pets).f).toBe(frameOf(DOG));
    expect(aimJump(newFlea(1, 0, 30), 0, 0, pets).f).toBe(frameOf(DOG));
    // not when the stick points along the back
    expect(aimJump(newFlea(1, -40, 0), 1, 0, pets).f).toBe(1);
    // left alone on the grass, it goes for the nearer of them
    const far = aimJump(newFlea(GRASS, pets[1].x, pets[1].y + 330), 0, 0, pets);
    expect(far.f).toBe(GRASS);
    expect(far.v).toBeLessThan(pets[1].y + 250);
  });
  it('goes out onto the grass off the edge', () => {
    const pets = [cat, at(DOG, 0, 500, 0)] as const;
    expect(aimJump(newFlea(1, 0, -45), 0, -1, pets).f).toBe(GRASS);
  });
  it('never aims further than a jump goes', () => {
    for (let i = 0; i < 200; i++) {
      const pets = [cat, at(DOG, 60 + i * 2, 100 + i, i * 0.1)] as const;
      const b = newFlea(GRASS, 200 - i, 150);
      const to = aimJump(b, Math.cos(i), Math.sin(i), pets);
      const w = toWorld(to.f, to.u, to.v, pets);
      expect(Math.hypot(w.x - b.u, w.y - b.v)).toBeLessThanOrEqual(JUMP_R + 0.01);
    }
  });
});
