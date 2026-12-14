import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  broadcastSnapshots,
  platformerClosed,
  platformerMessage,
  snapshotFor,
  type ServedGame,
} from '../src/platformer/server/serve.js';
import type { CoreClientMessage } from '../src/platformer/protocol.js';
import type { Peer } from '../src/server/peers.js';

type Release = { type: 'release'; at: number };

type Calls = { m: string; a: unknown[] }[];

/** A game stub that records what the dispatch asked of it. `join` and `rename` answer as told. */
function fakeGame(over: { join?: () => { id: string; token: string } | null; rename?: () => string | null } = {}) {
  const calls: Calls = [];
  const rec = (m: string) => (...a: unknown[]): void => {
    calls.push({ m, a });
  };
  const game: ServedGame = {
    phase: 'playing',
    players: { size: 2 },
    tick: 10,
    botCount: () => 1,
    join: (...a) => {
      calls.push({ m: 'join', a });
      return over.join ? over.join() : { id: 'p1', token: 'tk1' };
    },
    leave: rec('leave'),
    disconnect: rec('disconnect'),
    rename: (...a) => {
      calls.push({ m: 'rename', a });
      return over.rename ? over.rename() : 'mo';
    },
    setInput: rec('setInput'),
    shoot: rec('shoot'),
    drop: rec('drop'),
    restart: rec('restart'),
    addBot: rec('addBot'),
    removeBot: rec('removeBot'),
    pickLevel: rec('pickLevel'),
    step: rec('step'),
    snapshot: () => ({ tick: 10, world: { walls: 3 } }),
    selfState: (id) => (id === null ? null : { ack: 2, self: id }),
  };
  return { game, calls };
}

function fakeWs(over: Partial<WebSocket> = {}) {
  const sent: string[] = [];
  const closed: { code?: number; reason?: string }[] = [];
  const ws = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    send: (s: string) => sent.push(s),
    close: (code?: number, reason?: string) => closed.push({ code, reason }),
    ...over,
  } as unknown as WebSocket;
  return { ws, sent, closed };
}

const CAPACITY = 4;
const parse = (s: string): Record<string, unknown> => JSON.parse(s) as Record<string, unknown>;

function setup(over: Parameters<typeof fakeGame>[0] = {}) {
  const { game, calls } = fakeGame(over);
  const told: object[] = [];
  const welcomed: WebSocket[] = [];
  const own: { id: string; msg: unknown }[] = [];
  const { ws, sent } = fakeWs();
  const peer: Peer = { id: null, budget: 60 };
  const peers = new Map<WebSocket, Peer>([[ws, peer]]);
  const dispatch = platformerMessage<Release>({
    game,
    peers,
    capacity: CAPACITY,
    toAll: (msg) => told.push(msg),
    welcomed: (w) => welcomed.push(w),
    other: (id, msg) => own.push({ id, msg }),
  });
  return { game, calls, told, welcomed, own, ws, sent, peer, peers, dispatch };
}

