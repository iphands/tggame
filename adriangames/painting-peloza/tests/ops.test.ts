import { describe, expect, it } from 'vitest';
import { decodeOps, encodeOps, isOp, type Op } from '../shared/src/ops';

const good: Op[] = [
  { kind: 'stroke', tool: 'brush', colour: '#ff6fa5', size: 14, points: [{ x: 10, y: 20 }, { x: 30, y: 40 }] },
  { kind: 'stroke', tool: 'eraser', colour: '#000000', size: 24, points: [{ x: 100, y: 120 }] },
  { kind: 'stencil', stencil: 'french', nail: 'middle', colour: '#ffffff' },
  { kind: 'stencil', stencil: 'butterfly', nail: 'ring', colour: '#b388ff' },
];

describe('ops', () => {
  it('round-trips through storage text', () => {
    expect(decodeOps(encodeOps(good))).toEqual(good);
  });

  it('comes back empty from rubbish', () => {
    expect(decodeOps(null)).toEqual([]);
    expect(decodeOps('')).toEqual([]);
    expect(decodeOps('{not json')).toEqual([]);
    expect(decodeOps('{"kind":"stroke"}')).toEqual([]);
    expect(decodeOps('[]')).toEqual([]);
  });

  it('keeps the good strokes and drops the bad ones', () => {
    const mixed = JSON.stringify([
      good[0],
      { kind: 'stroke', tool: 'brush', colour: 'pink', size: 10, points: [{ x: 1, y: 1 }] },
      { kind: 'stroke', tool: 'laser', colour: '#ff0000', size: 10, points: [{ x: 1, y: 1 }] },
      { kind: 'fill', region: 'wall', colour: '#ff0000' },
      { kind: 'stencil', stencil: 'dragon', nail: 'middle', colour: '#ff0000' },
      { kind: 'stencil', stencil: 'french', nail: '', colour: '#ff0000' },
      good[1],
      good[2],
      good[3],
    ]);
    expect(decodeOps(mixed)).toEqual([good[0], good[1], good[2], good[3]]);
  });

  it('refuses empty strokes and oversized sizes', () => {
    expect(isOp({ kind: 'stroke', tool: 'brush', colour: '#ff0000', size: 10, points: [] })).toBe(false);
    expect(isOp({ kind: 'stroke', tool: 'brush', colour: '#ff0000', size: 9999, points: [{ x: 1, y: 1 }] })).toBe(false);
    expect(isOp({ kind: 'stroke', tool: 'brush', colour: '#ff0000', size: 10, points: [{ x: Number.NaN, y: 1 }] })).toBe(false);
  });
});
