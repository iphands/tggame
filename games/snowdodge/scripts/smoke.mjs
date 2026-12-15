// Drives a few socket players through a round against a running server, and reports what the wire
// carried. One round is enough to smoke the loop and the wire: the bots on the other side play it
// out, and the squeeze decides it if they do not. Match progression is covered by tests/game.test.ts.
// Usage: node scripts/smoke.mjs [ws://localhost:8100] [players]
// Start a server on a private port first: PORT=18100 npx tsx server/src/index.ts
import { statsRun, wireLine } from '@tggame/base/smoke';

statsRun({
  defaultUrl: 'ws://localhost:8100',
  players: 3,
  done: (s) => !!s.roundResult, // the first decided round ends it, not the whole match
  timeoutMs: 180_000,
  timeoutMsg: 'timed out waiting for a round to be decided',
  init: (c) => {
    c.lastIn = 0;
    c.winding = 0;
  },
  onSnap: (m, _text, c) => {
    const own = m.bodies.find((b) => b[0] === c.id);
    if (!own || !m.me) return;
    const now = Date.now();
    const team = own[3] & 1;
    // wander a little now and then, else stand still to pack a snowball
    if (now - c.lastIn >= 700) {
      c.lastIn = now;
      const go = Math.random() < 0.4;
      const a = Math.random() * Math.PI * 2;
      c.send({ type: 'in', x: go ? Math.round(Math.cos(a) * 100) / 100 : 0, y: go ? Math.round(Math.sin(a) * 100) / 100 : 0 });
    }
    // with a ball: wind up, then throw at the nearest of the other side
    if (m.cd === 0 && m.me.f & 4) {
      if (!c.winding) {
        c.winding = now;
        c.send({ type: 'wind' });
      } else if (now - c.winding > 300) {
        c.winding = 0;
        let best = null;
        let bd = Infinity;
        for (const b of m.bodies) {
          if ((b[3] & 1) === team || b[3] & 2) continue;
          const d = Math.hypot(b[1] - own[1], b[2] - own[2]);
          if (d < bd) [bd, best] = [d, b];
        }
        if (best) c.send({ type: 'throw', x: best[1], y: best[2] });
      }
    }
  },
  report: (state, stats, secs) => {
    const r = state.roundResult;
    console.log(`round ${state.round} decided${r ? `, ${r.winner < 0 ? 'nobody' : r.winner === 0 ? 'Frost' : 'Ember'} (${r.why})` : ''}`);
    console.log(wireLine(stats, secs));
    console.log(`${stats.states} state messages`);
  },
  verdict: (state, stats, secs) => !!state.roundResult && stats.snaps / secs > 20,
});