describe('a join', () => {
  it('seats a body and welcomes it with its id and token', () => {
    const s = setup();
    s.dispatch(s.ws, s.peer, { type: 'join', name: 'bo' });
    expect(s.calls).toEqual([{ m: 'join', a: ['bo', undefined] }]);
    expect(s.peer.id).toBe('p1');
    expect(parse(s.sent[0])).toMatchObject({ type: 'welcome', selfId: 'p1', token: 'tk1', capacity: CAPACITY });
    expect(parse(s.sent[0]).serverTimeMs).toBeTypeOf('number');
    expect(s.welcomed).toEqual([s.ws]);
  });

  it('a screen that only watches gets no body and an empty selfId', () => {
    const s = setup();
    s.peer.id = 'old';
    s.dispatch(s.ws, s.peer, { type: 'join', watch: true });
    expect(s.calls).toEqual([{ m: 'leave', a: ['old'] }]);
    expect(s.peer.id).toBe(null);
    expect(parse(s.sent[0])).toMatchObject({ type: 'welcome', selfId: '', token: '', capacity: CAPACITY });
    expect(s.welcomed).toHaveLength(1);
  });

  it('a watch from a socket that never joined leaves nothing behind', () => {
    const s = setup();
    s.dispatch(s.ws, s.peer, { type: 'join', watch: true });
    expect(s.calls).toEqual([]);
    expect(s.peer.id).toBe(null);
    expect(parse(s.sent[0]).selfId).toBe('');
  });

  it('a full table is told so, and the old body freed', () => {
    const s = setup({ join: () => null });
    s.peer.id = 'old';
    s.dispatch(s.ws, s.peer, { type: 'join', name: 'bo' });
    expect(s.calls).toEqual([
      { m: 'join', a: ['bo', undefined] },
      { m: 'leave', a: ['old'] },
    ]);
    expect(s.peer.id).toBe(null);
    expect(parse(s.sent[0])).toEqual({ type: 'full', capacity: CAPACITY });
  });

  it('one identity per socket: a second join frees the first body', () => {
    const s = setup({ join: () => ({ id: 'p2', token: 'tk2' }) });
    s.peer.id = 'p1';
    s.dispatch(s.ws, s.peer, { type: 'join' });
    expect(s.calls).toEqual([
      { m: 'join', a: [undefined, undefined] },
      { m: 'leave', a: ['p1'] },
    ]);
    expect(s.peer.id).toBe('p2');
  });

  it('rejoining with the same id frees nothing', () => {
    const s = setup();
    s.peer.id = 'p1';
    s.dispatch(s.ws, s.peer, { type: 'join' });
    expect(s.calls.filter((c) => c.m === 'leave')).toEqual([]);
    expect(s.peer.id).toBe('p1');
  });

  it('a seat another socket holds is reclaimed from it', () => {
    const s = setup();
    const other = fakeWs();
    const otherPeer: Peer = { id: 'p1', budget: 60 };
    s.peers.set(other.ws, otherPeer);
    s.dispatch(s.ws, s.peer, { type: 'join' });
    expect(otherPeer.id).toBe(null);
    expect(other.closed).toEqual([{ code: 4000, reason: 'replaced' }]);
    expect(s.peer.id).toBe('p1');
  });
});

