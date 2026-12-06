import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  handleJoin,
  handleLobby,
  makeSync,
  notePings,
  partyHealth,
  type PartyGame,
  type PartyPeer,
  type SyncGame,
} from '../src/party/server.js';

/** A minimal ws stub that records what it was told to send, and every close it was given. */
function fakeWs(readyState: number = WebSocket.OPEN) {
  const sent: string[] = [];
  const closes: (number | undefined)[] = [];
  const ws = {
    readyState,
    send: (s: string) => sent.push(s),
    close: (code?: number) => closes.push(code),
  } as unknown as WebSocket;
  return { ws, sent, closes };
}

type Call = { m: string; a: unknown[] };

/** A game stub that records every call the glue made, in order. */
function fakeGame(joinResult: { id: string; token: string } | string | null = { id: 'p1', token: 't1' }) {
  const calls: Call[] = [];
  const rec = (m: string) => (...a: unknown[]): void => {
    calls.push({ m, a });
  };
  const game: PartyGame = {
    drop: rec('drop'),
    join: (...a) => {
      calls.push({ m: 'join', a });
      return joinResult;
    },
    leave: rec('leave'),
    rename: rec('rename'),
    watch: rec('watch'),
    addBot: rec('addBot'),
    removeBot: rec('removeBot'),
    start: rec('start'),
    again: rec('again'),
    abort: rec('abort'),
  };
  return { game, calls };
}

const peerOf = (id: string | null = null): PartyPeer => ({ id, budget: 60, lastState: '' });

/** A table somebody is at, so no abandon timer is ever armed. */
const seated: SyncGame = {
  humansConnected: () => 1,
  players: { size: 2 },
  reset: () => {},
  viewFor: () => ({}),
};

/** A turn-based game as a class: its methods read `this`, so nothing may detach them. */
class TaskGame {
  card = 7;
  humansConnected(): number {
    return 1;
  }
  players = { size: 2 };
  reset(): void {}
  viewFor(): unknown {
    return {};
  }
  taskFor(id: string): unknown {
    return { card: this.card, id };
  }
}

describe('handleJoin', () => {
  it('seats a new socket and welcomes it', () => {
    const { game, calls } = fakeGame();
    const { ws, sent } = fakeWs();
    const peer = peerOf();
    handleJoin(game, ws, new Map(), peer, { name: 'bo', watch: true });
    expect(peer.id).toBe('p1');
    expect(peer.lastState).toBe('');
    expect(JSON.parse(sent[0])).toEqual({ type: 'welcome', selfId: 'p1', token: 't1' });
    expect(calls).toEqual([{ m: 'join', a: ['bo', undefined, true] }]);
  });

  it('drops the identity a socket already held', () => {
    const { game, calls } = fakeGame();
    const peer = peerOf('old');
    handleJoin(game, fakeWs().ws, new Map(), peer, {});
    expect(calls[0]).toEqual({ m: 'drop', a: ['old', undefined] });
    expect(calls[1].m).toBe('join');
    expect(peer.id).toBe('p1');
  });

  it('closes the other socket that holds the seat', () => {
    const { game } = fakeGame();
    const other = fakeWs();
    const peers = new Map<WebSocket, PartyPeer>([[other.ws, peerOf('p1')]]);
    const { ws } = fakeWs();
    handleJoin(game, ws, peers, peerOf(), {});
    expect(other.closes).toEqual([4000]);
  });

  it('carries the server time through a timed join and out in the welcome', () => {
    const { game, calls } = fakeGame();
    const { ws, sent } = fakeWs();
    const before = Date.now();
    handleJoin(game, ws, new Map(), peerOf(), { name: 'bo', token: 'tk', watch: false }, { timed: true });
    const now = calls[0].a[2];
    expect(typeof now).toBe('number');
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
    expect(JSON.parse(sent[0])).toMatchObject({ type: 'welcome', selfId: 'p1', token: 't1', now });
  });

  it('drops a timed join with the time too', () => {
    const { game, calls } = fakeGame('full');
    handleJoin(game, fakeWs().ws, new Map(), peerOf('old'), {}, { timed: true });
    expect(calls[0].m).toBe('drop');
    expect(typeof calls[0].a[1]).toBe('number');
  });

  it('tells a full table and keeps the socket unseated', () => {
    const { game } = fakeGame('full');
    const { ws, sent } = fakeWs();
    const peer = peerOf();
    handleJoin(game, ws, new Map(), peer, {});
    expect(peer.id).toBeNull();
    expect(JSON.parse(sent[0])).toEqual({ type: 'full' });
  });

  it('tells full a game whose join answers nothing', () => {
    const { game } = fakeGame(null);
    const { ws, sent } = fakeWs();
    handleJoin(game, ws, new Map(), peerOf(), {});
    expect(JSON.parse(sent[0])).toEqual({ type: 'full' });
  });

  it('sends a booted answer as its own word', () => {
    const { game } = fakeGame('booted');
    const { ws, sent } = fakeWs();
    handleJoin(game, ws, new Map(), peerOf(), {});
    expect(JSON.parse(sent[0])).toEqual({ type: 'booted' });
  });

  it('lets onJoined reset what the game keeps beyond lastState', () => {
    const { game } = fakeGame();
    const { ws } = fakeWs();
    const peer = { ...peerOf(), lastTask: 'stale' };
    handleJoin(game, ws, new Map(), peer, {}, { onJoined: (p) => void (p.lastTask = '') });
    expect(peer.lastTask).toBe('');
  });
});

