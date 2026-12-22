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

  it('sameWord takes a plural for its singular, and the other way round', () => {
    const pairs = [
      ['cat', 'cats'], ['cherry', 'cherries'], ['cookie', 'cookies'], ['pie', 'pies'], ['box', 'boxes'], ['fox', 'foxes'], ['witch', 'witches'],
      ['toothbrush', 'toothbrushes'], ['bus', 'buses'], ['glass', 'glasses'], ['dress', 'dresses'], ['octopus', 'octopuses'], ['octopus', 'octopi'],
      ['potato', 'potatoes'], ['taco', 'tacos'], ['shoe', 'shoes'], ['horse', 'horses'], ['house', 'houses'], ['eye', 'eyes'], ['axe', 'axes'], ['ant', 'ants'], ['arm', 'an arm'],
      ['foot', 'feet'], ['tooth', 'teeth'], ['mouse', 'mice'], ['goose', 'geese'], ['snowman', 'snowmen'], ['leaf', 'leaves'], ['knife', 'knives'],
      ['wolf', 'wolves'], ['scarf', 'scarves'], ['cactus', 'cacti'],
      ['wisdom tooth', 'wisdom teeth'], ['bird nest', "bird's nests"], ['bird nest', 'birds nest'], ['cowboy boots', 'a cowboy boot'], ['hot dog', 'hotdogs'],
    ];
    for (const [one, many] of pairs) {
      expect(sameWord(one, many), `${one} / ${many}`).toBe(true);
      expect(sameWord(many, one), `${many} / ${one}`).toBe(true);
    }
  });

  it('sameWord does not take one word for another', () => {
    const pairs = [['no', 'nose'], ['ro', 'rose'], ['hor', 'horse'], ['as', 'a'], ['shoe', 'show'], ['bee', 'beer'], ['pea', 'peach'], ['car', 'cart'], ['dress', 'dre'], ['cat', 'cat food'], ['man', 'woman']];
    for (const [a, b] of pairs) expect(sameWord(a, b), `${a} / ${b}`).toBe(false);
  });
});
