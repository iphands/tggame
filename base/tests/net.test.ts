import { afterEach, describe, expect, it, vi } from 'vitest';
import { SocketClient } from '../src/client/net.js';

describe('a socket client that is let go', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('takes its listener off the page with it', () => {
    const added: unknown[] = [];
    const removed: unknown[] = [];
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (type: string, fn: unknown) => type === 'visibilitychange' && added.push(fn),
      removeEventListener: (type: string, fn: unknown) => type === 'visibilitychange' && removed.push(fn),
    });
    const client = new SocketClient({ url: 'ws://nowhere.invalid', name: 'Ada', onMessage: () => {}, onStatus: () => {} });
    expect(added.length).toBe(1);
    client.disconnect();
    // the very function that was added, or the page keeps one for every time somebody joined
    expect(removed).toEqual(added);
  });
});

describe('a name changed since the seat was taken', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Joins, loses the line and joins again; returns what was said each time. */
  function said(renamed: boolean): string[][] {
    vi.useFakeTimers();
    const sockets: { sent: string[]; readyState: number; onopen?: () => void; onclose?: (e: { code: number }) => void; send(m: string): void; close(): void }[] = [];
    class FakeSocket {
      static OPEN = 1;
      sent: string[] = [];
      readyState = 1;
      constructor() {
        sockets.push(this as unknown as (typeof sockets)[number]);
      }
      send(m: string): void {
        this.sent.push(m);
      }
      close(): void {}
    }
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('no server')));
    const client = new SocketClient({ url: 'ws://nowhere.invalid', name: 'Ann', renamed, token: () => 'seat', onMessage: () => {} });
    client.connect();
    sockets[0].onopen!();
    sockets[0].onclose!({ code: 1006 });
    vi.advanceTimersByTime(60_000);
    sockets[1].onopen!();
    client.disconnect();
    vi.useRealTimers();
    return sockets.map((s) => s.sent.map((m) => JSON.parse(m) as { type: string; name?: string }).filter((m) => m.type !== 'ping').map((m) => `${m.type} ${m.name}`));
  }

  it('is said once, right after the join that gets the seat back', () => {
    expect(said(true)).toEqual([['join Ann', 'rename Ann'], ['join Ann']]);
  });

  it('is not said when it is the same name', () => {
    expect(said(false)).toEqual([['join Ann'], ['join Ann']]);
  });
});
