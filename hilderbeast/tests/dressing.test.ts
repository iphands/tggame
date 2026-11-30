import { describe, expect, it } from 'vitest';
import { dressingOf, matOf } from '../client/src/dressing';
import { T_WALL } from '../shared/src/map';
import { MAP, MAPS } from '../shared/src/maps';

describe('how a map is dressed', () => {
  const all = [...MAPS, MAP];

  it('lays every floor square with something, and no wall square', () => {
    for (const map of all) {
      const d = dressingOf(map);
      map.kind.forEach((kind, i) => {
        expect(d.mat[i] === null, `${map.name} square ${i}`).toBe(kind === T_WALL);
        expect(d.fcol[i] === null).toBe(kind === T_WALL);
      });
    }
  });

  it('stands every piece of wall up, in its own row', () => {
    for (const map of all) {
      const d = dressingOf(map);
      expect(d.rows.length).toBe(map.lines);
      for (let r = 0; r < map.lines; r++) {
        const pieces = map.walls.slice(r * map.cols, (r + 1) * map.cols).flat();
        expect(d.rows[r].caps).toEqual(pieces);
        // a face is the south side of one of the row's pieces, and never wider than it
        for (const [a, b, foot] of d.rows[r].faces) expect(pieces.some((p) => p[3] === foot && p[0] <= a && p[2] >= b && b > a)).toBe(true);
      }
    }
  });

  it('puts rugs only on carpet, clear of the walls', () => {
    for (const map of all) {
      const d = dressingOf(map);
      d.rug.forEach((on, i) => {
        if (!on) return;
        expect(d.mat[i]).toBe('carpet');
        for (const j of [i - 1, i + 1, i - map.cols, i + map.cols]) expect(map.solid[j]).toBe(0);
      });
    }
  });

  it('puts windows only in walls, with floor to light on the far side', () => {
    for (const map of all) {
      for (const w of dressingOf(map).windows) {
        const c = Math.floor(w.x / 40);
        const r = Math.floor(w.y / 40);
        expect(map.solid[r * map.cols + c]).toBe(1);
        const lit = w.dir === 'n' ? (r + 1) * map.cols + c : r * map.cols + c + 1;
        expect(map.solid[lit]).toBe(0);
      }
    }
    expect(dressingOf(MAPS[0]).windows.length).toBeGreaterThan(0);
    for (const m of MAPS.filter((m) => /hedge|cellars/i.test(m.name))) expect(dressingOf(m).windows.length).toBe(0);
  });

  it('is worked out once for a map', () => {
    expect(dressingOf(MAP)).toBe(dressingOf(MAP));
  });

  it('knows a kitchen from a parlour from a lawn', () => {
    expect(matOf('The Old House', 'Kitchen', 0)).toBe('checker');
    expect(matOf('The Old House', 'Parlour', 5)).toBe('carpet');
    expect(matOf('The Hedge Maze', 'Rose Bed', 2)).toBe('grass');
  });
});
