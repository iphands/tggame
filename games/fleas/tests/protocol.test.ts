import { describe, expect, it } from 'vitest';
import { cmdOf, isClientMessage, isCmd, type CmdMessage } from '../shared/src/protocol';

describe('what a socket may send', () => {
  it('takes every command, stamped or not', () => {
    for (const m of [
      { type: 'in', x: 1, y: -0.5, f: 0 },
      { type: 'in', x: 0, y: 0, f: 2, seq: 3, tick: 99, v: 80 },
      { type: 'sip', on: true },
      { type: 'jump', x: 12, y: -40, f: 1, seq: 4, tick: 100 },
      { type: 'groom', x: 0, y: 0 },
      { type: 'scratch' },
      { type: 'tap' },
      { type: 'hose', seq: 1, tick: 1 },
      { type: 'settings', turns: 2, botSkill: 'low' },
      { type: 'start' },
    ]) {
      expect(isClientMessage(m), JSON.stringify(m)).toBe(true);
    }
  });

  it('refuses anything misshapen', () => {
    for (const m of [
      null, 7, {}, { type: 'nope' },
      { type: 'in', x: 2, y: 0, f: 0 }, { type: 'in', x: 0, y: 0 }, { type: 'in', x: 0, y: 0, f: 3 }, { type: 'in', x: NaN, y: 0, f: 0 },
      { type: 'sip' }, { type: 'sip', on: 1 },
      { type: 'jump', x: 1e9, y: 0, f: 0 }, { type: 'jump', x: 1, y: 0, f: -1 },
      { type: 'groom', x: '1', y: 0 },
      { type: 'scratch', seq: -1, tick: 2 }, { type: 'tap', v: 1.5 },
      { type: 'settings', turns: 9 }, { type: 'settings', botSkill: 'godlike' },
    ]) {
      expect(isClientMessage(m), JSON.stringify(m)).toBe(false);
    }
  });

  it('hands the rules a command without its stamp', () => {
    expect(cmdOf({ type: 'jump', x: 1, y: 2, f: 1, seq: 3, tick: 4, v: 5 })).toEqual({ k: 'jump', x: 1, y: 2, f: 1 });
    expect(cmdOf({ type: 'tap', seq: 1, tick: 1 } as CmdMessage)).toEqual({ k: 'tap' });
    expect(isCmd({ type: 'settings' })).toBe(false);
    expect(isCmd({ type: 'scratch' })).toBe(true);
  });
});
