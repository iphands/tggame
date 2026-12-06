// Drives a few socket players through a round against a running server, and reports what the
// wire carried. Usage: node scripts/smoke.mjs [ws://localhost:8197] [players] [last|escape]
// Start a server on a private port first: PORT=8197 npx tsx server/src/index.ts
import { statsRun } from '@tggame/base/smoke';

const mode = process.argv[4] ?? 'last';

statsRun({
  defaultUrl: 'ws://localhost:8197',
  players: 3,
  // everyone joins at once, and the report is the verdict: no OK/FAILED line
  staggerMs: 0,
  sayVerdict: false,
  timeoutMs: 420_000,
  timeoutMsg: 'no result within 7 minutes',
  stats: { seenMax: 0, events: {} },
  init: (c) => {
    c.lastIn = 0;
    c.turn = Math.random() * 6.28;
  },
  lobby: (s, c) => {
    if (s.settings.mode !== mode) c.send({ type: 'settings', mode });
    else if (s.players.filter((p) => p.bot).length < 2) c.send({ type: 'addBot' });
    else c.send({ type: 'start' });
  },
  onSnap: (m, _text, c, lead, stats) => {
    if (lead) {
      stats.seenMax = Math.max(stats.seenMax, m.bodies.length);
      for (const e of m.fx) stats.events[e[0]] = (stats.events[e[0]] ?? 0) + 1;
    }
    // wander: a new heading now and then, boost and action pressed at random
    const now = Date.now();
    if (now - c.lastIn < 100) return;
    c.lastIn = now;
    if (Math.random() < 0.08) c.turn = Math.random() * 6.28;
    c.send({
      type: 'in',
      x: Math.round(Math.cos(c.turn) * 100) / 100,
      y: Math.round(Math.sin(c.turn) * 100) / 100,
      b: Math.random() < 0.2 ? 1 : 0,
      a: Math.random() < 0.15 ? 1 : 0,
    });
  },
  report: (state, stats, secs) => {
    const r = state.result;
    console.log(`${r.mode}: ${r.winner} won (${r.why}) after ${(r.tookMs / 1000).toFixed(0)} s, ${r.catches.length} caught`);
    console.log(
      `snapshots: ${(stats.snaps / secs).toFixed(1)}/s, ${(stats.snapBytes / stats.snaps).toFixed(0)} bytes on average, ${stats.maxSnap} at most, ${(stats.snapBytes / secs / 1024).toFixed(1)} kB/s`,
    );
    console.log(`most bodies in one snapshot: ${stats.seenMax}; state messages: ${stats.states}; events: ${JSON.stringify(stats.events)}`);
  },
});
