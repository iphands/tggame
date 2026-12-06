// The parts the smoke scripts of the nine games share: a socket client that joins and remembers
// what it was sent, the platformer handshake, and the run-a-whole-match-and-count-the-wire
// skeleton the four realtime games use. Each game keeps its own scenario, steering and verdict;
// this file is only the plumbing, so a game's scripts/smoke.mjs is its story and nothing else.
//
//   import { openClient, connectUntil, statsRun, until, check, fail, sleep } from '@tggame/base/smoke';
//
// Start a private server first (PORT=18xxx npx tsx server/src/index.ts), then run the game's
// driver: node scripts/smoke.mjs [ws://localhost:8xxx] [players] [extra...]
import WebSocket from 'ws';

export { WebSocket };

// ---- the little things every scenario needs

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function fail(msg) {
  console.error('FAIL:', msg);
  process.exit(1);
}

export function check(ok, msg) {
  if (!ok) fail(msg);
  console.log('ok  ', msg);
}

/** Wait for `cond()` to hold, saying what is being waited for; fails after `ms`. */
export async function until(what, cond, ms = 5000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) fail(`timed out waiting for ${what}`);
    await sleep(15);
  }
}

// ---- one socket, one player

/**
 * Opens a client that joins (with an optional seat `token`) and remembers the essentials: `id`,
 * `token`, `state` and `task`. Everything else the protocol carries goes to `onMessage(c, m)`,
 * which is also where a game's own tracking lives (shouts, canvas, pages, a raw log); `init(c)`
 * seeds that tracking before the first message can arrive.
 * `ready` resolves once the socket is open and the join is away, and rejects on a socket error.
 */
export function openClient(url, name, { token, init, onMessage } = {}) {
  const c = { name, ws: new WebSocket(url), id: '', token: null, state: null, task: null };
  init?.(c);
  c.send = (m) => c.ws.readyState === 1 && c.ws.send(JSON.stringify(m));
  c.ws.on('open', () => c.send({ type: 'join', name, token }));
  c.ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === 'welcome') [c.id, c.token] = [m.selfId, m.token];
    else if (m.type === 'task') c.task = m.task;
    else if (m.type === 'state') c.state = m.state;
    onMessage?.(c, m);
  });
  c.ready = new Promise((res, rej) => {
    c.ws.on('open', res);
    c.ws.on('error', rej);
  });
  return c;
}

/**
 * Connects and waits for the first snapshot that is really this player's: a `welcome`, then a
 * snapshot carrying their own `selfId` (a snapshot sent before the join was handled carries
 * none). The client is `{ ws, send, welcome, last, fx }`; `onMessage(c, msg)` sees every
 * message, for a game's own tracking (fx kinds, the scroll edge).
 */
export function connectUntil(url, name, { onMessage, timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const c = { ws, welcome: null, last: null, fx: [], send: (m) => ws.send(JSON.stringify(m)) };
    ws.on('open', () => c.send({ type: 'join', name }));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'welcome') c.welcome = msg;
      if (msg.type === 'snapshot') {
        c.last = msg;
        c.fx.push(...msg.fx);
      }
      onMessage?.(c, msg);
    });
    ws.on('error', reject);
    const deadline = Date.now() + timeoutMs;
    (function poll() {
      if (c.welcome && c.last && c.last.selfId === c.welcome.selfId) return resolve(c);
      if (Date.now() > deadline) return reject(new Error('timeout waiting for welcome + snapshot'));
      setTimeout(poll, 20);
    })();
  });
}

// ---- run a whole match and count the wire

/** The line the realtime games report snapshots with: rate, mean and largest, and the bit rate. */
export function wireLine(stats, secs) {
  return (
    `${stats.snaps} snapshots in ${secs.toFixed(1)} s = ${(stats.snaps / secs).toFixed(1)}/s; ` +
    `mean ${Math.round(stats.snapBytes / stats.snaps)} bytes, largest ${stats.maxSnap}; ` +
    `${((stats.snapBytes / secs) * 8 / 1000).toFixed(0)} kbit/s per player`
  );
}

