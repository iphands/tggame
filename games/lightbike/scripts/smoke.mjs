// Drives a few socket players through a short match against a running server, and reports what the
// wire carried. Usage: node scripts/smoke.mjs [ws://localhost:8196] [players]
// Start a server on a private port first: PORT=8196 npx tsx server/src/index.ts
import { statsRun } from '@tggame/base/smoke';

statsRun({
  defaultUrl: 'ws://localhost:8196',
  players: 3,
  stats: { arenas: 0, arenaBytes: 0, crashes: 0, corners: 0 },
  init: (c) => {
    c.lastTurn = 0;
  },
  // a short, spicy match: settings before the first bot, then start
  lobby: (s, c) => {
    if (!s.players.some((p) => p.bot)) c.send({ type: 'addBot' });
    else if (s.settings.length !== 'short') c.send({ type: 'settings', length: 'short', pace: 'spicy' });
    else c.send({ type: 'start' });
  },
  onMessage: (m, text, c, lead, stats) => {
    if (m.type === 'arena' && lead) {
      stats.arenas++;
      stats.arenaBytes += text.length;
      console.log(`round ${stats.arenas}: ${m.name}, ${m.w}x${m.h}, ${m.trails.length} bikes, ${text.length} bytes`);
    }
  },
  onSnap: (m, _text, c, lead, stats) => {
    if (lead) {
      for (const fx of m.fx) {
        if (fx[0] === 'x') stats.crashes++;
        if (fx[0] === 'c') stats.corners++;
      }
    }
    // ride like somebody who has never seen a bike: a turn every so often, a boost now and then
    const bike = m.bikes.find((b) => b[0] === c.id);
    const now = Date.now();
    if (!bike || m.go !== undefined || now - c.lastTurn < 350 + Math.random() * 900) return;
    c.lastTurn = now;
    c.send({ type: 'turn', d: (bike[3] + (Math.random() < 0.5 ? 1 : 3)) % 4, at: bike[7] + 1 });
    if (Math.random() < 0.2) c.send({ type: 'boost', on: Math.random() < 0.5 });
    if (Math.random() < 0.05) c.send({ type: 'bust' });
  },
  report: (state, stats, secs) => {
    const r = state.result;
    const name = (id) => state.players.find((p) => p.id === id)?.name ?? '?';
    console.log(`winner ${r.winner ? name(r.winner) : 'nobody'} after ${r.rounds} rounds: ${r.stats.map((s) => `${name(s.id)} ${s.score}`).join(', ')}`);
    console.log(`${stats.crashes} crashes, ${stats.corners} corners`);
    console.log(
      `${stats.snaps} snapshots in ${secs.toFixed(1)} s (rounds and the pauses between them); mean ${Math.round(stats.snapBytes / stats.snaps)} bytes, largest ${stats.maxSnap}; ` +
        `${stats.arenas} floors, mean ${Math.round(stats.arenaBytes / stats.arenas)} bytes; ${stats.states} state messages`,
    );
  },
  verdict: (state, stats) => {
    const r = state.result;
    return r.rounds >= 1 && stats.crashes >= stats.players && stats.snaps > 100;
  },
});
