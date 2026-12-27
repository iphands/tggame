import { seeded } from '@tggame/base/testing/seeded';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../shared/src/scenes';
import { findLook, LOOKS, stepLook } from '../shared/src/looks/catalogue';
import { Flow } from '../shared/src/looks/flow';
import { buildPixelFont, FONT_CHARS, glyphRows } from '../shared/src/looks/pixelFont';
import { nearestTable, PALETTE, SandBox, toPalette } from '../shared/src/looks/pixels';
import { Relief } from '../shared/src/looks/relief';
import { softLimit, stepSpring } from '../shared/src/looks/spring';

describe('the looks', () => {
  it('keeps the Original first, and falls back to it', () => {
    expect(LOOKS[0].id).toBe('classic');
    expect(findLook(null).id).toBe('classic');
    expect(findLook('a look that was dropped').id).toBe('classic');
    expect(findLook('deep').id).toBe('deep');
  });

  it('names every surface in every new look', () => {
    for (const look of LOOKS.slice(1)) {
      for (const s of SCENES) expect(look.scenes[s.id]?.hint, `${look.id} ${s.id}`).toBeTruthy();
    }
  });

  it('steps round both ways', () => {
    expect(stepLook('classic', -1).id).toBe(LOOKS[LOOKS.length - 1].id);
    expect(stepLook(LOOKS[LOOKS.length - 1].id, 1).id).toBe('classic');
  });
});

describe('springs', () => {
  it('settles on its target, however long the frames', () => {
    for (const dt of [1 / 120, 1 / 60, 0.1]) {
      const s = { pos: 0, v: 0 };
      for (let t = 0; t < 6; t += dt) stepSpring(s, 5, 120, 9, dt);
      expect(s.pos).toBeCloseTo(5, 1);
    }
  });

  it('lets a small pull through and holds a big one', () => {
    expect(softLimit(3, 0, 100).x).toBeCloseTo(3, 1);
    expect(Math.hypot(...Object.values(softLimit(900, 900, 100)))).toBeLessThanOrEqual(100);
    expect(softLimit(0, 0, 100)).toEqual({ x: 0, y: 0 });
  });
});

describe('the relief', () => {
  it('dents under a finger, piles up a rim, and forgets', () => {
    const f = new Relief(40, 30);
    f.press(20, 15, 5, -0.8, 0.3);
    expect(f.at(20, 15)).toBeCloseTo(-0.8, 2);
    expect(f.at(26, 15)).toBeGreaterThan(0);
    expect(f.at(2, 2)).toBe(0);
    f.relax(1, 1);
    expect(f.at(20, 15)).toBeCloseTo(-0.4, 2);
  });

  it('leaves no gaps in a fast stroke, and stays in range at the edges', () => {
    const f = new Relief(60, 20);
    f.stroke(-5, 10, 70, 10, 4, -1);
    for (let x = 0; x < 60; x++) expect(f.at(x, 10)).toBeLessThan(-0.5);
    expect(Math.min(...f.data)).toBeGreaterThanOrEqual(-1);
  });
});

describe('the water', () => {
  it('carries light along, fades it, and stays finite under rough handling', () => {
    const f = new Flow(40, 24);
    f.ink(10, 12, 2, 1, 0, 0);
    const middle = (): number => {
      let at = 0;
      let all = 0;
      f.dye[0].forEach((v, i) => {
        at += v * (i % 40);
        all += v;
      });
      return at / all;
    };
    const before = middle();
    for (let i = 0; i < 30; i++) {
      f.push(12, 12, 4, 6, 0);
      f.step(1 / 60, 4);
    }
    expect(middle()).toBeGreaterThan(before + 1);
    for (let i = 0; i < 50; i++) {
      f.push(20, 12, 5, 900, -900);
      f.burst(20, 12, 5, 900);
      f.step(0.05, 4);
    }
    expect([...f.u, ...f.dye[0]].every(Number.isFinite)).toBe(true);
    for (let i = 0; i < 400; i++) f.step(0.1, 1);
    expect(Math.max(...f.dye[0])).toBeLessThan(0.01);
  });
});

describe('falling sand', () => {
  it('falls, piles up, and loses no grain', () => {
    const rng = seeded(4);
    const box = new SandBox(21, 20);
    box.pour(10, 2, 1, 60, 3, rng);
    const poured = box.cells.filter(Boolean).length;
    for (let i = 0; i < 200; i++) box.step(rng);
    expect(box.cells.filter(Boolean).length).toBe(poured);
    expect(box.cells.slice(0, 21 * 10).some(Boolean)).toBe(false);
    box.drain(1, rng);
    expect(box.fill()).toBeLessThan(poured / box.cells.length);
  });
});

describe('the palette', () => {
  it('leaves its own colours alone and brings the rest down to them', () => {
    const table = nearestTable(PALETTE);
    const px = new Uint8ClampedArray([255, 255, 255, 255, 250, 200, 80, 10]);
    toPalette(px, 2, table, PALETTE, 0);
    const hex = (i: number): string => `#${[...px.slice(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    expect(hex(0)).toBe('#ffffff');
    expect(PALETTE).toContain(hex(4));
    expect(px[7]).toBe(255);
  });
});

describe('the pixel font', () => {
  it('has square letters, at most seven rows tall', () => {
    for (const ch of FONT_CHARS) {
      const rows = glyphRows(ch);
      expect(new Set(rows.map((r) => r.length)).size, ch).toBe(1);
      expect(rows.length, ch).toBeGreaterThanOrEqual(6);
      expect(rows.length, ch).toBeLessThanOrEqual(7);
    }
  });

  it('can spell every name and hint the Pocket look shows', () => {
    const words = SCENES.map((s) => Object.values(findLook('pocket').scenes[s.id]!).join(' ')).join(' ');
    for (const ch of new Set(words.replace(/\s/g, ''))) expect(FONT_CHARS, ch).toContain(ch);
  });

  it('is a font file with every table a browser asks for', () => {
    const file = buildPixelFont('Soft Pixel');
    const view = new DataView(file.buffer);
    expect(view.getUint32(0)).toBe(0x10000);
    const tags: string[] = [];
    for (let i = 0; i < view.getUint16(4); i++) {
      const at = 12 + i * 16;
      tags.push(String.fromCharCode(...file.slice(at, at + 4)));
      expect(view.getUint32(at + 8) + view.getUint32(at + 12)).toBeLessThanOrEqual(file.length);
    }
    expect(tags).toEqual(['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post']);
  });
});
