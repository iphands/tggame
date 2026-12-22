import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_NAME_KEY, playerName, setPlayerName } from '../../base/src/client/storage.js';
import { NAME_MAX as BASE_MAX, sanitizeName } from '../../base/src/shared/text.js';

/** The page's module, fresh each time: it remembers a name the browser would not store. */
const load = async () => {
  vi.resetModules();
  return import('../client/name.js');
};

function stubStorage(refuses = false) {
  const kept = new Map<string, string>();
  const no = () => {
    throw new Error('private mode');
  };
  vi.stubGlobal('localStorage', {
    getItem: refuses ? no : (k: string) => kept.get(k) ?? null,
    setItem: refuses ? no : (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
}

beforeEach(() => stubStorage());
afterEach(() => vi.unstubAllGlobals());

describe("the player's name, here and in the games", () => {
  it('is cleaned the same way and kept in the same place', async () => {
    const page = await load();
    expect(page.NAME_KEY).toBe(PLAYER_NAME_KEY);
    expect(page.NAME_MAX).toBe(BASE_MAX);
    for (const raw of ['Ann', '  Zoë   de  Wit ', '<b>Bo</b>', '😀', '', 'x'.repeat(40), 'O’Neil_1-2', 'Ana María José López', '名前', null, 7])
      expect(page.cleanName(raw), String(raw)).toBe(sanitizeName(raw));
  });

  it('set here is known in a game, and set in a game is known here', async () => {
    const page = await load();
    expect(page.loadName()).toBe('');
    expect(page.saveName(' Ann! ')).toBe(true);
    expect(playerName()).toBe('Ann');
    setPlayerName('Bea');
    expect(page.loadName()).toBe('Bea');
  });

  it('is not lost to a name with nothing in it', async () => {
    const page = await load();
    page.saveName('Ann');
    expect(page.saveName(' 😀 ')).toBe(false);
    setPlayerName('');
    expect(page.loadName()).toBe('Ann');
  });

  it('lasts as long as the page where the browser stores nothing', async () => {
    stubStorage(true);
    const page = await load();
    expect(page.saveName('Ann')).toBe(true);
    expect(page.loadName()).toBe('Ann');
  });
});
