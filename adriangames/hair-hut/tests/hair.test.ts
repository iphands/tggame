import { describe, expect, it } from 'vitest';
import { makeRng } from '@tggame/base/shared/rng';
import { hslToHex, isHex } from '../shared/src/colour';
import { CUSTOMERS, customerById } from '../shared/src/customers';
import { MAX_LEN, MIN_LEN, POINTS, SEG, STYLES, groom, growRoots, type Root } from '../shared/src/groom';
import { Hair, STRANDS, rgbOf } from '../shared/src/hair';
import { HAIR_RADII } from '../shared/src/radii';
import { decodeHair, encodeHair } from '../shared/src/save';

const mia = CUSTOMERS[0];
const head = (style = mia.style, who = mia): Hair => new Hair(who.skull, who.seed, style, rgbOf(who.hairColour));
const total = (hair: Hair): number => hair.len.reduce((a, b) => a + b, 0);
const endOf = (hair: Hair, i: number): [number, number] => {
  const p: [number, number] = [0, 0];
  hair.at(i, hair.len[i], p);
  return p;
};

const rootSkull = { cx: 512, cy: 400, rx: 200, ry: 200 };

/** Independent first-point calculation for the quiff cases below. */
const expectedQuiffRoot = (root: Root, seed: number) => {
  const rng = makeRng(seed ^ 0x51f7);
  rng();
  const r2 = rng();
  const c: [number, number, number] = root.y < -0.5
    ? [0.75, -0.42, root.z > 0 ? 0.25 : -0.4]
    : [root.x * 0.5, 0.9, -0.3];
  const dot = c[0] * root.x + c[1] * root.y + c[2] * root.z;
  const lift = 0.7 * (0.5 + r2);
  const dx = c[0] - dot * root.x + root.x * lift;
  const dy = c[1] - dot * root.y + root.y * lift;
  const dz = c[2] - dot * root.z + root.z * lift;
  const back = (root.front ? 0.14 : 0.075) / (Math.hypot(dx, dy, dz) || 1);
  const unclampedY = root.y - dy * back;
  return {
    x: rootSkull.cx + (root.x - dx * back) * rootSkull.rx,
    y: rootSkull.cy + Math.min(root.y, unclampedY) * rootSkull.ry,
    unclampedY: rootSkull.cy + unclampedY * rootSkull.ry,
    anchorY: rootSkull.cy + root.y * rootSkull.ry,
    dy,
  };
};

describe('a head of hair', () => {
  it('has every root it should, back ones first, and none on the face', () => {
    for (const who of CUSTOMERS) {
      const roots = growRoots(STRANDS, who.seed);
      expect(roots).toHaveLength(STRANDS);
      const front = roots.findIndex((r) => r.front);
      expect(roots.slice(front).every((r) => r.front)).toBe(true);
      expect(roots.some((r) => r.z > 0.3 && Math.abs(r.x) < 0.5 && r.y > -0.4)).toBe(false);
    }
  });

  it('is the same every time for the same customer', () => {
    expect(head().rest).toEqual(head().rest);
  });

  it('never puts a root below its scalp anchor', () => {
    let upward = 0;
    for (const who of CUSTOMERS) {
      const roots = growRoots(STRANDS, who.seed);
      for (const { id } of STYLES) {
        const g = groom(roots, who.skull, id, who.seed);
        for (let i = 0; i < STRANDS; i++) {
          const anchorY = who.skull.cy + roots[i].y * who.skull.ry;
          const rootY = g.rest[i * POINTS * 2 + 1];
          expect(rootY).toBeLessThanOrEqual(anchorY + 0.05);
          if (rootY < anchorY - 0.05) upward++;
        }
      }
    }
    expect(upward).toBeGreaterThan(0);
  });

  it('clamps only downward root displacement for front and back roots', () => {
    const seed = 47;
    const cases = [
      { root: { x: 0, y: -1, z: 0 }, downward: true },
      { root: { x: 0.2, y: 0.5, z: 0 }, downward: false },
    ] as const;
    for (const { root: base, downward } of cases) {
      for (const front of [true, false]) {
        const root: Root = { ...base, front, luck: 0.5, lock: 0, phase: 0 };
        const expected = expectedQuiffRoot(root, seed);
        expect(expected.dy < 0).toBe(downward);
        const g = groom([root], rootSkull, 'quiff', seed);
        expect(g.rest[0]).toBeCloseTo(expected.x, 3);
        expect(g.rest[1]).toBeCloseTo(expected.y, 3);
        if (downward) expect(g.rest[1]).toBeCloseTo(expected.anchorY, 3);
        else {
          expect(expected.unclampedY).toBeLessThan(expected.anchorY);
          expect(g.rest[1]).toBeCloseTo(expected.unclampedY, 3);
        }
      }
    }
  });

  it('gives sound numbers for every style on every customer', () => {
    for (const who of CUSTOMERS) {
      for (const { id } of STYLES) {
        const g = groom(growRoots(STRANDS, who.seed), who.skull, id, who.seed);
        expect(g.rest.every(Number.isFinite), id).toBe(true);
        expect(g.len.every((l) => l >= MIN_LEN && l <= MAX_LEN), id).toBe(true);
      }
    }
  });

  it('keeps every style out of the eyes', () => {
    for (const who of CUSTOMERS) {
      for (const { id } of STYLES) {
        const hair = head(id, who);
        let over = 0;
        const p: [number, number] = [0, 0];
        for (let i = hair.firstFront; i < STRANDS; i++) {
          for (let t = 0; t < hair.len[i]; t += 0.25) {
            hair.at(i, t, p);
            if (Math.abs(p[0] - 512) < 105 && p[1] > 425 && p[1] < 650) { over++; break; }
          }
        }
        expect(over, `${who.name} ${id}`).toBeLessThan(6);
      }
    }
  });

  it('comes to rest, so a still salon costs nothing', () => {
    const hair = head();
    for (let k = 0; k < 40; k++) hair.step((_x, _y, _wet, out) => { out[0] = 6; out[1] = 0; });
    expect(hair.moving).toBe(true);
    let steps = 0;
    while (hair.moving && steps < 600) { hair.step(); steps++; }
    expect(steps).toBeLessThan(400);
  });
});

