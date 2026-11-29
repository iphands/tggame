import { describe, expect, it } from 'vitest';
import { botName, freeColor, uniqueName } from '../src/shared/names.js';
import { makeRng } from '../src/shared/rng.js';

const table = [
  { id: 'a', name: 'Mo', color: 'red' },
  { id: 'b', name: 'Bo', color: 'blue' },
];

describe('names and colours at a table', () => {
  it('a taken name gets a number, whatever its case', () => {
    expect(uniqueName(table, 'Zed')).toBe('Zed');
    expect(uniqueName(table, 'mo')).toBe('mo 2');
    expect(uniqueName(table, 'mo', 'a')).toBe('mo');
    expect(uniqueName([...table, { id: 'c', name: 'Mo 2' }], 'MO')).toBe('MO 3');
  });

  it('a bot takes a free name, or the fallback when none is left', () => {
    expect(botName(table, ['Mo', 'Bo', 'Zip'], 'Bot', makeRng(1))).toBe('Zip');
    expect(botName(table, ['Mo', 'Bo'], 'Bot', makeRng(1))).toBe('Bot');
  });

  it('colours are handed out once each, then go round again', () => {
    expect(freeColor(table, ['red', 'blue', 'green'])).toBe('green');
    expect(freeColor(table, ['red', 'blue'])).toBe('red');
  });
});
