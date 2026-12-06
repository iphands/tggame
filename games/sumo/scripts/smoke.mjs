// Drives a few socket players through a match against a running server, and reports what the
// wire carried. Usage: node scripts/smoke.mjs [ws://localhost:8099] [players]
// Start a server on a private port first: PORT=8199 npx tsx server/src/index.ts
import WebSocket from 'ws';

const url = process.argv[2] ?? 'ws://localhost:8099';
const players = Number(process.argv[3] ?? 3);

const stats = { snaps: 0, snapBytes: 0, maxSnap: 0, states: 0, t0: 0 };
let done = false;

function client(name, lead) {
  const ws = new WebSocket(url);
  const me = { id: '', state: null, lastAim: 0, lastDash: 0 };
  const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  ws.on('open', () => send({ type: 'join', name }));
  ws.on('message', (raw) => {
    const text = raw.toString();
    const m = JSON.parse(text);
    if (m.type === 'welcome') me.id = m.selfId;
    else if (m.type === 'state') {
      me.state = m.state;
      if (lead) stats.states++;
      if (lead && m.state.phase === 'lobby' && m.state.hostId === me.id && m.state.players.length >= players) {
        if (!m.state.players.some((p) => p.bot)) send({ type: 'addBot' });
        else send({ type: 'start' });
      }
      if (lead && m.state.phase === 'finale') finish(m.state);
    } else if (m.type === 'snap') {
      if (lead) {
        if (!stats.t0) stats.t0 = Date.now();
        stats.snaps++;
        stats.snapBytes += text.length;
        stats.maxSnap = Math.max(stats.maxSnap, text.length);
      }
      // steer at the nearest rival, and dash when it is close and ready
      const own = m.bodies.find((b) => b[0] === me.id);
      if (!own) return;
      const now = Date.now();
      if (now - me.lastAim >= 100) {
        me.lastAim = now;
        let best = null;
        let bd = Infinity;
        for (const b of m.bodies) {
          if (b[0] === me.id) continue;
          const d = Math.hypot(b[1] - own[1], b[2] - own[2]);
          if (d < bd) [bd, best] = [d, b];
        }
        // no rival in the ring: the middle of it
        send({ type: 'aim', x: best ? best[1] : 600, y: best ? best[2] : 600 });
      }
      if (m.cd === 0 && own[8] === 1 && now - me.lastDash >= 2400 && Math.random() < 0.4) {
        me.lastDash = now;
        send({ type: 'dash' });
      }
    }
  });
  ws.on('error', (e) => {
    console.error(`${name}: ${e.message}`);
    process.exit(1);
  });
  return ws;
}

function finish(state) {
  if (done) return;
  done = true;
  const secs = (Date.now() - stats.t0) / 1000;
  console.log(`phase ${state.phase}${state.result ? `, result ${JSON.stringify(state.result)}` : ''}`);
  console.log(
    `${stats.snaps} snapshots in ${secs.toFixed(1)} s = ${(stats.snaps / secs).toFixed(1)}/s; mean ${Math.round(stats.snapBytes / stats.snaps)} bytes, largest ${stats.maxSnap}; ${((stats.snapBytes / secs) * 8 / 1000).toFixed(0)} kbit/s per player`,
  );
  console.log(`${stats.states} state messages`);
  const ok = !!state.result && stats.snaps / secs > 20;
  console.log(ok ? 'OK' : 'FAILED');
  process.exit(ok ? 0 : 1);
}

for (let i = 0; i < players; i++) setTimeout(() => client(`Smoke${i + 1}`, i === 0), i * 150);
setTimeout(() => {
  console.error('timed out');
  process.exit(1);
}, 300_000);
