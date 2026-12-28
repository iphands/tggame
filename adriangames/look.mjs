#!/usr/bin/env node
// See a game the way a player does, next to the picture it should look like.
//
//   node adriangames/look.mjs <address> <out.png> [mock-up.png] [javascript to run first]
//   node adriangames/look.mjs http://localhost:8888/ adriangames/cats/tmp/look.png adriangames/cats/tmp/hands/cats/concept/final/room.png
//
// Writes ONE picture: the mock-up (when there is one), then the game on a phone, then on a laptop.
// Open it and compare. The javascript is for getting somewhere first, such as
// "document.querySelector('.start').click()"; the picture is taken a second and a half after it.
// CHROME names the browser when it is not found by itself.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const [address, out, mock, first] = process.argv.slice(2);
if (!address || !out) {
  console.error('node adriangames/look.mjs <address> <out.png> [mock-up.png] [javascript to run first]');
  process.exit(2);
}
const mockUp = mock ? readFileSync(mock) : null;

const names = [process.env.CHROME, 'google-chrome-stable', 'google-chrome', 'chromium-browser', 'chromium'].filter(Boolean);
const binary = names.find((name) => spawnSync('which', [name]).status === 0);
if (!binary) {
  console.error('No Chrome found: set CHROME to its binary');
  process.exit(2);
}

const profile = mkdtempSync(path.join(tmpdir(), 'look-'));
const env = { ...process.env };
delete env.DISPLAY; // the software GPU would try that screen, and then there is no WebGL
const chrome = spawn(binary, [
  // without the basic password store a page load can hang for good
  '--headless=new', '--password-store=basic', '--no-first-run', '--no-sandbox', '--mute-audio',
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { env, stdio: ['ignore', 'ignore', 'pipe'] });

async function quit(code, why) {
  if (why) console.error(why);
  if (chrome.exitCode === null) {
    const gone = new Promise((ok) => chrome.once('exit', ok));
    chrome.kill();
    await gone;
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  process.exit(code);
}
setTimeout(() => void quit(1, 'Gave up after 50 seconds'), 50_000);
process.on('SIGINT', () => void quit(130));

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

try {
  const port = await new Promise((ok) => {
    let said = '';
    chrome.stderr.on('data', (d) => {
      said += d;
      const m = /ws:\/\/[^:]+:(\d+)/.exec(said);
      if (m) ok(m[1]);
    });
  });
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl, { maxPayload: 1 << 28 });
  await new Promise((ok, no) => (ws.once('open', ok), ws.once('error', no)));
  let id = 0;
  const waiting = new Map();
  const wrong = new Set();
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') wrong.add(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') wrong.add(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  });
  const cdp = (method, params = {}) => new Promise((ok, no) => {
    waiting.set(++id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  for (const part of ['Page', 'Runtime', 'Log']) await cdp(`${part}.enable`);

  const size = (width, height, mobile) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const picture = async () => (await cdp('Page.captureScreenshot', { format: 'png' })).data;

  /** The game as it is on one screen. */
  async function visit(width, height, mobile) {
    await size(width, height, mobile);
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    const { errorText } = await cdp('Page.navigate', { url: address });
    if (errorText) throw new Error(`${address} did not open: ${errorText}`);
    await sleep(3000);
    if (first) {
      const { exceptionDetails: bad } = await cdp('Runtime.evaluate', { expression: first, awaitPromise: true });
      if (bad) throw new Error(`Your javascript failed: ${bad.exception?.description ?? bad.text}`);
      await sleep(1500);
    }
    return picture();
  }
  const phone = await visit(390, 844, true);
  const laptop = await visit(1280, 800, false);

  // ---- all of it on one page, and a picture of that
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
  await size(1900, 760, false);
  const { frameTree } = await cdp('Page.getFrameTree');
  const card = (title, data) => `<figure><figcaption>${title}</figcaption><img src="data:image/png;base64,${data}"></figure>`;
  await cdp('Page.navigate', { url: 'about:blank' });
  await cdp('Page.setDocumentContent', {
    frameId: frameTree.frame.id,
    html: `<style>body{margin:0;padding:10px;display:flex;gap:12px;align-items:start;font:600 20px system-ui;background:#fff}figure{margin:0;flex:none}figcaption{height:34px}img{display:block;max-height:700px;max-width:${mockUp ? 740 : 1300}px}</style>`
      + (mockUp ? card('MOCK-UP', mockUp.toString('base64')) : '') + card('GAME, phone', phone) + card('GAME, laptop', laptop),
  });
  await cdp('Runtime.evaluate', { expression: 'Promise.all([...document.images].map((i) => i.decode()))', awaitPromise: true });
  writeFileSync(out, Buffer.from(await picture(), 'base64'));
  console.log(`Wrote ${out}. Open it and compare.`);
  for (const w of wrong) console.log(`The page complained: ${w}`);
  ws.close();
  await quit(0);
} catch (e) {
  await quit(1, e instanceof Error ? e.message : String(e));
}
