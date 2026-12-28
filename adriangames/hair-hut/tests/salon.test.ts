import { describe, expect, it } from 'vitest';
import {
  CUSTOMERS,
  STRAND_COUNT,
  brushHair,
  chooseGuide,
  cutHair,
  decodeHair,
  dryHair,
  dyeHair,
  encodeHair,
  hslToHex,
  initialHair,
  washHair,
} from '../shared/src/salon';

const customer = CUSTOMERS[0];

describe('Hair Hut salon rules', () => {
  it('creates a complete hair state for each customer', () => {
    for (const person of CUSTOMERS) {
      const hair = initialHair(person);
      expect(hair.strands).toHaveLength(STRAND_COUNT);
      expect(hair.colour).toBe(person.hairColour);
      expect(hair.style).toBe(person.style);
      expect(hair.wet).toBe(false);
      expect(hair.guide).toBeNull();
    }
  });

  it('trims the lock under the finger and a little of its neighbours', () => {
    const before = initialHair(customer);
    const after = cutHair(before, 7, 0.1);
    expect(after.strands[7]).toBeLessThan(before.strands[7]);
    expect(after.strands[6]).toBeLessThan(before.strands[6]);
    expect(after.strands[12]).toBe(before.strands[12]);
    expect(after.brushed).toBe(false);
  });

  it('never cuts below the short-hair floor or raises a length', () => {
    const before = initialHair(customer);
    const after = cutHair(before, 2, 10);
    expect(Math.min(...after.strands)).toBeGreaterThanOrEqual(0.05);
    const untouched = cutHair(before, 2, -1);
    expect(untouched.strands).toEqual(before.strands);
  });

  it('brushes without changing length or colour', () => {
    const before = initialHair(customer);
    const after = brushHair(before);
    expect(after.brushed).toBe(true);
    expect(after.strands).toEqual(before.strands);
    expect(after.colour).toBe(before.colour);
  });

  it('washes and dries at separate stations', () => {
    const before = initialHair(customer);
    const washed = washHair(before);
    expect(washed.wet).toBe(true);
    expect(washed.clean).toBe(true);
    const dried = dryHair(washed);
    expect(dried.wet).toBe(false);
    expect(dried.clean).toBe(true);
  });

  it('dyes valid colours and ignores invalid ones', () => {
    const before = initialHair(customer);
    expect(dyeHair(before, '#ABCDEF').colour).toBe('#abcdef');
    expect(dyeHair(before, 'not-a-colour')).toBe(before);
  });

  it('chooses a guide without cutting the hair', () => {
    const before = initialHair(customer);
    const after = chooseGuide(before, 'pixie');
    expect(after.guide).toBe('pixie');
    expect(after.strands).toEqual(before.strands);
  });

  it('round-trips saved hair and refuses rubbish', () => {
    const before = initialHair(customer);
    expect(decodeHair(encodeHair(before), customer)).toEqual(before);
    expect(decodeHair('{not json', customer)).toEqual(before);
    expect(decodeHair('null', customer)).toEqual(before);
    const bad = decodeHair(JSON.stringify({ style: 'unknown', colour: 'pink', strands: [1] }), customer);
    expect(bad.style).toBe(customer.style);
    expect(bad.colour).toBe(customer.hairColour);
    expect(bad.strands).toEqual(before.strands);
  });

  it('cleans saved numbers and boolean fields', () => {
    const decoded = decodeHair(JSON.stringify({
      style: 'bob',
      colour: '#A1B2C3',
      strands: Array.from({ length: STRAND_COUNT }, () => 99),
      wet: true,
      clean: 'yes',
      brushed: true,
      guide: 'curls',
    }), customer);
    expect(decoded.style).toBe('bob');
    expect(decoded.colour).toBe('#a1b2c3');
    expect(Math.min(...decoded.strands)).toBe(1);
    expect(decoded.wet).toBe(true);
    expect(decoded.clean).toBe(false);
    expect(decoded.brushed).toBe(true);
    expect(decoded.guide).toBe('curls');
  });
});

describe('colour wheel maths', () => {
  it('converts primary colours and greys', () => {
    expect(hslToHex(0, 100, 50)).toBe('#ff0000');
    expect(hslToHex(120, 100, 50)).toBe('#00ff00');
    expect(hslToHex(240, 100, 50)).toBe('#0000ff');
    expect(hslToHex(0, 0, 50)).toBe('#808080');
  });

  it('wraps negative hues and clamps saturation and lightness', () => {
    expect(hslToHex(-120, 100, 50)).toBe('#0000ff');
    expect(hslToHex(0, 200, 50)).toBe('#ff0000');
    expect(hslToHex(0, 100, 200)).toBe('#ffffff');
  });
});
