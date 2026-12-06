import { describe, expect, it } from 'vitest';
import { gameNightUrl } from '../src/client/gameNight.js';

const loc = (pathname: string, host = 'play.example.org', protocol = 'https:') => ({ protocol, host, pathname });

describe('the way back to the Game Night shelf', () => {
  it('is the root of the origin that proxies the game', () => {
    expect(gameNightUrl(loc('/play/spoons/'))).toBe('https://play.example.org/');
  });

  it('is still the root from a file inside the game', () => {
    expect(gameNightUrl(loc('/play/spoons/index.html'))).toBe('https://play.example.org/');
  });

  it('keeps the port when the shelf is not on the default one', () => {
    expect(gameNightUrl(loc('/play/runner/', 'localhost:8181', 'http:'))).toBe('http://localhost:8181/');
  });

  it('is nothing when the game serves itself, or on the dev server', () => {
    expect(gameNightUrl(loc('/'))).toBeNull();
    expect(gameNightUrl(loc('/index.html', 'localhost:8094', 'http:'))).toBeNull();
    expect(gameNightUrl(loc('/', 'localhost:5177', 'http:'))).toBeNull();
  });

  it('is nothing for a path that only looks like the shelf', () => {
    expect(gameNightUrl(loc('/playful/'))).toBeNull();
    expect(gameNightUrl(loc('/play/'))).toBeNull();
  });
});