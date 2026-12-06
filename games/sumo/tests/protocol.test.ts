import { describe, expect, it } from 'vitest';
import { KNOCKBACKS } from '../shared/src/constants';
import { isClientMessage } from '../shared/src/protocol';

describe('isClientMessage', () => {
  it('accepts the lobby messages', () => {
    expect(isClientMessage({ type: 'join', name: 'x' })).toBe(true);
    expect(isClientMessage({ type: 'join' })).toBe(true);
    expect(isClientMessage({ type: 'watch', on: true })).toBe(true);
    expect(isClientMessage({ type: 'leave' })).toBe(true);
    expect(isClientMessage({ type: 'rename', name: 'new' })).toBe(true);
    expect(isClientMessage({ type: 'addBot' })).toBe(true);
    expect(isClientMessage({ type: 'removeBot' })).toBe(true);
    expect(isClientMessage({ type: 'start' })).toBe(true);
    expect(isClientMessage({ type: 'again' })).toBe(true);
    expect(isClientMessage({ type: 'abort' })).toBe(true);
  });

  it('accepts this game\'s own', () => {
    expect(isClientMessage({ type: 'aim', x: 1.5, y: -2 })).toBe(true);
    expect(isClientMessage({ type: 'dash' })).toBe(true);
    expect(isClientMessage({ type: 'settings' })).toBe(true);
    for (const knockback of KNOCKBACKS) expect(isClientMessage({ type: 'settings', knockback })).toBe(true);
    expect(isClientMessage({ type: 'settings', bumpers: true })).toBe(true);
    expect(isClientMessage({ type: 'settings', bumpers: false })).toBe(true);
  });

  it('rejects shapes it should not', () => {
    expect(isClientMessage(null)).toBe(false);
    expect(isClientMessage('join')).toBe(false);
    expect(isClientMessage({})).toBe(false);
    expect(isClientMessage({ type: 42 })).toBe(false);
    expect(isClientMessage({ type: 'nonsense' })).toBe(false);
    expect(isClientMessage({ type: 'aim', x: 1 })).toBe(false); // no y
    expect(isClientMessage({ type: 'aim', x: '1', y: 2 })).toBe(false); // not a number
    expect(isClientMessage({ type: 'aim', x: NaN, y: 0 })).toBe(false);
    expect(isClientMessage({ type: 'join', token: 5 })).toBe(false);
    expect(isClientMessage({ type: 'watch', on: 'yes' })).toBe(false);
    expect(isClientMessage({ type: 'rename' })).toBe(false);
    expect(isClientMessage({ type: 'settings', knockback: 'chaos' })).toBe(false);
    expect(isClientMessage({ type: 'settings', knockback: 3 })).toBe(false);
    expect(isClientMessage({ type: 'settings', bumpers: 'yes' })).toBe(false);
  });
});