describe('handleLobby', () => {
  it('dispatches each lobby case to the game', () => {
    const { game, calls } = fakeGame();
    const peer = peerOf('p1');
    for (const msg of [
      { type: 'rename', name: 'bo' },
      { type: 'watch', on: true },
      { type: 'addBot' },
      { type: 'removeBot' },
      { type: 'start' },
      { type: 'again' },
      { type: 'abort' },
    ] as const) {
      handleLobby(game, peer, msg);
    }
    expect(calls.map((c) => c.m)).toEqual(['rename', 'watch', 'addBot', 'removeBot', 'start', 'again', 'abort']);
    expect(calls[0].a).toEqual(['p1', 'bo']);
    expect(calls[1].a).toEqual(['p1', true]);
  });

  it('leave gives up the seat', () => {
    const { game, calls } = fakeGame();
    const peer = peerOf('p1');
    handleLobby(game, peer, { type: 'leave' });
    expect(calls).toEqual([{ m: 'leave', a: ['p1', undefined] }]);
    expect(peer.id).toBeNull();
  });

  it('a socket that has not joined does nothing', () => {
    const { game, calls } = fakeGame();
    handleLobby(game, peerOf(), { type: 'start' });
    expect(calls).toEqual([]);
  });

  it('tells a timed game the time', () => {
    const { game, calls } = fakeGame();
    const before = Date.now();
    handleLobby(game, peerOf('p1'), { type: 'start' }, { timed: true });
    const now = calls[0].a[1];
    expect(typeof now).toBe('number');
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });

  it('a game without a leave drops instead', () => {
    const { game, calls } = fakeGame();
    const noLeave: PartyGame = { ...game };
    delete noLeave.leave;
    const peer = peerOf('p1');
    handleLobby(noLeave, peer, { type: 'leave' }, { leaveIsDrop: true });
    expect(calls).toEqual([{ m: 'drop', a: ['p1', undefined] }]);
    expect(peer.id).toBeNull();
  });
});

describe('makeSync', () => {
  it('sends the state only when it changed', () => {
    const { ws, sent } = fakeWs();
    const peers = new Map([[ws, peerOf('p1')]]);
    const game: SyncGame = { ...seated, viewFor: () => ({ n: 1 }) };
    const sync = makeSync(game, peers);
    sync();
    sync();
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0])).toEqual({ type: 'state', state: { n: 1 } });
  });

  it('sends again when the view moved', () => {
    const { ws, sent } = fakeWs();
    const peers = new Map([[ws, peerOf('p1')]]);
    let n = 0;
    const game: SyncGame = { ...seated, viewFor: () => ({ n: ++n }) };
    const sync = makeSync(game, peers);
    sync();
    sync();
    expect(sent).toHaveLength(2);
    expect(JSON.parse(sent[1])).toEqual({ type: 'state', state: { n: 2 } });
  });

  it('skips sockets that have not joined or are closed', () => {
    const open = fakeWs();
    const closed = fakeWs(WebSocket.CLOSED);
    const peers = new Map<WebSocket, PartyPeer>([
      [open.ws, peerOf('p1')],
      [closed.ws, peerOf('p2')],
      [fakeWs().ws, peerOf(null)],
    ]);
    const sync = makeSync(seated, peers);
    sync();
    expect(open.sent).toHaveLength(1);
    expect(closed.sent).toHaveLength(0);
  });

  it('sends a turn-based game’s task beside the state, each on change', () => {
    const { ws, sent } = fakeWs();
    const game = new TaskGame();
    const peer = { ...peerOf('p1'), lastTask: '' };
    const sync = makeSync(game, new Map([[ws, peer]]));
    sync();
    expect(sent.map((s) => JSON.parse(s).type)).toEqual(['task', 'state']);
    sync();
    expect(sent).toHaveLength(2);
    game.card = 8;
    sync();
    expect(sent.map((s) => JSON.parse(s).type)).toEqual(['task', 'state', 'task']);
    expect(peer.lastTask).toBe(JSON.stringify({ card: 8, id: 'p1' }));
  });

  it('runs the hooks around the sockets, in order', () => {
    const order: string[] = [];
    const { ws } = fakeWs();
    const sync = makeSync(seated, new Map([[ws, peerOf('p1')]]), {
      prepare: () => {
        order.push('prepare');
        return { tag: 'x' };
      },
      beforePeer: (_ws, _peer, ctx) => void order.push(`before:${ctx.tag}`),
      afterPeer: (_ws, _peer, ctx) => void order.push(`after:${ctx.tag}`),
      after: () => void order.push('post'),
    });
    sync();
    expect(order).toEqual(['prepare', 'before:x', 'after:x', 'post']);
  });

  it('sends a socket its beforePeer refused nothing at all', () => {
    const { ws, sent } = fakeWs();
    const order: string[] = [];
    const sync = makeSync(seated, new Map([[ws, peerOf('p1')]]), {
      prepare: () => ({}),
      beforePeer: () => false,
      afterPeer: () => void order.push('afterPeer'),
    });
    sync();
    expect(sent).toHaveLength(0);
    expect(order).toEqual([]);
  });
});

describe('partyHealth', () => {
  it('reports what the landing page reads', () => {
    const game = { phase: 'lobby', players: { size: 3 }, botCount: () => 2 };
    expect(partyHealth(game, 16)()).toEqual({ phase: 'lobby', players: 3, bots: 2, capacity: 16 });
  });
});

describe('notePings', () => {
  it('tells the game each seat’s round trip, and nobody else’s', () => {
    const noted: [string, number][] = [];
    const game = { notePing: (id: string, rtt: number) => void noted.push([id, rtt]) };
    const peers = new Map<WebSocket, PartyPeer>([
      [fakeWs().ws, peerOf('p1')],
      [fakeWs().ws, peerOf(null)],
    ]);
    notePings(peers, game);
    // a stub socket has never answered a ping: the server's own measure is 0 until it does
    expect(noted).toEqual([['p1', 0]]);
  });
});
