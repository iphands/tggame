import { describe, expect, it } from 'vitest';
import { HOUSE_H, HOUSE_W, ITEMS, MAX_PLAYERS, MOUSE_R, PET_CLEAR } from '../shared/src/constants';
import { NIGHTS, houseOf, type House } from '../shared/src/houses';
import { cagesOf, clear, heading } from '../shared/src/nav';
import { vacAt } from '../shared/src/sim';

/** Follow the way from one place to another, as a walker does; how near it gets. */
function walk(house: House, from: { x: number; y: number }, to: { x: number; y: number }, r: number): number {
  let { x, y } = from;
  for (let i = 0; i < 900 && Math.hypot(to.x - x, to.y - y) > 4; i++) {
    const p = heading(house, x, y, to, r);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < 0.01) break;
    const k = Math.min(1, 8 / d);
    x += (p.x - x) * k;
    y += (p.y - y) * k;
  }
  return Math.hypot(to.x - x, to.y - y);
}

const every = [...Array(NIGHTS)].flatMap((_, i) => [false, true].map((big) => ({ no: i + 1, big, name: `${houseOf(i + 1, big).title}${big ? ' (big crew)' : ''}` })));

describe.each(every)('$name', ({ no, big }) => {
  const house = houseOf(no, big);
  it('has something for every outline, and nothing left over that is wanted', () => {
    for (const s of house.slots) {
      const want = house.slots.filter((o) => o.takes === s.takes).reduce((n, o) => n + o.n, 0);
      expect(house.items.filter((i) => i.kind === s.takes).length, s.id).toBeGreaterThanOrEqual(want);
    }
  });
  it('lets everything be carried to its outline', () => {
    for (const it of house.items) {
      const r = ITEMS[it.kind].r;
      expect(clear(house, it.x, it.y, r), `${it.kind} starts in the clear`).toBe(true);
      for (const s of house.slots) if (s.takes === it.kind) expect(walk(house, it, s, r), `${it.kind} to ${s.id}`).toBeLessThan(28);
    }
  });
  it('lets a mouse reach all of it, and the cheese', () => {
    const goals = [...house.items, ...house.pads, ...house.cheese.map(([x, y]) => ({ x, y }))];
    for (const g of goals) expect(walk(house, house.hole, g, MOUSE_R + 1), JSON.stringify(g)).toBeLessThan(40);
  });
  it('has a plan the two can walk, that refers only to what is there and ends in the bed', () => {
    const ids = house.slots.map((s) => s.id);
    const raised = house.plans.flat().flatMap((b) => (b.do === 'set' ? [b.flag] : []));
    house.plans.forEach((plan, k) => {
      let at = house.start[k as 0 | 1];
      for (const b of plan) {
        if (b.do === 'go') {
          expect(walk(house, at, b, PET_CLEAR), JSON.stringify(b)).toBeLessThan(8);
          at = b;
        }
        if (b.do === 'down') at = b;
        if (b.do === 'slot') expect(ids).toContain(b.slot);
        if (b.do === 'nudge' && b.slot) expect(ids).toContain(b.slot);
        if (b.do === 'pad') expect(house.pads[b.pad]).toBeTruthy();
        if (b.do === 'wait') expect(raised).toContain(b.flag);
      }
    });
    expect(house.plans[1].at(-1)).toEqual({ do: 'give' });
  });
  it('has a cage for everybody, that a friend can get to', () => {
    const cages = cagesOf(house);
    expect(cages.length).toBe(MAX_PLAYERS);
    for (const c of cages) expect(walk(house, house.bed, c, MOUSE_R + 1), JSON.stringify(c)).toBeLessThan(20);
    expect(Math.max(...cages.map((c) => Math.hypot(c.x - house.hole.x, c.y - house.hole.y)))).toBeLessThan(330);
  });
  it('keeps the vacuum on the floor', () => {
    if (!house.vac) return;
    for (let t = 0; t < 4000; t += 10) {
      const v = vacAt(house, t)!;
      expect(v.x > 34 && v.y > 34 && v.x < HOUSE_W - 34 && v.y < HOUSE_H - 34 && clear(house, v.x, v.y, 30), `${v.x},${v.y}`).toBe(true);
    }
  });
});