describe('the commands of a seated socket', () => {
  it('input, shoot and drop carry their stamp to the game', () => {
    const s = setup();
    s.peer.id = 'p1';
    const input: CoreClientMessage = { type: 'input', left: true, right: false, jump: false, seq: 3, tick: 7 };
    s.dispatch(s.ws, s.peer, input);
    s.dispatch(s.ws, s.peer, { type: 'shoot', seq: 4, tick: 8 });
    s.dispatch(s.ws, s.peer, { type: 'drop', seq: 5 }); // half a stamp is no stamp
    expect(s.calls).toEqual([
      { m: 'setInput', a: ['p1', input, { seq: 3, tick: 7 }] },
      { m: 'shoot', a: ['p1', { seq: 4, tick: 8 }] },
      { m: 'drop', a: ['p1', undefined] },
    ]);
  });

  it('restart names who asked, and the rest go straight to the game', () => {
    const s = setup();
    s.peer.id = 'p1';
    s.dispatch(s.ws, s.peer, { type: 'restart' });
    s.dispatch(s.ws, s.peer, { type: 'addBot' });
    s.dispatch(s.ws, s.peer, { type: 'removeBot' });
    s.dispatch(s.ws, s.peer, { type: 'pickLevel', dir: -1 });
    expect(s.calls).toEqual([
      { m: 'restart', a: ['p1'] },
      { m: 'addBot', a: [] },
      { m: 'removeBot', a: [] },
      { m: 'pickLevel', a: [-1] },
    ]);
  });

  it('a rename that took is told to every socket', () => {
    const s = setup({ rename: () => 'mo' });
    s.peer.id = 'p1';
    s.dispatch(s.ws, s.peer, { type: 'rename', name: 'mo' });
    expect(s.calls).toEqual([{ m: 'rename', a: ['p1', 'mo'] }]);
    expect(s.told).toEqual([{ type: 'renamed', id: 'p1', name: 'mo' }]);
  });

  it('a rename the game refused is told to nobody', () => {
    const s = setup({ rename: () => null });
    s.peer.id = 'p1';
    s.dispatch(s.ws, s.peer, { type: 'rename', name: 'mo' });
    expect(s.told).toEqual([]);
  });

  it('leave frees the seat, and the socket goes quiet afterwards', () => {
    const s = setup();
    s.peer.id = 'p1';
    s.dispatch(s.ws, s.peer, { type: 'leave' });
    expect(s.calls).toEqual([{ m: 'leave', a: ['p1'] }]);
    expect(s.peer.id).toBe(null);
    s.dispatch(s.ws, s.peer, { type: 'input', left: true, right: false, jump: false });
    expect(s.calls).toHaveLength(1);
  });

  it('a message before any join does nothing', () => {
    const s = setup();
    s.dispatch(s.ws, s.peer, { type: 'input', left: true, right: false, jump: false });
    s.dispatch(s.ws, s.peer, { type: 'release', at: 5 });
    expect(s.calls).toEqual([]);
    expect(s.own).toEqual([]);
  });

  it('the game\'s own messages reach its handler, seated', () => {
    const s = setup();
    s.peer.id = 'p1';
    s.dispatch(s.ws, s.peer, { type: 'release', at: 5 });
    expect(s.own).toEqual([{ id: 'p1', msg: { type: 'release', at: 5 } }]);
  });
});

describe('a close', () => {
  it('disconnects a seated body and drops nothing for a socket that never joined', () => {
    const s = setup();
    const closed = platformerClosed({ game: s.game });
    s.peer.id = 'p1';
    closed(s.peer);
    expect(s.calls).toEqual([{ m: 'disconnect', a: ['p1'] }]);
    s.peer.id = null;
    closed(s.peer);
    expect(s.calls).toHaveLength(1);
  });
});

describe('snapshots', () => {
  it('splices each socket\'s own state into the shared payload', () => {
    const s = setup();
    const body = JSON.stringify(s.game.snapshot());
    expect(JSON.parse(snapshotFor(s.game, 'p1', body))).toEqual({
      type: 'snapshot',
      selfId: 'p1',
      you: { ack: 2, self: 'p1' },
      tick: 10,
      world: { walls: 3 },
    });
    const watching = JSON.parse(snapshotFor(s.game, null, body));
    expect(watching.selfId).toBe('');
    expect(watching.you).toBe(null);
  });

  it('goes to the sockets that can take it, and skips the backed up and the closed', () => {
    const s = setup();
    s.peer.id = 'p1';
    const shut = fakeWs({ readyState: WebSocket.CLOSED });
    const backedUp = fakeWs({ bufferedAmount: 48 * 1024 + 1 });
    const atLimit = fakeWs({ bufferedAmount: 48 * 1024 });
    s.peers.set(shut.ws, { id: 'p2', budget: 60 });
    s.peers.set(backedUp.ws, { id: 'p3', budget: 60 });
    s.peers.set(atLimit.ws, { id: 'p4', budget: 60 });
    broadcastSnapshots(s.game, s.peers);
    expect(s.sent).toHaveLength(1);
    expect(atLimit.sent).toHaveLength(1); // exactly at the limit still takes one
    expect(backedUp.sent).toHaveLength(0);
    expect(shut.sent).toHaveLength(0);
    expect(JSON.parse(s.sent[0]).selfId).toBe('p1');
    expect(JSON.parse(atLimit.sent[0]).selfId).toBe('p4');
  });
});
