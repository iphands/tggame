import { ZONES } from '../shared/src/layouts';
import { describe, expect, it } from 'vitest';
import { climb, newPlan } from '../shared/src/climb';
import { PHYS, TICK_MS, TOWER_W } from '../shared/src/constants';
import { applyCmd, bitsOf, heightOf, newCat, stepCat } from '../shared/src/sim';
import { build, newDeck, setDeck } from '../shared/src/tower';

/** Three towers with every layout in them once: the floor between two zones is the same in all, so any mix of them is as good. */
const TOWERS = [0, 1, 2].map((n) => build([n, n, n]));

describe.each(TOWERS.map((t, n) => [n, t] as const))('tower %i', (_n, tower) => {
  it('has a way up from every ledge', () => {
    tower.next.forEach((n, i) => expect(n, `ledge ${i} at ${tower.ledges[i].h} (zone ${tower.ledges[i].zone})`).toBeGreaterThanOrEqual(0));
  });
  it('keeps every ledge between the walls, wherever it is, and one box or more in each zone', () => {
    for (const l of tower.ledges) {
      expect(l.x - (l.moves?.dx ?? 0), `at ${l.h}`).toBeGreaterThanOrEqual(0);
      expect(l.x + l.w + (l.moves?.dx ?? 0), `at ${l.h}`).toBeLessThanOrEqual(TOWER_W);
    }
    for (const z of [0, 1, 2]) expect(tower.ledges.some((l) => l.zone === z && l.box !== undefined)).toBe(true);
  });
  it('has something to pick up and something in the way in every zone', () => {
    for (const z of [0, 1, 2]) {
      expect(tower.things.filter((t) => t.zone === z).length).toBeGreaterThan(3);
      expect(tower.parcels.filter((p) => p.h > tower.floors[z] && p.h < (tower.floors[z + 1] ?? Infinity)).length).toBeGreaterThan(3);
    }
  });
  it.each([true, false])('can be climbed from every ledge, whatever is in the way (boxes: %s)', (boxes) => {
    const slow: string[] = [];
    let worst = 0;
    tower.ledges.forEach((l, i) => {
      const d = newDeck(tower, boxes);
      const c = newCat(l.x + l.w / 2 - PHYS.playerW / 2, -l.h);
      c.platIdx = c.last = i;
      const plan = newPlan();
      let t = 0;
      for (; t < 240 * 60 && c.platIdx !== tower.goal; t++) {
        setDeck(d, d.k + 1, TICK_MS);
        applyCmd(d, c, { k: 'in', b: bitsOf(climb(d, c, plan)) }, true);
        stepCat(d, c);
      }
      worst = Math.max(worst, t);
      if (c.platIdx !== tower.goal) slow.push(`from ${i} (${l.h}): stuck at ${Math.round(heightOf(c))}, last ${c.last} (${tower.ledges[c.last].kind} at ${tower.ledges[c.last].h - tower.floors[tower.ledges[c.last].zone]} in zone ${tower.ledges[c.last].zone})`);
      if (i === 0) console.log(`tower ${_n} boxes ${boxes}: ${tower.height} high, ${Math.round(t / 60)} s from the ground`);
    });
    expect(slow).toEqual([]);
  });

  it('never leaves a biscuit as the only way up', () => {
    for (const { name, layouts } of ZONES) layouts.forEach(({ rows }, n) => {
      for (const [h, , , ...tags] of rows) if (tags.includes('biscuit')) expect(rows.filter((r) => r[0] === h).length, `${name} ${n}, ${h} up`).toBeGreaterThan(1);
    });
  });
});
