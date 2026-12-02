import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { sendEnvelope } from '../src/server/peers.js';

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