describe('scissors', () => {
  it('cut each strand where the blade crosses it, to within the blade', () => {
    const hair = head('fringe');
    const before = hair.len.slice();
    const cuts = hair.cut(200, 700, 830, 700);
    expect(cuts).toBeGreaterThan(200);
    for (let i = 0; i < STRANDS; i++) {
      if (hair.len[i] === before[i]) continue;
      const [, y] = endOf(hair, i);
      expect(y).toBeGreaterThan(680);
      expect(y).toBeLessThan(702);
    }
  });

  it('cut only what they touch', () => {
    const hair = head();
    const right = [...hair.len].map((l, i) => [i, l]).filter(([i]) => endOf(hair, i)[0] > 560);
    hair.cut(200, 800, 440, 800);
    for (const [i, l] of right) expect(hair.len[i]).toBe(l);
    expect(hair.cut(20, 60, 60, 60)).toBe(0);
  });

  it('miss nothing on a fast swipe', () => {
    const slow = head(), fast = head();
    for (let x = 200; x < 830; x += 5) slow.cut(x, 700, x + 5, 700);
    fast.cut(200, 700, 830, 700);
    expect(total(fast)).toBeCloseTo(total(slow), 0);
  });

  it('let the ends fall, in their own colour, and then forget them', () => {
    const hair = head();
    hair.col.fill(200);
    const cuts = hair.cut(200, 700, 830, 700);
    expect(hair.offcuts.alive).toBeGreaterThan(Math.min(cuts, 400) * 0.9);
    expect(hair.offcuts.col[0]).toBe(200);
    for (let i = 0; i < 400; i++) hair.step();
    expect(hair.offcuts.alive).toBe(0);
  });

  it('and clippers never leave anybody bald', () => {
    const hair = head();
    for (let y = 100; y < 1100; y += 30) for (let x = 100; x < 950; x += 30) hair.shave(x, y, 40);
    expect(Math.min(...hair.len)).toBeGreaterThanOrEqual(MIN_LEN - 1e-6);
    expect(Math.max(...hair.len)).toBeLessThan(3);
  });

  it('keeps the clippers’ inner cut radius when using the shared outer radius', () => {
    const hair = head();
    const original = hair.cut.bind(hair);
    let inner = 0;
    hair.cut = (ax: number, ay: number, bx: number, by: number, r = 13): number => {
      inner = r;
      return original(ax, ay, bx, by, r);
    };
    hair.shave(500, 700, HAIR_RADII.clippers);
    expect(inner).toBeCloseTo(HAIR_RADII.clippers * 0.45);
  });
});

