import { describe, expect, it } from 'vitest';
import { isClientMessage } from '../shared/src/protocol';

describe('isClientMessage', () => {
  it('takes the commands, stamped or not', () => {
    expect(isClientMessage({ type: 'in', x: 0.5, y: -1 })).toBe(true);
    expect(isClientMessage({ type: 'in', x: 0.5, y: -1, seq: 3, tick: 900 })).toBe(true);
    expect(isClientMessage({ type: 'throw', x: 320.5, y: -10, seq: 4, tick: 901 })).toBe(true);
    for (const type of ['dive', 'catch', 'wind']) {
      expect(isClientMessage({ type })).toBe(true);
      expect(isClientMessage({ type, seq: 1, tick: 2 })).toBe(true);
    }
  });

  it('takes the lobby\'s messages and the host\'s settings', () => {
    expect(isClientMessage({ type: 'start' })).toBe(true);
    expect(isClientMessage({ type: 'join', name: 'Ann' })).toBe(true);
    expect(isClientMessage({ type: 'settings', rounds: 5 })).toBe(true);
    expect(isClientMessage({ type: 'settings', botSkill: 'low' })).toBe(true);
    expect(isClientMessage({ type: 'settings' })).toBe(true);
  });

  it('refuses what does not fit', () => {
    expect(isClientMessage(null)).toBe(false);
    expect(isClientMessage({ type: 'in', x: 2, y: 0 })).toBe(false);
    expect(isClientMessage({ type: 'in', x: Number.NaN, y: 0 })).toBe(false);
    expect(isClientMessage({ type: 'throw', x: 1e9, y: 0 })).toBe(false);
    expect(isClientMessage({ type: 'throw', x: 'here', y: 0 })).toBe(false);
    expect(isClientMessage({ type: 'dive', seq: -1 })).toBe(false);
    expect(isClientMessage({ type: 'catch', tick: 1.5 })).toBe(false);
    expect(isClientMessage({ type: 'settings', rounds: 4 })).toBe(false);
    expect(isClientMessage({ type: 'settings', botSkill: 'nope' })).toBe(false);
    expect(isClientMessage({ type: 'nonsense' })).toBe(false);
  });
});
