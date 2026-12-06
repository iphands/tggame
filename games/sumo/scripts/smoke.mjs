// Drives a few socket players through a round against a running server, and reports what the wire
// carried. One round is enough to smoke the loop and the wire: a whole best-of-five of deliberately
// dumb players can stall to the 60 s backstop each and run for minutes. Match progression is
// covered by tests/game.test.ts, so this stops as soon as the first round is decided.
// Usage: node scripts/smoke.mjs [ws://localhost:8099] [players]
// Start a server on a private port first: PORT=8199 npx tsx server/src/index.ts
import { statsRun, wireLine } from '@tggame/base/smoke';

const RING = 600; // the middle of the ring, for when no rival is left

statsRun({
  defaultUrl: 'ws://localhost:8099',
  players: 3,
  done: (s) => !!s.roundResult, // the first decided round ends it, not the whole match
  timeoutMs: 120_000, // one round is at most MAX_ROUND_MS plus overhead; fail fast, not in five minutes
  timeoutMsg: 'timed out waiting for a round to be decided',
  init: (c) => {
    c.lastAim = 0;
    c.lastDash = 0;
  },
  onSnap: (m, _text, c) => {
    // steer at the nearest rival, and dash when it is close and ready
    const own = m.bodies.find((b) => b[0] === c.id);
    if (!own) return;
    const now = Date.now();
    if (now - c.lastAim >= 100) {
      c.lastAim = now;
      let best = null;
      let bd = Infinity;
      for (const b of m.bodies) {
        if (b[0] === c.id) continue;
        const d = Math.hypot(b[1] - own[1], b[2] - own[2]);
        if (d < bd) [bd, best] = [d, b];
      }
      c.send({ type: 'aim', x: best ? best[1] : RING, y: best ? best[2] : RING });
    }
    if (m.cd === 0 && own[8] === 1 && now - c.lastDash >= 2400 && Math.random() < 0.4) {
      c.lastDash = now;
      c.send({ type: 'dash' });
    }
  },
  report: (state, stats, secs) => {
    const r = state.roundResult;
    console.log(`round ${state.round} decided${r ? `, winner ${r.winner || '(none)'}` : ''}`);
    console.log(wireLine(stats, secs));
    console.log(`${stats.states} state messages`);
  },
  verdict: (state, stats, secs) => !!state.roundResult && stats.snaps / secs > 20,
});
