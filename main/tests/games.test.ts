import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { DOWN, discover, discoverAll, parseManifest, probe, readHealth } from '../server/src/games.js';

describe('parseManifest', () => {
  it('reads a full manifest', () => {
    const g = parseManifest('tele', { title: 'Doodle Telephone', tagline: 'hi', port: 8092, accent: '#ffd23f', order: 3, phases: { lobby: 'Lobby open' } }, 'cover.svg');
    expect(g).toMatchObject({ id: 'tele', title: 'Doodle Telephone', port: 8092, accent: '#ffd23f', order: 3, cover: 'cover.svg' });
    expect(g?.phases).toEqual({ lobby: 'Lobby open' });
  });

  it('fills in what is optional', () => {
    expect(parseManifest('x', { title: 'X', port: 9000 })).toMatchObject({ tagline: '', players: '', accent: '#ffd23f', order: 1000, phases: {}, cover: '' });
  });

  it('knows a game that is kept off the shelf', () => {
    expect(parseManifest('x', { title: 'X', port: 9000, hidden: true })?.hidden).toBe(true);
    expect(parseManifest('x', { title: 'X', port: 9000, hidden: 'no' })?.hidden).toBe(false);
  });

  it('refuses a manifest without a title or a real port', () => {
    expect(parseManifest('x', { port: 9000 })).toBeNull();
    expect(parseManifest('x', { title: 'X' })).toBeNull();
    expect(parseManifest('x', { title: 'X', port: '9000' })).toBeNull();
    expect(parseManifest('x', { title: 'X', port: 70000 })).toBeNull();
    expect(parseManifest('x', null)).toBeNull();
    expect(parseManifest('../x', { title: 'X', port: 9000 })).toBeNull();
  });

  it('does not pass along an accent that is not a colour', () => {
    expect(parseManifest('x', { title: 'X', port: 9000, accent: 'red;}' })?.accent).toBe('#ffd23f');
  });
});

describe('readHealth', () => {
  it('counts people apart from bots', () => {
    expect(readHealth({ ok: true, phase: 'draw', players: 5, bots: 2, capacity: 16 })).toEqual({ up: true, phase: 'draw', humans: 3, bots: 2, capacity: 16 });
  });

  it('copes with a game that says little', () => {
    expect(readHealth({ ok: true })).toEqual({ up: true, phase: '', humans: 0, bots: 0, capacity: 0 });
  });

  it('treats anything else as down', () => {
    expect(readHealth({ ok: false, players: 3 })).toEqual(DOWN);
    expect(readHealth('nope')).toEqual(DOWN);
    expect(readHealth(null)).toEqual(DOWN);
  });
});

describe('discover', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
  const game = (dir: string, json: string, cover?: string) => {
    fs.mkdirSync(path.join(root, dir));
    fs.writeFileSync(path.join(root, dir, 'game.json'), json);
    if (cover) fs.writeFileSync(path.join(root, dir, cover), '');
  };
  beforeAll(() => {
    game('zeta', JSON.stringify({ title: 'Zeta', port: 9002, order: 1 }), 'cover.png');
    game('alpha', JSON.stringify({ title: 'Alpha', port: 9001, order: 2 }));
    game('broken', '{ not json');
    game('.hidden', JSON.stringify({ title: 'Hidden', port: 9003 }));
    fs.mkdirSync(path.join(root, 'not-a-game'));
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it('finds the games with a manifest, in their stated order', () => {
    expect(discover(root).map((g) => g.id)).toEqual(['zeta', 'alpha']);
  });

  it('notices a cover picture', () => {
    const [zeta, alpha] = discover(root);
    expect(zeta.cover).toBe('cover.png');
    expect(alpha.cover).toBe('');
  });

  it('returns nothing for a directory that is not there', () => {
    expect(discover(path.join(root, 'nowhere'))).toEqual([]);
  });
});

describe('discoverAll', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-both-'));
  const games = path.join(root, 'games');
  const game = (dir: string, manifest: object) => {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'game.json'), JSON.stringify(manifest));
  };
  beforeAll(() => {
    game('games/slurp', { title: 'Slurp', port: 9001, order: 1 });
    game('games/tele', { title: 'Tele', port: 9002, order: 3 });
    game('adriangames/soft', { title: 'Soft', port: 9003, order: 2 });
    game('adriangames/slurp', { title: 'Not Slurp', port: 9004 });
    game('adriangames/copy', { title: 'Copy', port: 9002 });
    game('adriangames/greedy', { title: 'Greedy', port: 8081 });
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it("puts Adrian's games among the others and says which are hers", () => {
    expect(discoverAll(games, [8081]).games.map((g) => [g.id, g.by])).toEqual([['slurp', ''], ['soft', 'adrian'], ['tele', '']]);
  });

  it('knows where each one is', () => {
    expect(discoverAll(games).games.find((g) => g.id === 'soft')?.dir).toBe(path.join(root, 'adriangames', 'soft'));
  });

  it("never lets one of hers take another game's name or port, or the landing page's", () => {
    const { games: all, refused } = discoverAll(games, [8081]);
    expect(all.find((g) => g.id === 'slurp')?.title).toBe('Slurp');
    expect(refused).toHaveLength(3);
    expect(refused.join()).toMatch(/copy: port 9002 already belongs to tele/);
    expect(refused.join()).toMatch(/greedy: port 8081 already belongs to the landing page/);
    expect(refused.join()).toMatch(/slurp: there is already a game called slurp/);
  });
});

describe('probe', () => {
  let server: http.Server;
  let port = 0;
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/health') res.end(JSON.stringify({ ok: true, phase: 'lobby', players: 2, bots: 1 }));
      else res.writeHead(404).end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => server.close());

  it('reports a running game', async () => {
    expect(await probe(port)).toEqual({ up: true, phase: 'lobby', humans: 1, bots: 1, capacity: 0 });
  });

  it('reports a port nobody listens on as down', async () => {
    const free = port;
    await new Promise((done) => server.close(done));
    expect(await probe(free)).toEqual(DOWN);
  });
});

describe('the games in this repo', () => {
  const games = discover(path.resolve(__dirname, '..', '..', 'games'));

  it('are all found, each with a cover', () => {
    expect(games.length).toBeGreaterThanOrEqual(4);
    for (const g of games) expect(g.cover, g.id).not.toBe('');
  });

  it('each have their own port, clear of the landing page', () => {
    const ports = games.map((g) => g.port);
    expect(new Set(ports).size).toBe(ports.length);
    expect(ports).not.toContain(8081);
    for (const p of ports) expect(p).toBeGreaterThanOrEqual(8090);
  });

  it('listen on the port their manifest states', () => {
    for (const g of games) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'games', g.id, 'server', 'src', 'index.ts'), 'utf8');
      expect(src, g.id).toContain(`process.env.PORT ?? ${g.port})`);
    }
  });
});

describe("Adrian's games", () => {
  const { games, refused } = discoverAll(path.resolve(__dirname, '..', '..', 'games'), [8081]);
  const hers = games.filter((g) => g.by === 'adrian');

  it('each have a name and a port of their own', () => {
    expect(refused).toEqual([]);
  });

  it('on the shelf have a cover', () => {
    for (const g of hers) if (!g.hidden) expect(g.cover, g.id).not.toBe('');
  });

  it('listen on the port their manifest states', () => {
    for (const g of hers) {
      expect(fs.readFileSync(path.join(g.dir, 'server', 'src', 'index.ts'), 'utf8'), g.id).toContain(`process.env.PORT ?? ${g.port})`);
    }
  });
});
