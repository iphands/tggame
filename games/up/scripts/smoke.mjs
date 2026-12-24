// Drives a few socket players and a bot through a round against a running server, and reports what
// the wire carried. Usage: node scripts/smoke.mjs [ws://localhost:8103] [players]
// Start a server on a private port first: PORT=18103 npx tsx server/src/index.ts
import { statsRun, wireLine } from '@tggame/base/smoke';

statsRun({
  defaultUrl: 'ws://localhost:8103',
  players: 3,
  done: (s) => s.tops.length > 0, // (the rest would hop about until time is up)
  timeoutMs: 170_000,
  timeoutMsg: 'timed out waiting for somebody to reach the top',
  init: (c) => {
    c.at = 0;
  },
  // the bot knows the way up
  lobby: (s, c) => c.send({ type: s.players.some((p) => p.bot) ? 'start' : 'addBot' }),
  // the rest hop about
  onSnap: (m, _text, c) => {
    const now = Date.now();
    if (!m.me || now - c.at < 250) return;
    c.at = now;
    c.send(Math.random() < 0.1 ? { type: 'drop' } : { type: 'in', b: Math.floor(Math.random() * 8) });
  },
  report: (state, stats, secs) => {
    console.log(`${state.players.find((p) => p.id === state.tops[0])?.name ?? 'nobody'} at the top after ${Math.round(secs)} s`);
    console.log(wireLine(stats, secs));
  },
  verdict: (state, stats, secs) => state.tops.length > 0 && stats.snaps / secs > 20,
});
