import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { partyClosed, partyMessage, type PartyDeps, type ServedGame } from '../src/party/serve.js';
import { type PartyPeer } from '../src/party/server.js';

type Msg =
  | { type: 'join'; name?: string }
  | { type: 'start' }
  | { type: 'aim'; x: number };

/** A game stub that records every call the dispatch made, in order. */
function fakeGame() {
  const calls: { m: string; a: unknown[] }[] = [];
  const rec = (m: string) => (...a: unknown[]): void => {
    calls.push({ m, a });
  };
  const game: ServedGame = {
    drop: rec('drop'),
    join: (...a) => {
      calls.push({ m: 'join', a });
      return { id: 'p1', token: 't1' };
    },
    leave: rec('leave'),
    rename: rec('rename'),
    watch: rec('watch'),
    addBot: rec('addBot'),
    removeBot: rec('removeBot'),
    start: rec('start'),
    again: rec('again'),
    abort: rec('abort'),
    phase: 'lobby',
    players: { size: 1 },
    botCount: () => 0,
  };
  return { game, calls };
}

function fakeWs() {
  const sent: string[] = [];
  const ws = { readyState: WebSocket.OPEN, send: (s: string) => sent.push(s) } as unknown as WebSocket;
  return { ws, sent };
}

const seated = (): PartyPeer => ({ id: 'p1', budget: 60, lastState: '' });

function setup(over: Partial<PartyDeps<Msg, PartyPeer>> = {}) {
  const { game, calls } = fakeGame();
  const pushed: number[] = [];
  const ownCalls: { id: string; msg: unknown }[] = [];
  const deps: PartyDeps<Msg, PartyPeer> = {
    game,
    peers: new Map(),
    sync: () => void pushed.push(1),
    own: (id, msg) => void ownCalls.push({ id, msg }),
    ...over,
  };
  return { deps, calls, pushed, ownCalls };
}

describe('partyMessage', () => {
  it('seats a join and pushes after it', () => {
    const { deps, calls, pushed } = setup();
    const { ws } = fakeWs();
    const peer = seated();
    peer.id = null;
    partyMessage(deps)(ws, peer, { type: 'join', name: 'bo' });
    expect(peer.id).toBe('p1');
    expect(calls.map((c) => c.m)).toEqual(['join']);
    expect(pushed).toHaveLength(1);
  });

  it('routes a lobby message to the game', () => {
    const { deps, calls, pushed } = setup();
    const { ws } = fakeWs();
    partyMessage(deps)(ws, seated(), { type: 'start' });
    expect(calls).toEqual([{ m: 'start', a: ['p1', undefined] }]);
    expect(pushed).toHaveLength(1);
  });

  it('routes an own message to the game handler, seated', () => {
    const { deps, ownCalls, pushed } = setup();
    const { ws } = fakeWs();
    partyMessage(deps)(ws, seated(), { type: 'aim', x: 3 });
    expect(ownCalls).toEqual([{ id: 'p1', msg: { type: 'aim', x: 3 } }]);
    expect(pushed).toHaveLength(1);
  });

  it('an own message from a socket that has not joined does nothing but the push', () => {
    const { deps, ownCalls, pushed } = setup();
    const { ws } = fakeWs();
    const peer = seated();
    peer.id = null;
    partyMessage(deps)(ws, peer, { type: 'aim', x: 3 });
    expect(ownCalls).toEqual([]);
    expect(pushed).toHaveLength(1);
  });

  it('a busy message is handled without the push', () => {
    const { deps, ownCalls, pushed } = setup({ busy: (m) => m.type === 'aim' });
    const { ws } = fakeWs();
    const handle = partyMessage(deps);
    handle(ws, seated(), { type: 'aim', x: 1 });
    expect(ownCalls).toHaveLength(1);
    expect(pushed).toHaveLength(0);
    handle(ws, seated(), { type: 'start' });
    expect(pushed).toHaveLength(1);
  });

  it('a timed join carries the server time', () => {
    const { deps, calls } = setup({ timed: true });
    const { ws, sent } = fakeWs();
    partyMessage(deps)(ws, (() => { const p = seated(); p.id = null; return p; })(), { type: 'join' });
    expect(calls[0].m).toBe('join');
    expect(JSON.parse(sent[0])).toMatchObject({ type: 'welcome', selfId: 'p1' });
    expect(JSON.parse(sent[0]).now).toBeTypeOf('number');
  });
});

describe('partyClosed', () => {
  it('drops the seat and pushes', () => {
    const { deps, calls, pushed } = setup();
    partyClosed(deps)(seated());
    expect(calls).toEqual([{ m: 'drop', a: ['p1', undefined] }]);
    expect(pushed).toHaveLength(1);
  });

  it('a timed game drops with the server time', () => {
    const { deps, calls } = setup({ timed: true });
    const before = Date.now();
    partyClosed(deps)(seated());
    expect(calls[0].m).toBe('drop');
    const now = calls[0].a[1];
    expect(typeof now).toBe('number');
    expect(now).toBeGreaterThanOrEqual(before);
  });

  it('a socket that never joined drops nothing', () => {
    const { deps, calls, pushed } = setup();
    const peer = seated();
    peer.id = null;
    partyClosed(deps)(peer);
    expect(calls).toEqual([]);
    expect(pushed).toHaveLength(1);
  });
});
