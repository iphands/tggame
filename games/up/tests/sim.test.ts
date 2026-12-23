import { describe, expect, it } from 'vitest';
import { climb, newPlan } from '../shared/src/climb';
import { PHYS, TICK_MS, TOWER_W } from '../shared/src/constants';
import { DID_AIR_JUMP, DID_JUMP, applyCmd, bitsOf, heightOf, inputOf, newCat, stepCat, type Cat } from '../shared/src/sim';
import { TOWER, build, ledgeX, newDeck, setDeck, type Deck } from '../shared/src/tower';

const IDLE = { left: false, right: false, jump: false };
function go(d: Deck, c: Cat, ticks: number, input = IDLE): number {
  let did = 0;
  for (let i = 0; i < ticks; i++) {
    setDeck(d, d.k + 1, TICK_MS);
    applyCmd(d, c, { k: 'in', b: bitsOf(input) }, true);
    did |= stepCat(d, c);
  }
  return did;
}

describe('a cat', () => {
  it('stands still when nothing is pressed', () => {
    const d = newDeck(TOWER);
    const c = newCat(200);
    go(d, c, 60);
    expect(c).toMatchObject({ x: 200, grounded: true, platIdx: 0 });
    expect(heightOf(c)).toBe(0);
  });
  it('jumps once from the ground and once more in the air, and no more', () => {
    const d = newDeck(build([]));
    const c = newCat(20);
    let top = 0;
    const hold = (n: number, jump: boolean): number => {
      let did = 0;
      for (let i = 0; i < n; i++) {
        did |= go(d, c, 1, { ...IDLE, jump });
        top = Math.max(top, heightOf(c));
      }
      return did;
    };
    expect(hold(20, true) & DID_JUMP).toBeTruthy();
    hold(1, false);
    expect(hold(18, true) & DID_AIR_JUMP).toBeTruthy();
    hold(1, false);
    expect(hold(10, true)).toBe(0);
    expect(top).toBeGreaterThan(255);
    expect(top).toBeLessThan(300);
  });
  it('does not go through the walls', () => {
    const d = newDeck(TOWER);
    const c = newCat(100);
    go(d, c, 120, { ...IDLE, left: true });
    expect(c.x).toBe(0);
    go(d, c, 300, { ...IDLE, right: true });
    expect(c.x).toBe(TOWER_W - PHYS.playerW);
  });
  it('drops through a roof, but not through the ground', () => {
    const d = newDeck(TOWER);
    const l = TOWER.ledges[1];
    const c = newCat(l.x + 40, -l.h);
    c.platIdx = 1;
    applyCmd(d, c, { k: 'drop' }, true);
    go(d, c, 60);
    expect(heightOf(c)).toBe(0);
    applyCmd(d, c, { k: 'drop' }, true);
    go(d, c, 10);
    expect(heightOf(c)).toBe(0);
  });
  it('is taken along by what it stands on', () => {
    const i = TOWER.ledges.findIndex((l) => l.moves);
    const l = TOWER.ledges[i];
    const d = newDeck(TOWER);
    const c = newCat(ledgeX(l, 0) + 40, -l.h);
    c.platIdx = i;
    go(d, c, 75);
    expect(c.platIdx).toBe(i);
    expect(c.x - ledgeX(l, 75)).toBeCloseTo(40, 6);
  });
  it('does not save up a jump held before the start', () => {
    const d = newDeck(TOWER);
    const c = newCat(200);
    applyCmd(d, c, { k: 'in', b: 4 }, false);
    expect(stepCat(d, c)).toBe(0);
  });
  it('says what is held in three bits', () => {
    for (let b = 0; b < 8; b++) expect(bitsOf(inputOf(b))).toBe(b);
  });
});

describe('the tower', () => {
  it('has a way up from every ledge', () => {
    TOWER.next.forEach((n, i) => expect(n, `ledge ${i} at ${TOWER.ledges[i].h}`).toBeGreaterThanOrEqual(0));
  });
  it('keeps every ledge between the walls, wherever it is', () => {
    for (const l of TOWER.ledges) {
      expect(l.x - (l.moves?.dx ?? 0), `at ${l.h}`).toBeGreaterThanOrEqual(0);
      expect(l.x + l.w + (l.moves?.dx ?? 0), `at ${l.h}`).toBeLessThanOrEqual(TOWER_W);
    }
  });
  it.each(TOWER.ledges.map((l, i) => [i, l.h]))('can be climbed from ledge %i, at %i', (i) => {
    const d = newDeck(TOWER);
    const l = TOWER.ledges[i];
    const c = newCat(l.x + l.w / 2 - PHYS.playerW / 2, -l.h);
    c.platIdx = i;
    const plan = newPlan();
    let t = 0;
    for (; t < 90 * 60 && c.platIdx !== TOWER.goal; t++) go(d, c, 1, climb(d, c, plan));
    expect(c.platIdx, `stuck at ${heightOf(c)} after ${t} ticks`).toBe(TOWER.goal);
  });
});