/**
 * Joins `players` sockets (staggered, the first one leading), lets the host fill the table and
 * start, plays until the match is over, and reports what the wire carried. Counting is the
 * kit's: the lead's `state` messages and `snap` bytes and sizes (`stats.t0` is the first
 * snapshot). Everything else is the game's:
 *
 * @param {object} o
 * @param {string} o.defaultUrl the server, when none is given on the command line
 * @param {number} [o.players=3] socket players, when none is given
 * @param {number} [o.staggerMs=150] the gap between joins; 0 joins them all at once
 * @param {number} [o.timeoutMs=300000] after this long without a result, fail
 * @param {string} [o.timeoutMsg='timed out'] what the timeout says
 * @param {object} [o.stats] the game's own counters, seeded alongside the kit's (which also
 *   carries `players`, the number that was played with)
 * @param {(c: object) => void} [o.init] a game's per-socket fields (steering memory, caches)
 * @param {(state: object, c: object) => void} [o.lobby] what the lead sends while the table is
 *   full in the lobby; defaults to addBot when no bot sits, start otherwise
 * @param {(state: object) => boolean} [o.done] when the match is over; defaults to `finale`
 * @param {(m: object, text: string, c: object, lead: boolean, stats: object) => void} [o.onMessage]
 *   every message of every socket, after the kit's own handling (extra message types, lead-only
 *   logs); `stats` is the kit's counter object
 * @param {(m: object, text: string, c: object, lead: boolean, stats: object) => void} [o.onSnap]
 *   every snapshot of every socket (the game's steering)
 * @param {(state: object, stats: object, secs: number) => void} o.report prints the result
 * @param {(state: object, stats: object, secs: number) => boolean} [o.verdict] OK or FAILED;
 *   defaults to true
 * @param {boolean} [o.sayVerdict=true] print the OK/FAILED line at all
 */
export function statsRun(o) {
  const url = process.argv[2] ?? o.defaultUrl;
  const players = Number(process.argv[3] ?? o.players ?? 3);
  // `players` rides along in stats so a verdict can use it without reading argv again
  const stats = { players, snaps: 0, snapBytes: 0, maxSnap: 0, states: 0, t0: 0, ...o.stats };
  const sockets = [];
  let over = false;

  const lobby =
    o.lobby ??
    ((s, c) => {
      if (!s.players.some((p) => p.bot)) c.send({ type: 'addBot' });
      else c.send({ type: 'start' });
    });
  const done = o.done ?? ((s) => s.phase === 'finale');

  function finish(state) {
    if (over) return;
    over = true;
    const secs = (Date.now() - stats.t0) / 1000;
    o.report?.(state, stats, secs);
    const ok = o.verdict ? o.verdict(state, stats, secs) : true;
    for (const ws of sockets) ws.close();
    if (o.sayVerdict !== false) console.log(ok ? 'OK' : 'FAILED');
    process.exit(ok ? 0 : 1);
  }

  function client(name, lead) {
    const ws = new WebSocket(url);
    const c = { name, ws, lead, id: '', state: null };
    c.send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
    o.init?.(c);
    sockets.push(ws);
    ws.on('open', () => c.send({ type: 'join', name }));
    ws.on('message', (raw) => {
      const text = raw.toString();
      const m = JSON.parse(text);
      if (m.type === 'welcome') c.id = m.selfId;
      else if (m.type === 'state') {
        c.state = m.state;
        if (lead) {
          stats.states++;
          const s = m.state;
          if (s.phase === 'lobby' && s.hostId === c.id && s.players.length >= players) lobby(s, c);
          if (done(s)) finish(s);
        }
      } else if (m.type === 'snap') {
        if (lead) {
          if (!stats.t0) stats.t0 = Date.now();
          stats.snaps++;
          stats.snapBytes += text.length;
          stats.maxSnap = Math.max(stats.maxSnap, text.length);
        }
        o.onSnap?.(m, text, c, lead, stats);
      }
      o.onMessage?.(m, text, c, lead, stats);
    });
    ws.on('error', (e) => {
      console.error(`${name}: ${e.message}`);
      process.exit(1);
    });
    return ws;
  }

  for (let i = 0; i < players; i++) setTimeout(() => client(`Smoke${i + 1}`, i === 0), i * (o.staggerMs ?? 150));
  setTimeout(() => {
    console.error(o.timeoutMsg ?? 'timed out');
    process.exit(1);
  }, o.timeoutMs ?? 300_000);
}
