// The lag run: play a game's real page in a headless Chrome against a running server, on a
// pretend slow line, and say how often the player's own body had to be put right.
//
// Each party game has a small driver (`games/<game>/scripts/lagcheck.mjs`) that calls `lagcheck`
// with a page expression (`look`) saying what the page knows and which keys to press. This file
// is the rest: Chrome and its debugging socket, joining through the party shell, bots, starting,
// the loop, the report and the verdict.
//
//   node scripts/lagcheck.mjs 'http://localhost:18096/?lag=125&jitter=20' [seconds] [bots]
//
// Start a private server first, with the client built to a scratch directory:
//   npx vite build --outDir <scratch> --emptyOutDir
//   PORT=18096 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
// Run it again with &stall=300 on the address (and restart the server between runs). The page
// gets `&debug` added, which is what makes it put its floor on `window`.
//
// Environment: MAX_PER_MIN (corrections a minute of play allowed, default 6), CHROME (the
// binary), SHOT=file.png (a picture a few seconds in), VERBOSE=1 (what the page shows, once a
// second), TMPDIR (where Chrome's throwaway profile goes), GL=1 (the page's WebGL drawing: Chrome
// is given a software GPU instead of none and the page `&gl=force`, and the run fails if the play
// screen was not marked `gl`, which is how a game says the GPU drew it; without it the page is
// told `&gl=0`, and the run fails if it was).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What Chrome wants to know of a key, from its `code` ('KeyE', 'Space', 'ShiftLeft', 'ArrowUp', 'Enter'). */
function keyOf(code) {
  const named = { Space: [' ', 32], Enter: ['Enter', 13], ShiftLeft: ['Shift', 16], ShiftRight: ['Shift', 16], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40] }[code];
  if (named) return { code, key: named[0], windowsVirtualKeyCode: named[1] };
  if (/^Key[A-Z]$/.test(code)) return { code, key: code[3].toLowerCase(), windowsVirtualKeyCode: code.charCodeAt(3) };
  throw new Error(`lagcheck: no such key: ${code}`);
}

/**
 * @param {object} o
 * @param {string} o.name the game, for messages
 * @param {string} o.defaultAddress the page, when none is given on the command line
 * @param {string} o.look a page expression giving null (nothing to see yet) or
 *   `{ phase, riding, put, round, net?, tap?, hold? }`: `riding` while the player's own body is in
 *   play, `put` how often it has been put right so far, `round` anything that changes with each
 *   round, `net` whatever else belongs in the report, `tap` key codes to press and let go now,
 *   `hold` every key code that should be down right now (the rest are let go).
 * @param {number} [o.tapGapMs] the least time between two taps
 * @param {RegExp} [o.again] what the button that starts the next match says, on the screen after one
 * @param {(page: object) => Promise<void>} [o.setup] after the join, before the bots
 * @param {(seen: object, totals: object) => { ok: boolean, why?: string }} [o.verdict] instead of "put right at most MAX_PER_MIN times a minute"
 */
