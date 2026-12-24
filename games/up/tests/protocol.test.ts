import { describe, expect, it } from 'vitest';
import { cmdOf, isClientMessage, isCmd } from '../shared/src/protocol';
import { LOOKS } from '../shared/src/constants';

describe('what a socket may send', () => {
  it('takes every command, stamped or not', () => {
    for (const m of [{ type: 'in', b: 0 }, { type: 'in', b: 7, seq: 3, tick: 99 }, { type: 'drop' }, { type: 'drop', seq: 1, tick: 1 }, { type: 'start' }, { type: 'paw' }, { type: 'paw', seen: 90, seq: 2, tick: 100 }, { type: 'look', n: LOOKS - 1 }, { type: 'boxes', on: false }]) expect(isClientMessage(m), JSON.stringify(m)).toBe(true);
  });
  it('refuses anything misshapen', () => {
    for (const m of [null, 7, {}, { type: 'nope' }, { type: 'in' }, { type: 'in', b: 8 }, { type: 'in', b: -1 }, { type: 'in', b: 1.5 }, { type: 'in', b: '1' }, { type: 'drop', seq: -1, tick: 2 }, { type: 'look', n: LOOKS }, { type: 'look' }, { type: 'boxes' }, { type: 'paw', seen: -4 }]) expect(isClientMessage(m), JSON.stringify(m)).toBe(false);
  });
  it('hands the rules a command without its stamp', () => {
    expect(cmdOf({ type: 'in', b: 5, seq: 3, tick: 4 })).toEqual({ k: 'in', b: 5 });
    expect(cmdOf({ type: 'drop', seq: 1, tick: 1 })).toEqual({ k: 'drop' });
    expect(isCmd({ type: 'start' })).toBe(false);
  });
});