describe('the other tools', () => {
  it('a brush moves hair the way it goes, and hair never stretches', () => {
    const hair = head();
    const long = (i: number, j: number): number => {
      const k = (i * POINTS + j) * 2;
      return Math.hypot(hair.rest[k] - hair.rest[k - 2], hair.rest[k + 1] - hair.rest[k - 1]);
    };
    const x = hair.rest.slice();
    for (let k = 0; k < 30; k++) hair.brush(330 - k * 3, 700, -6, 0);
    let moved = 0;
    for (let i = 0; i < x.length; i += 2) moved += hair.rest[i] - x[i];
    expect(moved).toBeLessThan(-500);
    for (let i = 0; i < STRANDS; i++) for (let j = 1; j < POINTS; j++) expect(long(i, j)).toBeLessThanOrEqual(SEG + 0.01);
  });

  it('dye colours what it touches and nothing else', () => {
    const hair = head();
    for (let k = 0; k < 30; k++) hair.dye(330, 700, [250, 10, 10]);
    const p: [number, number] = [0, 0];
    let red = 0;
    for (let i = 0; i < STRANDS; i++) {
      for (let j = 0; j < POINTS; j++) {
        if (hair.col[(i * POINTS + j) * 3] <= rgbOf(mia.hairColour)[0]) continue;
        red++;
        hair.at(i, j, p);
        expect(Math.hypot(p[0] - 330, p[1] - 700)).toBeLessThan(47);
      }
    }
    expect(red).toBeGreaterThan(20);
  });

  it('washing then drying ends dry and free of suds', () => {
    const hair = head();
    const all = (each: (x: number, y: number) => void): void => {
      for (let y = 120; y < 1200; y += 40) for (let x = 200; x < 840; x += 40) each(x, y);
    };
    for (let k = 0; k < 4; k++) all((x, y) => hair.shampoo(x, y));
    expect(hair.share('foam')).toBeGreaterThan(0.6);
    for (let k = 0; k < 3; k++) all((x, y) => hair.rinse(x, y));
    expect(hair.share('foam')).toBeLessThan(0.01);
    expect(hair.share('wet')).toBeGreaterThan(0.9);
    for (let k = 0; k < 6; k++) all((x, y) => hair.dry(x, y, 135, 0.03));
    expect(hair.share('wet')).toBeLessThan(0.01);
  });

  it('the tonic grows hair back, up to a limit', () => {
    const hair = head('pixie');
    const before = total(hair);
    for (let k = 0; k < 400; k++) for (const x of [380, 512, 640]) hair.grow(x, 260);
    expect(total(hair)).toBeGreaterThan(before * 2);
    expect(Math.max(...hair.len)).toBeLessThanOrEqual(MAX_LEN);
  });

  it('a style keeps the colour, and undo puts back exactly what was there', () => {
    const hair = head();
    for (let k = 0; k < 9; k++) hair.dye(330, 700, [250, 10, 10]);
    const look = hair.copyLook();
    hair.restyle('bob');
    expect(hair.col).toEqual(look.col);
    hair.cut(200, 500, 830, 500);
    hair.setLook(look);
    expect(hair.copyLook()).toEqual(look);
  });
});

describe('saving', () => {
  it('brings a haircut back as it was, to within a hair', () => {
    const hair = head();
    hair.cut(200, 700, 830, 700);
    for (let k = 0; k < 9; k++) hair.dye(330, 500, [250, 10, 10]);
    const back = head();
    for (let y = 600; y < 1000; y += 40) for (let x = 200; x < 840; x += 40) hair.rinse(x, y);
    expect(decodeHair(encodeHair(hair), back)).toBe(true);
    // A dye line must not creep along the hair.
    expect(back.col).toEqual(hair.col);
    let off = 0;
    for (let k = 0; k < hair.wet.length; k++) off += Math.abs(back.wet[k] - hair.wet[k]) + Math.abs(back.curl[k] - hair.curl[k]) / 32;
    expect(off / hair.wet.length).toBeLessThan(0.02);
    let worst = 0;
    for (let i = 0; i < STRANDS; i++) {
      const [ax, ay] = endOf(back, i);
      const p: [number, number] = [0, 0];
      hair.settle();
      hair.at(i, hair.len[i], p);
      worst = Math.max(worst, Math.hypot(ax - p[0], ay - p[1]));
    }
    expect(worst).toBeLessThan(6);
    // Loading and saving again and again must not let the hair creep.
    expect(encodeHair(back)).toBe(encodeHair((() => { const h = head(); decodeHair(encodeHair(back), h); return h; })()));
  });

  it('is not fooled by rubbish, and leaves the hair alone', () => {
    const hair = head();
    const before = hair.copyLook();
    const good = encodeHair(hair);
    const old = `hh2.${good.slice(4)}`;
    for (const text of [null, '', 'hh3.', 'hh3.%%%', '{"style":"long"}', good.slice(0, -40), old, `hh1.${good.slice(4)}`]) {
      expect(decodeHair(text, hair)).toBe(false);
    }
    expect(hair.copyLook()).toEqual(before);
  });

  it('is small enough to keep three of', () => {
    expect(encodeHair(head()).length).toBeLessThan(130_000);
  });
});

describe('small things', () => {
  it('knows its customers and its colours', () => {
    expect(customerById('lulu').name).toBe('Lulu');
    expect(customerById('nobody')).toBe(CUSTOMERS[0]);
    expect(hslToHex(0, 1, 0.5)).toBe('#ff0000');
    expect(hslToHex(1 / 3, 1, 0.5)).toBe('#00ff00');
    expect(hslToHex(0.7, 0, 1)).toBe('#ffffff');
    expect(isHex('#12ab')).toBe(false);
  });
});
