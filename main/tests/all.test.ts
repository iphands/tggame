import { afterEach, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

const MAIN = path.resolve(__dirname, '..');
/** tsx itself, not npx: the launcher is then stopped by the kill that is meant for it. */
const TSX = path.resolve(MAIN, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
}

const up = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port, path: '/health', agent: false }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    }).on('error', () => resolve(false));
  });

/** A stand-in for a game's server; `extra` runs once it is loaded. */
const SERVER = (extra = ''): string => `
const http = require('node:http');
http.createServer((q, r) => {
  if (q.url === '/die') process.exit(7);
  r.end('{"ok":true}');
}).listen(Number(process.env.PORT));
${extra}`;

type Site = { child: ChildProcess; out: () => string; add: (dir: string, code: string | null, port?: number) => void; start: (port: number) => void };
const open: { root: string; child?: ChildProcess }[] = [];

function site(): Site {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-all-'));
  const entry: { root: string; child?: ChildProcess } = { root };
  open.push(entry);
  let text = '';
  const s = {
    out: () => text,
    add(dir: string, code: string | null, port?: number) {
      const at = path.join(root, dir);
      fs.mkdirSync(path.join(at, 'dist', 'server', 'src'), { recursive: true });
      if (port) fs.writeFileSync(path.join(at, 'game.json'), JSON.stringify({ title: dir, port }));
      if (code !== null) fs.writeFileSync(path.join(at, 'dist', 'server', 'src', 'index.js'), code);
    },
    start(port: number) {
      const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port), GUEST_WAIT_MS: '20' };
      delete env.GAMES_DIR;
      s.child = entry.child = spawn(process.execPath, [TSX, path.join(MAIN, 'server', 'src', 'all.ts')], { cwd: path.join(root, 'main'), env, stdio: ['ignore', 'pipe', 'pipe'] });
      for (const stream of [s.child.stdout, s.child.stderr]) stream?.on('data', (c: Buffer) => (text += c));
    },
  } as Site;
  return s;
}

async function until(what: string, cond: () => boolean | Promise<boolean>, log: () => string): Promise<void> {
  const t0 = Date.now();
  while (!(await cond())) {
    if (Date.now() - t0 > 15_000) throw new Error(`timed out waiting for ${what}\n${log()}`);
    await new Promise((r) => setTimeout(r, 30));
  }
}

afterEach(async () => {
  for (const { root, child } of open.splice(0)) {
    if (child && child.exitCode === null) {
      const gone = new Promise((r) => child.once('exit', r));
      child.kill('SIGTERM');
      await gone;
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('the launcher', () => {
  it("carries on when Adrian's games crash, will not start, or were never built", { timeout: 40_000 }, async () => {
    const [hub, ours, well, bad] = await Promise.all([freePort(), freePort(), freePort(), freePort()]);
    const s = site();
    s.add('main', SERVER());
    s.add('games/ours', SERVER(), ours);
    s.add('adriangames/well', SERVER(), well);
    s.add('adriangames/bad', 'throw new Error("oh no")', bad);
    s.add('adriangames/unbuilt', null, bad + 1);
    // ignores its PORT and reaches for one that is in use
    s.add('adriangames/greedy', `require('node:http').createServer().listen(${ours})`, bad + 2);
    s.start(hub);

    await until('the game that works', () => up(well), s.out);
    await until('the bad one to be given up', () => /\[bad\] WARNING: .*stays asleep/.test(s.out()), s.out);
    await until('the greedy one to be given up', () => /\[greedy\] WARNING: .*stays asleep/.test(s.out()), s.out);
    expect(s.out()).toMatch(/\[unbuilt\] WARNING: no build/);
    expect(s.out().match(/\[bad\] stopped .*starting it again/g)).toHaveLength(5);

    // a crash in the middle of the evening: it comes back, and nobody else went away
    await up(well); // still there
    http.get({ host: '127.0.0.1', port: well, path: '/die', agent: false }).on('error', () => {});
    await until('the crash', () => /\[well\] stopped \(7\)/.test(s.out()), s.out);
    await until('the game to be back', () => up(well), s.out);
    expect(await up(hub)).toBe(true);
    expect(await up(ours)).toBe(true);
    expect(s.child.exitCode).toBeNull();
  });

  it('stops the lot when one of the games in games/ stops', { timeout: 40_000 }, async () => {
    const [hub, ours, well] = await Promise.all([freePort(), freePort(), freePort()]);
    const s = site();
    s.add('main', SERVER());
    s.add('games/ours', SERVER(), ours);
    s.add('adriangames/well', SERVER(), well);
    s.start(hub);
    await until('everything', () => up(well), s.out);
    const gone = new Promise((r) => s.child.once('exit', r));
    http.get({ host: '127.0.0.1', port: ours, path: '/die', agent: false }).on('error', () => {});
    expect(await gone).toBe(1);
    expect(await up(hub)).toBe(false);
    expect(await up(well)).toBe(false);
  });
});
