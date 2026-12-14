import { describe, expect, it } from 'vitest';
import { isLobbyMessage, LOBBY_NO_ARGS } from '../src/party/protocol.js';

describe('isLobbyMessage', () => {
  it('lets a join through with what it may carry', () => {
    expect(isLobbyMessage({ type: 'join' })).toBe(true);
    expect(isLobbyMessage({ type: 'join', name: 'bo' })).toBe(true);
    expect(isLobbyMessage({ type: 'join', token: 'x'.repeat(64) })).toBe(true);
    expect(isLobbyMessage({ type: 'join', watch: true })).toBe(true);
    expect(isLobbyMessage({ type: 'join', name: 'bo', token: 'tk', watch: false })).toBe(true);
  });

  it('refuses a join with the wrong shapes', () => {
    expect(isLobbyMessage({ type: 'join', name: 5 })).toBe(false);
    expect(isLobbyMessage({ type: 'join', token: 5 })).toBe(false);
    expect(isLobbyMessage({ type: 'join', token: 'x'.repeat(65) })).toBe(false);
    expect(isLobbyMessage({ type: 'join', watch: 'yes' })).toBe(false);
  });

  it('wants watch to say on or off', () => {
    expect(isLobbyMessage({ type: 'watch', on: true })).toBe(true);
    expect(isLobbyMessage({ type: 'watch', on: false })).toBe(true);
    expect(isLobbyMessage({ type: 'watch', on: 'yes' })).toBe(false);
    expect(isLobbyMessage({ type: 'watch' })).toBe(false);
  });

  it('wants a rename to be a name of a sane length', () => {
    expect(isLobbyMessage({ type: 'rename', name: 'bo' })).toBe(true);
    expect(isLobbyMessage({ type: 'rename', name: 'x'.repeat(64) })).toBe(true);
    expect(isLobbyMessage({ type: 'rename', name: 'x'.repeat(65) })).toBe(false);
    expect(isLobbyMessage({ type: 'rename', name: 5 })).toBe(false);
    expect(isLobbyMessage({ type: 'rename' })).toBe(false);
  });

  it('leaves the messages that carry nothing to the game\'s own list', () => {
    for (const type of LOBBY_NO_ARGS) expect(isLobbyMessage({ type })).toBe(false);
  });

  it('refuses anything else', () => {
    expect(isLobbyMessage({ type: 'nonsense' })).toBe(false);
  });
});

describe('LOBBY_NO_ARGS', () => {
  it('is exactly the lobby types that carry nothing', () => {
    expect([...LOBBY_NO_ARGS].sort()).toEqual(['abort', 'addBot', 'again', 'leave', 'removeBot', 'start']);
  });
});
