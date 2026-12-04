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
