import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
let child: ChildProcess;
let port = 0;

async function freePort(): Promise<number> {
  const probe = net.createServer().listen(0);
  await once(probe, 'listening');
  const found = (probe.address() as net.AddressInfo).port;
  probe.close();
  await once(probe, 'close');
  return found;
}

const health = (): Promise<Response> => fetch(`http://127.0.0.1:${port}/health`);

/** Opens a socket by hand and sends it one text frame of 2000 bytes, past the server's limit. */
async function oversizedFrame(): Promise<string> {
  const socket = net.connect(port, '127.0.0.1');
  let heard = '';
  socket.on('data', (d) => (heard += d.toString('latin1')));
  socket.on('error', () => {});
  await once(socket, 'connect');
  socket.write(
    'GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
      'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
  );
  await new Promise((r) => setTimeout(r, 150));
  // FIN + text, masked, 16-bit length 2000, a mask of zeros
  socket.write(Buffer.concat([Buffer.from([0x81, 0xfe, 0x07, 0xd0, 0, 0, 0, 0]), Buffer.alloc(2000, 'x')]));
  await new Promise((r) => setTimeout(r, 250));
  socket.destroy();
  return heard;
}

beforeAll(async () => {
  port = await freePort();
  child = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STATIC_DIR: path.join(ROOT, 'client') },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await health().then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('the server never answered /health');
}, 15_000);

afterAll(() => {
  child?.kill();
});

describe('the server', () => {
  it('opens no socket, and an oversized message does not take it down', async () => {
    expect(await oversizedFrame()).not.toContain('101 Switching Protocols');
    expect(child.exitCode).toBeNull();
    expect((await health()).ok).toBe(true);
  });

  it('sends the safety headers with the page and its files', async () => {
    for (const file of ['', 'styles.css']) {
      const res = await fetch(`http://127.0.0.1:${port}/${file}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    }
  });
});
