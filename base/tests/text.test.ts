import { describe, expect, it } from 'vitest';
import { sameWord, sanitizeLine, sanitizeName } from '../src/shared/text.js';

describe('text helpers', () => {
  it('sanitizeName strips symbols and bounds length', () => {
    expect(sanitizeName('  <b>Mo</b>  ')).toBe('bMob');
    expect(sanitizeName('x'.repeat(50))).toHaveLength(16);
    expect(sanitizeName(42)).toBe('');
  });

  it('sanitizeLine flattens whitespace and control characters', () => {
    expect(sanitizeLine('  hairy\n\televphant\u0000 ', 40)).toBe('hairy elevphant');
    expect([...sanitizeLine('é'.repeat(100), 40)]).toHaveLength(40);
    expect(sanitizeLine('   ', 40)).toBe('');
    expect(sanitizeLine(undefined, 40)).toBe('');
  });

  it('sameWord is forgiving about case, articles, plurals and punctuation', () => {
    expect(sameWord('Elephant', 'elephant!')).toBe(true);
    expect(sameWord('hot dog', 'Hotdogs')).toBe(true);
    expect(sameWord('the lighthouse', 'A Lighthouse')).toBe(true);
    expect(sameWord('piñata', 'pinata')).toBe(true);
    expect(sameWord('elephant', 'mammoth')).toBe(false);
    expect(sameWord('is it an elephant', 'elephant')).toBe(false);
    expect(sameWord('', '')).toBe(false);
  });
});
