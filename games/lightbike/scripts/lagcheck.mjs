// Plays the real client in a headless Chrome against a running server, on a pretend slow line,
// and reports how often our own bike had to be put back. Usage:
//
//   node scripts/lagcheck.mjs 'http://localhost:18096/?lag=125&jitter=20' [seconds] [bots]
//
// Start a private server first, with the client built to a scratch directory:
//   npx vite build --outDir <scratch> --emptyOutDir
//   PORT=18096 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
// Add &stall=300 to the address for the second run. SHOT=file.png saves a picture of the ride;
// VERBOSE=1 says what the page shows, once a second. Exits non-zero when the bike was put back
// more often than `MAX_PER_MIN` (default 6) times a minute of riding.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const address = process.argv[2] ?? 'http://localhost:18096/?lag=125&jitter=20';
const seconds = Number(process.argv[3] ?? 60);
const bots = Number(process.argv[4] ?? 3);
const maxPerMin = Number(process.env.MAX_PER_MIN ?? 6);
const chromeBin = process.env.CHROME ?? 'google-chrome-stable';
const port = 9300 + Math.floor(Math.random() * 600);
const url = address + (address.includes('?') ? '&' : '?') + 'debug';

const profile = mkdtempSync(path.join(process.env.TMPDIR ?? tmpdir(), 'lagcheck-'));
const chrome = spawn(
  chromeBin,
  [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-sandbox', '--disable-gpu', '--mute-audio',
    '--window-size=1000,700', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank',
  ],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function quit(code) {
  chrome.kill();
  setTimeout(() => {
    rmSync(profile, { recursive: true, force: true });
    process.exit(code);
  }, 300);
}
process.on('SIGINT', () => quit(130));

/** The page's debugging socket, once Chrome is up. */
async function page() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const tab = list.find((t) => t.type === 'page');
      if (tab) return tab.webSocketDebuggerUrl;
    } catch {
      /* not listening yet */
    }
    await sleep(200);
  }
  throw new Error('Chrome did not start');
}

const ws = new WebSocket(await page());
await new Promise((ok, no) => (ws.once('open', ok), ws.once('error', no)));
let nextId = 0;
const waiting = new Map();
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.id && waiting.has(m.id)) {
    waiting.get(m.id)(m);
    waiting.delete(m.id);
  }
});
const cdp = (method, params = {}) =>
  new Promise((ok) => {
    const id = ++nextId;
    waiting.set(id, ok);
    ws.send(JSON.stringify({ id, method, params }));
  });
/** Run an expression in the page and hand back its value. */
async function js(expression) {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'page error');
  return r.result?.result?.value;
}
async function key(code) {
  const k = { code, key: code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: code.charCodeAt(3) };
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}

await cdp('Page.enable');
await cdp('Page.navigate', { url });
await sleep(1500);

// join, fill the table with bots, start
await js(`document.getElementById('name').value = 'Lagcheck'; document.getElementById('join-form').requestSubmit(); 1`);
await sleep(1500);
const click = (find) => js(`(() => { const b = [...document.querySelectorAll("button")].filter((k) => k.offsetParent).find(${find}); if (b && !b.disabled) { b.click(); return true; } return false; })()`);
for (let i = 0; i < bots; i++) {
  await click(`(b) => b.textContent.startsWith('+ ')`);
  await sleep(600);
}
// the lobby takes a moment to come down a slow line: keep trying until the match is on
let started = false;
for (let i = 0; i < 40 && !started; i++) {
  await click(`(b) => b.classList.contains('primary') && b.classList.contains('big')`);
  await sleep(500);
  started = (await js(`document.body.dataset.phase`)) !== 'lobby';
}
if (!started) {
  console.error('could not start a match (is somebody else at this table?)');
  quit(2);
}

/**
 * What the page knows, in one small object, and which way to turn if at all: away from whatever
 * is a few cells ahead (toward the longer run), and now and then for no reason, as people do.
 */
const LOOK = `(() => {
  const L = window.lightbikes;
  if (!L) return null;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const p = L.pred;
  const me = p ? p.own : (L.bikes.get(L.selfId) && !L.bikes.get(L.selfId).dead ? L.bikes.get(L.selfId) : null);
  const w = p ? p.w : L.w, h = p ? p.h : L.h;
  const cells = p ? p.cells : null;
  const phase = document.body.dataset.phase;
  const out = { phase, riding: !!me, put: p ? p.net.corrections : L.adopted, net: p ? { ...p.net } : null, turn: 0, round: p ? p.seq : L.seq };
  if (!me || phase !== 'play') return out;
  const free = (d) => {
    let n = 0, x = me.x, y = me.y;
    for (; n < 30; n++) {
      x += DX[d]; y += DY[d];
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || (cells && cells[y * w + x])) break;
    }
    return n;
  };
  const d = me.queue && me.queue.length ? me.queue[me.queue.length - 1].d : me.dir;
  const ahead = free(d), right = free((d + 1) % 4), left = free((d + 3) % 4);
  if (ahead < 6 && Math.max(left, right) > ahead) out.turn = right >= left ? 1 : -1;
  else if (Math.random() < 0.03 && Math.max(left, right) > 8) out.turn = right >= left ? 1 : -1;
  return out;
})()`;

const t0 = Date.now();
let ridingMs = 0;
let last = Date.now();
let lastTurn = 0;
let seen = null;
let rounds = new Set();
let turns = 0;
let lastSaid = 0;
let shot = false;
while (Date.now() - t0 < seconds * 1000) {
  const s = await js(LOOK);
  const now = Date.now();
  if (process.env.VERBOSE && now - lastSaid > 1000) {
    lastSaid = now;
    console.log(JSON.stringify(s), await js(`document.body.dataset.phase + ' | ' + (document.getElementById('join-error')?.textContent ?? '') + ' | ' + [...document.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()).join(',')`));
  }
  if (s) {
    seen = s;
    rounds.add(s.round);
    if (s.riding && s.phase === 'play') ridingMs += now - last;
    if (s.turn && now - lastTurn > 180) {
      lastTurn = now;
      turns++;
      await key(s.turn > 0 ? 'KeyE' : 'KeyQ');
    }
    // a picture of the ride, a few seconds in, when asked for one (SHOT=file.png)
    if (process.env.SHOT && !shot && ridingMs > 4000 && s.riding) {
      shot = true;
      const png = await cdp('Page.captureScreenshot', { format: 'png' });
      writeFileSync(process.env.SHOT, Buffer.from(png.result.data, 'base64'));
    }
    // the match is over: go again
    if (s.phase === 'finale') await click(`(b) => /again/i.test(b.textContent)`);
  }
  last = now;
  await sleep(40);
}

if (!seen) {
  console.error('the page never showed a floor (window.lightbikes missing: is ?debug on?)');
  quit(2);
} else {
  // the old client put the bike back once at the start of every round, by design
  const put = seen.net ? seen.put : Math.max(0, seen.put - rounds.size);
  const mins = ridingMs / 60000;
  const perMin = mins > 0 ? put / mins : 0;
  console.log(JSON.stringify({ address, ridingSeconds: Math.round(ridingMs / 1000), rounds: rounds.size, turns, putBack: put, perMinute: Number(perMin.toFixed(1)), net: seen.net }, null, 1));
  const ok = ridingMs > 5000 && perMin <= maxPerMin;
  console.log(ok ? 'OK' : ridingMs > 5000 ? `FAILED: put back ${perMin.toFixed(1)} times a minute (limit ${maxPerMin})` : 'FAILED: hardly rode at all');
  quit(ok ? 0 : 1);
}