export async function lagcheck({ name, defaultAddress, look, tapGapMs = 180, pollMs = 40, minRidingMs = 5000, again = /again|another/i, setup, verdict }) {
  const address = process.argv[2] ?? defaultAddress;
  const seconds = Number(process.argv[3] ?? 60);
  const bots = Number(process.argv[4] ?? 3);
  const maxPerMin = Number(process.env.MAX_PER_MIN ?? 6);
  const port = 9300 + Math.floor(Math.random() * 600);
  const gl = !!process.env.GL;
  // (the page is told which drawing to use either way: left to itself it takes WebGL where it can)
  const url = address + (address.includes('?') ? '&' : '?') + 'debug' + (gl ? '&gl=force' : '&gl=0');

  const profile = mkdtempSync(path.join(process.env.TMPDIR ?? tmpdir(), 'lagcheck-'));
  const chrome = spawn(
    process.env.CHROME ?? 'google-chrome-stable',
    [
      '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-sandbox', '--mute-audio',
      // no GPU at all, or (for a page that draws with WebGL) one in software: a headless Chrome has no other
      ...(gl ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] : ['--disable-gpu']),
      '--window-size=1000,700', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const quit = (code) => {
    chrome.kill();
    setTimeout(() => {
      rmSync(profile, { recursive: true, force: true });
      process.exit(code);
    }, 300);
    return new Promise(() => {});
  };
  process.on('SIGINT', () => quit(130));
  // whatever ends this script (an error in a driver, say) ends its browser too
  process.on('exit', () => chrome.kill());

  // ---- the page's debugging socket
  let socketUrl = '';
  for (let i = 0; i < 50 && !socketUrl; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      socketUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? '';
    } catch {
      /* not listening yet */
    }
    if (!socketUrl) await sleep(200);
  }
  if (!socketUrl) {
    console.error('Chrome did not start (set CHROME to its binary)');
    await quit(2);
  }
  const ws = new WebSocket(socketUrl);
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

  /** What a driver may do with the page. */
  const down = new Set();
  const page = {
    sleep,
    /** Run an expression in the page and hand back its value. */
    async js(expression) {
      const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'page error');
      return r.result?.result?.value;
    },
    /** Click the first button on show that `find` (a page function of the button) picks. False when there is none to click. */
    click: (find) => page.js(`(() => { const b = [...document.querySelectorAll("button")].filter((k) => k.offsetParent).find(${find}); if (b && !b.disabled) { b.click(); return true; } return false; })()`),
    /** Press a key and let it go. */
    async tap(code) {
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...keyOf(code) });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...keyOf(code) });
    },
    /** Have exactly these keys down. */
    async hold(codes) {
      for (const code of [...down]) {
        if (codes.includes(code)) continue;
        down.delete(code);
        await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...keyOf(code) });
      }
      for (const code of codes) {
        if (down.has(code)) continue;
        down.add(code);
        await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...keyOf(code) });
      }
    },
    async shot(file) {
      const png = await cdp('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(png.result.data, 'base64'));
    },
  };
  const start = () => page.click(`(b) => b.classList.contains('primary') && b.classList.contains('big')`);
  const phase = () => page.js(`document.body.dataset.phase`);

  // ---- join through the party shell, fill the table with bots, start
  await cdp('Page.enable');
  await cdp('Page.navigate', { url });
  await sleep(1500);
  await page.js(`document.getElementById('name').value = 'Lagcheck'; document.getElementById('join-form').requestSubmit(); 1`);
  await sleep(1500);
  await setup?.(page);
  for (let i = 0; i < bots; i++) {
    await page.click(`(b) => b.textContent.startsWith('+ ')`);
    await sleep(600);
  }
  // the lobby takes a moment to come down a slow line: keep trying until the match is on
  let started = false;
  for (let i = 0; i < 40 && !started; i++) {
    await start();
    await sleep(500);
    started = (await phase()) !== 'lobby';
  }
  if (!started) {
    console.error(`${name}: could not start a match (is somebody else at this table?)`);
    await quit(2);
  }

  // ---- play
  const t0 = Date.now();
  const rounds = new Set();
  let ridingMs = 0;
  let last = Date.now();
  let lastTap = 0;
  let lastSaid = 0;
  let lastNudge = 0;
  let taps = 0;
  let shot = false;
  let seen = null;
  let drawnByGl = false;
  let lastAsked = 0;
  while (Date.now() - t0 < seconds * 1000) {
    const s = await page.js(look);
    const now = Date.now();
    if (process.env.VERBOSE && now - lastSaid > 1000) {
      lastSaid = now;
      console.log(JSON.stringify(s), await page.js(`document.body.dataset.phase + ' | ' + (document.getElementById('join-error')?.textContent ?? '') + ' | ' + [...document.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()).join(',')`));
    }
    if (s) {
      seen = s;
      rounds.add(s.round);
      if (s.riding) ridingMs += now - last;
      if (s.riding && !drawnByGl && now - lastAsked > 1000) {
        lastAsked = now;
        drawnByGl = await page.js(`!!document.querySelector('.screen.play.gl')`);
      }
      await page.hold(s.riding ? (s.hold ?? []) : []);
      if (s.riding && s.tap?.length && now - lastTap > tapGapMs) {
        lastTap = now;
        taps += s.tap.length;
        for (const code of s.tap) await page.tap(code);
      }
      if (process.env.SHOT && !shot && ridingMs > 4000 && s.riding) {
        shot = true;
        await page.shot(process.env.SHOT);
      }
      // the match is over, or we are back in the lobby: go again
      if (now - lastNudge > 700 && (s.phase === 'finale' || s.phase === 'lobby')) {
        lastNudge = now;
        if (s.phase === 'finale') await page.click(`(b) => ${again}.test(b.textContent)`);
        else await start();
      }
    }
    last = now;
    await sleep(pollMs);
  }
  await page.hold([]);

  if (!seen) {
    console.error(`${name}: the page never showed its floor (is the ?debug hook there?)`);
    await quit(2);
  }
  const perMin = ridingMs > 0 ? seen.put / (ridingMs / 60000) : 0;
  const totals = { address, ridingSeconds: Math.round(ridingMs / 1000), rounds: rounds.size, taps, putRight: seen.put, perMinute: Number(perMin.toFixed(1)), drawnBy: drawnByGl ? 'gl' : '2d' };
  console.log(JSON.stringify({ ...totals, net: seen.net ?? null }, null, 1));
  let result = { ok: perMin <= maxPerMin, why: `put right ${perMin.toFixed(1)} times a minute (limit ${maxPerMin})` };
  if (verdict) result = verdict(seen, { ...totals, maxPerMin });
  if (ridingMs <= minRidingMs) result = { ok: false, why: 'hardly played at all' };
  else if (gl && !drawnByGl) result = { ok: false, why: 'asked for WebGL, but the page drew in 2D' };
  else if (!gl && drawnByGl) result = { ok: false, why: 'asked for the 2D drawing, but the page drew with WebGL' };
  console.log(result.ok ? 'OK' : `FAILED: ${result.why}`);
  await quit(result.ok ? 0 : 1);
}
