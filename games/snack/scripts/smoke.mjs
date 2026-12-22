// Drives a few socket players through a night against a running server, and reports what the wire
// carried. Usage: node scripts/smoke.mjs [ws://localhost:8102] [players]
// Start a server on a private port first: PORT=18102 npx tsx server/src/index.ts
import { statsRun, wireLine } from '@tggame/base/smoke';

statsRun({
  defaultUrl: 'ws://localhost:8102',
  players: 3,
  done: (s) => !!s.nightResult,
  timeoutMs: 130_000,
  timeoutMsg: 'timed out waiting for a night to end',
  init: (c) => {
    c.at = 0;
  },
  // light sleepers, so the night is soon over
  lobby: (s, c) => {
    if (s.settings.level !== 'high') c.send({ type: 'settings', nights: 3, level: 'high' });
    else c.send({ type: s.players.some((p) => p.bot) ? 'start' : 'addBot' });
  },
  // they scurry about and take hold of whatever is near; then run to and fro over the squeaky
  // board by the dog bed until somebody wakes
  onSnap: (m, _text, c) => {
    const now = Date.now();
    if (!m.me || m.cd > 0) return;
    c.from ??= now;
    const wild = now - c.from < 12_000;
    if (now - c.at < (wild ? 500 : 100)) return;
    c.at = now;
    const { x, y, hold } = m.me;
    if (!wild) {
      if (hold >= 0) c.send({ type: 'drop' });
      if (Math.abs(x - 420) > 90) c.way = Math.sign(420 - x);
      const dy = Math.max(-1, Math.min(1, (700 - y) / 60));
      c.send({ type: 'in', x: c.way ?? 1, y: Math.round(dy * 100) / 100 });
      return;
    }
    const a = Math.random() * Math.PI * 2;
    c.send({ type: 'in', x: Math.round(Math.cos(a) * 100) / 100, y: Math.round(Math.sin(a) * 100) / 100 });
    const i = m.items.findIndex(([ix, iy, slot]) => slot < 0 && Math.hypot(ix - x, iy - y) < 80);
    if (hold >= 0 ? Math.random() < 0.2 : i >= 0) c.send(hold >= 0 ? { type: 'drop' } : { type: 'grab', i });
  },
  report: (state, stats, secs) => {
    const r = state.nightResult;
    console.log(`night ${state.night} of ${state.nights}: ${r?.how}, ${r?.peak}% at the loudest, ${Math.round((r?.leftMs ?? 0) / 1000)} s left`);
    console.log(wireLine(stats, secs));
  },
  verdict: (state, stats, secs) => !!state.nightResult && stats.snaps / secs > 20,
});
