import { describe, expect, it } from 'vitest';
import { cmdOf, isClientMessage, isCmd } from '../shared/src/protocol';

describe('what a socket may send', () => {
  it('takes every command, stamped or not', () => {
    for (const m of [
      { type: 'in', x: 1, y: -0.5 }, { type: 'in', x: 0, y: 0, seq: 3, tick: 99, v: 80 }, { type: 'grab', i: 0 }, { type: 'grab', i: 7, seq: 4, tick: 100, v: 90 }, { type: 'drop' }, { type: 'drop', seq: 1, tick: 1 },
      { type: 'settings', nights: 3, level: 'low' }, { type: 'settings', nights: 5 }, { type: 'start' },
    ]) expect(isClientMessage(m), JSON.stringify(m)).toBe(true);
  });
  it('refuses anything misshapen', () => {
    for (const m of [
      null, 7, {}, { type: 'nope' }, { type: 'in', x: 2, y: 0 }, { type: 'in', x: 0 }, { type: 'in', x: NaN, y: 0 }, { type: 'in', x: '1', y: 0 },
      { type: 'grab' }, { type: 'grab', i: -1 }, { type: 'grab', i: 1.5 }, { type: 'grab', i: 999 }, { type: 'drop', seq: -1, tick: 2 }, { type: 'drop', v: 1.5 },
      { type: 'settings', nights: 4 }, { type: 'settings', level: 'godlike' },
    ]) expect(isClientMessage(m), JSON.stringify(m)).toBe(false);
  });
  it('hands the rules a command without its stamp', () => {
    expect(cmdOf({ type: 'grab', i: 2, seq: 3, tick: 4, v: 5 })).toEqual({ k: 'grab', i: 2 });
    expect(cmdOf({ type: 'drop', seq: 1, tick: 1 })).toEqual({ k: 'drop' });
    expect(isCmd({ type: 'settings' })).toBe(false);
    expect(isCmd({ type: 'in' })).toBe(true);
  });
});
