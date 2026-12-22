import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, type WebSocketServer } from 'ws';
import { pump, sendEnvelope } from '../src/server/peers.js';

/** A minimal ws stub that records what it was told to send. */
function fakeWs(readyState = WebSocket.OPEN) {
  const sent: string[] = [];
  const ws = { readyState, send: (s: string) => sent.push(s) } as unknown as WebSocket;
  return { ws, sent };
}

describe('sendEnvelope', () => {
  it('wraps a serialized payload in the type envelope', () => {
    const { ws, sent } = fakeWs();
    sendEnvelope(ws, 'state', JSON.stringify({ players: 3 }));
    expect(JSON.parse(sent[0])).toEqual({ type: 'state', state: { players: 3 } });
  });

  it('sends a task of null as a real payload', () => {
    const { ws, sent } = fakeWs();
    sendEnvelope(ws, 'task', JSON.stringify(null));
    expect(JSON.parse(sent[0])).toEqual({ type: 'task', task: null });
  });

  it('does not send anything that is not a serialized payload', () => {
    const { ws, sent } = fakeWs();
    sendEnvelope(ws, 'state', '');
    sendEnvelope(ws, 'state', undefined as unknown as string);
    sendEnvelope(ws, 'state', 12 as unknown as string);
    expect(sent).toEqual([]);
  });

  it('does not send to a socket that is not open', () => {
    const { ws, sent } = fakeWs(WebSocket.CLOSED);
    sendEnvelope(ws, 'state', JSON.stringify({ players: 3 }));
    expect(sent).toEqual([]);
  });
});

describe('the message budget', () => {
  afterEach(() => vi.useRealTimers());

  /** One socket on a pump: `say(n)` sends n messages at once and answers how many were let in. */
  function line(budgetPerSec: number, burst?: number) {
    vi.useFakeTimers();
    let got = 0;
    const wss = new EventEmitter();
    const ws = new EventEmitter();
    pump(wss as unknown as WebSocketServer, {
      peers: new Map(),
      budgetPerSec,
      burst,
      isMessage: (m): m is object => typeof m === 'object',
      open: () => ({}),
      message: () => got++,
      closed: () => {},
    });
    wss.emit('connection', ws);
    return (n: number): number => {
      got = 0;
      for (let i = 0; i < n; i++) ws.emit('message', '{}');
      return got;
    };
  }

  it('is a second\'s worth, whether or not the last second used it', () => {
    const say = line(10);
    expect(say(15)).toBe(10);
    vi.advanceTimersByTime(5000);
    expect(say(15)).toBe(10);
  });

  it('with a burst, a quiet line saves up for a stall letting go, and a flood gets no more than the rate', () => {
    const say = line(10, 40);
    expect(say(100)).toBe(40);
    vi.advanceTimersByTime(1000);
    expect(say(100)).toBe(10);
    vi.advanceTimersByTime(60_000);
    expect(say(100)).toBe(40);
  });
});
