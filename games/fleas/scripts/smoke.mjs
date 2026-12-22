// Drives a few socket players through a round against a running server, and reports what the wire
// carried. Usage: node scripts/smoke.mjs [ws://localhost:8101] [players]
// Start a server on a private port first: PORT=18101 npx tsx server/src/index.ts
import { statsRun, wireLine } from '@tggame/base/smoke';

statsRun({
  defaultUrl: 'ws://localhost:8101',
  players: 3,
  done: (s) => !!s.roundResult,
  timeoutMs: 100_000,
  timeoutMsg: 'timed out waiting for a round to end',
  init: (c) => {
    c.at = 0;
    c.sipping = false;
  },
  onSnap: (m, _text, c) => {
    const now = Date.now();
    if (!m.me || now - c.at < 500) return;
    c.at = now;
    const a = Math.random() * Math.PI * 2;
    const [x, y] = [Math.round(Math.cos(a) * 100) / 100, Math.round(Math.sin(a) * 100) / 100];
    if (m.me.r === 'pet') {
      c.send({ type: 'in', x, y, f: 0 });
      c.send(Math.random() < 0.5 ? { type: 'scratch' } : { type: 'groom', x: 0, y: 0 });
      return;
    }
    c.sipping = !c.sipping;
    c.send({ type: 'in', x, y, f: m.me.on });
    c.send({ type: 'sip', on: c.sipping });
    if (m.me.on === 0) {
      const p = m.pets[0];
      const d = Math.hypot(p[0] - m.me.u, p[1] - m.me.v);
      c.send(d < 220 ? { type: 'jump', f: 1, x: 0, y: 0 } : { type: 'jump', f: 0, x: m.me.u + ((p[0] - m.me.u) / d) * 200, y: m.me.v + ((p[1] - m.me.v) / d) * 200 });
    }
  },
  report: (state, stats, secs) => {
    const r = state.roundResult;
    console.log(`round ${state.round} of ${state.rounds}: ${r?.bath ? 'bath time' : 'too itchy'}, ${r?.itch}% itchy after ${Math.round((r?.lastedMs ?? 0) / 1000)} s`);
    console.log(wireLine(stats, secs));
  },
  verdict: (state, stats, secs) => !!state.roundResult && stats.snaps / secs > 20,
});
