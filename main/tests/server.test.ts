import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';

const MAIN = path.resolve(__dirname, '..');

/** A port nobody is on, for the landing server itself and for a game that is down. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
}

async function until(cond: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe('the landing page server', () => {
  let child: ChildProcess;
  let landingPort = 0;
  let stdout = '';
  let stderr = '';
  let stub: http.Server;
  let stubWss: WebSocketServer;
  let stubPort = 0;
  let deadPort = 0;
  let stubHits = 0;
  let gamesDir = '';
  let staticDir = '';

  beforeAll(async () => {
    // A game that is up: /health says so, and anything else comes back marked as the stub's.
    stub = http.createServer((req, res) => {
      if (req.url === '/health') {
        stubHits++;
        res.end(JSON.stringify({ ok: true, phase: 'draw', players: 5, bots: 2, capacity: 16 }));
        return;
      }
      if (req.method === 'POST' && req.url === '/echo') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => res.end(`echo:${body}`));
        return;
      }
      if (req.url === '/dies') {
        res.writeHead(200, { 'content-length': 1000 });
        res.write('half', () => res.destroy());
        return;
      }
      res.end(`stub:${req.url}`);
    });
    await new Promise<void>((done) => stub.listen(0, '127.0.0.1', done));
    stubPort = (stub.address() as AddressInfo).port;
    stubWss = new WebSocketServer({ server: stub });
    stubWss.on('connection', (ws) => ws.on('message', (m) => ws.send(m)));

    deadPort = await freePort(); // a game nobody serves
    gamesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-games-'));
    staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-static-'));
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<html>landing</html>');

    fs.mkdirSync(path.join(gamesDir, 'beta'));
    fs.writeFileSync(
      path.join(gamesDir, 'beta', 'game.json'),
      JSON.stringify({ title: 'Beta', tagline: 'the up one', port: stubPort, order: 2, phases: { draw: 'Drawing' } }),
    );
    fs.writeFileSync(path.join(gamesDir, 'beta', 'cover.svg'), '<svg>beta</svg>');
    fs.mkdirSync(path.join(gamesDir, 'gamma'));
    fs.writeFileSync(path.join(gamesDir, 'gamma', 'game.json'), JSON.stringify({ title: 'Gamma', port: deadPort, order: 1 }));

    // up, but kept off the shelf
    fs.mkdirSync(path.join(gamesDir, 'delta'));
    fs.writeFileSync(path.join(gamesDir, 'delta', 'game.json'), JSON.stringify({ title: 'Delta', port: stubPort, order: 3, hidden: true }));

    landingPort = await freePort();
    child = spawn('npx', ['tsx', 'server/src/index.ts'], {
      cwd: MAIN,
      env: { ...process.env, PORT: String(landingPort), GAMES_DIR: gamesDir, STATIC_DIR: staticDir },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout?.on('data', (c: Buffer) => (stdout += c));
    child.stderr?.on('data', (c: Buffer) => (stderr += c));
    await until(() => stdout.includes('listening'), 30_000, `the landing server to start\n${stderr}`);
  }, 40_000);

  afterAll(() => {
    child?.kill();
    stubWss?.close();
    stub?.close();
    if (gamesDir) fs.rmSync(gamesDir, { recursive: true, force: true });
    if (staticDir) fs.rmSync(staticDir, { recursive: true, force: true });
  });

  function req(method: string, urlPath: string, body?: string): Promise<{ status: number; headers: http.IncomingMessage['headers']; body: string }> {
    return new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port: landingPort, method, path: urlPath }, (res) => {
        let b = '';
        res.on('data', (c) => (b += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: b }));
      });
      r.on('error', reject);
      if (body !== undefined) r.write(body);
      r.end();
    });
  }

  it('says it is healthy', async () => {
    const { status, body } = await req('GET', '/health');
    expect(status).toBe(200);
    expect(JSON.parse(body)).toEqual({ ok: true });
  });

  it('lists the games in their order, with how each is doing', async () => {
    const { status, body } = await req('GET', '/api/games');
    expect(status).toBe(200);
    const listing = JSON.parse(body) as { games: Record<string, unknown>[] };
    expect(listing.games.map((g) => g.id)).toEqual(['gamma', 'beta']);
    const [gamma, beta] = listing.games;
    expect(gamma).toMatchObject({ up: false, humans: 0, bots: 0, cover: '', url: 'play/gamma/' });
    expect(beta).toMatchObject({
      title: 'Beta',
      up: true,
      phase: 'draw',
      humans: 3, // five players, two of them bots
      bots: 2,
      capacity: 16,
      cover: 'covers/beta',
      url: 'play/beta/',
    });
  });

  it('reuses one round of answers within the TTL, so many phones cost the games one request each', async () => {
    await new Promise((r) => setTimeout(r, 1600)); // past the last round's TTL
    stubHits = 0;
    await req('GET', '/api/games');
    const afterFirst = stubHits;
    expect(afterFirst).toBe(1); // the up game was asked; the down one refused the connection
    await req('GET', '/api/games');
    expect(stubHits).toBe(afterFirst);
  });

  it('sends /play/<game>/ on to the game, and its address on with it', async () => {
    const { status, body } = await req('GET', '/play/beta/some/path');
    expect(status).toBe(200);
    expect(body).toBe('stub:/some/path');
  });

  it('still plays a game that is kept off the shelf', async () => {
    const listing = JSON.parse((await req('GET', '/api/games')).body) as { games: Record<string, unknown>[] };
    expect(listing.games.some((g) => g.id === 'delta')).toBe(false);
    expect((await req('GET', '/play/delta/some/path')).body).toBe('stub:/some/path');
  });

  it('carries a request body through as well', async () => {
    const { body } = await req('POST', '/play/beta/echo', 'hello');
    expect(body).toBe('echo:hello');
  });

  it('adds the slash the game\'s relative links need', async () => {
    const { status, headers } = await req('GET', '/play/beta');
    expect(status).toBe(308);
    expect(headers.location).toBe('/play/beta/');
  });

  it('has nowhere for a game that is not there', async () => {
    const { status, body } = await req('GET', '/play/nosuch/');
    expect(status).toBe(404);
    expect(body).toContain('No such game');
  });

  it('says so gently for a game whose server is not running', async () => {
    const { status, body } = await req('GET', '/play/gamma/');
    expect(status).toBe(502);
    expect(body).toContain('is offline');
  });

  it('lets go of the visitor when a game dies half way through a page', async () => {
    const ended = new Promise<string>((resolve) => {
      http.get({ host: '127.0.0.1', port: landingPort, path: '/play/beta/dies' }, (res) => {
        res.resume();
        res.on('error', () => {});
        res.on('close', () => resolve(res.complete ? 'whole' : 'cut off'));
      });
    });
    expect(await ended).toBe('cut off');
    expect((await req('GET', '/health')).status).toBe(200);
  });

  it('plays a socket through to the game', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${landingPort}/play/beta/`);
    try {
      await new Promise((res, rej) => {
        ws.on('open', res);
        ws.on('error', rej);
      });
      const got = new Promise<string>((res) => ws.on('message', (m) => res(String(m))));
      ws.send('hi');
      expect(await got).toBe('hi');
    } finally {
      ws.close();
    }
  });

  it('serves a game\'s cover and nothing else under /covers/', async () => {
    const ok = await req('GET', '/covers/beta');
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toBe('image/svg+xml');
    expect(ok.body).toBe('<svg>beta</svg>');
    expect((await req('GET', '/covers/gamma')).status).toBe(404); // that game has no cover
    expect((await req('GET', '/covers/nosuch')).status).toBe(404);
  });

  it('serves the page, and the page alone', async () => {
    const home = await req('GET', '/');
    expect(home.status).toBe(200);
    expect(home.body).toBe('<html>landing</html>');
    expect((await req('GET', '/nope.js')).status).toBe(404);
    // a route that tries to climb out of the static directory is turned away at the door
    expect((await req('GET', '/..%2Fsecret.js')).status).toBe(403);
  });

  it('takes what a page trapped and puts it in the log', async () => {
    const { status } = await req('POST', '/__errors', JSON.stringify({ text: 'boom', page: '/play/beta/', ua: 'agent' }));
    expect(status).toBe(204);
    await until(() => stdout.includes('[page-error] boom'), 5000, 'the trapped error in the log');
    expect(stdout).toContain('[page-error] boom | /play/beta/ | agent');
  });

  it('serves the fonts it names and nothing else under /fonts/', async () => {
    const ok = await req('GET', '/fonts/chewy.woff2');
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toBe('font/woff2');
    expect((await req('GET', '/fonts/nope.woff2')).status).toBe(404);
  });
});
