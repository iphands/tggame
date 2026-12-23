// Drives a few socket players through a course against a running server, and reports what the
// wire carried. Usage: node scripts/smoke.mjs [ws://localhost:8195] [players] [courses]
// Start a server on a private port first: PORT=8195 npx tsx server/src/index.ts
import { statsRun, wireLine } from '@tggame/base/smoke';

const courses = Number(process.argv[4] ?? 2);
/** A piece of this radius or smaller is worth eating (EAT: the hole has to reach it). */
const R = [10, 18, 28, 38, 49, 62, 76];
const EAT = 0.9;

statsRun({
  defaultUrl: 'ws://localhost:8195',
  players: 3,
  timeoutMs: 240_000,
  stats: { courseBytes: 0 },
  init: (c) => {
    c.foods = new Map();
    c.lastAim = 0;
  },
  // the course is cleared when the last one is, not only at the finale
  done: (s) => s.phase === 'finale' || (s.phase === 'cleared' && s.cleared.no >= courses),
  onMessage: (m, text, c, lead, stats) => {
    if (m.type !== 'course') return;
    c.foods = new Map(m.foods.map(([id, tier, x, y]) => [id, { tier, x, y }]));
    if (lead) {
      stats.courseBytes = text.length;
      console.log(`course ${m.no}: table ${m.w}x${m.h}, ${m.foods.length} pieces, ${text.length} bytes`);
    }
  },
  onSnap: (m, _text, c) => {
    // the food that moved, and what just happened to the rest
    for (const [id, x, y] of m.foods) {
      const f = c.foods.get(id);
      if (f) Object.assign(f, { x, y });
    }
    for (const fx of m.fx) {
      if (fx[0] === 'r') c.foods.set(fx[1], { tier: fx[4], x: fx[2], y: fx[3] });
      else c.foods.delete(fx[1]);
    }
    // steer at the nearest piece this hole can eat
    const hole = m.holes.find((h) => h[0] === c.id);
    const now = Date.now();
    if (!hole || now - c.lastAim < 100) return;
    c.lastAim = now;
    let best = null;
    let bd = Infinity;
    for (const f of c.foods.values()) {
      if (R[f.tier] > hole[3] * EAT) continue;
      const d = Math.hypot(f.x - hole[1], f.y - hole[2]);
      if (d < bd) [bd, best] = [d, f];
    }
    if (best) c.send({ type: 'aim', x: best.x, y: best.y });
  },
  report: (state, stats, secs) => {
    console.log(`phase ${state.phase}, stars ${JSON.stringify(state.stars)}${state.result ? `, result ${JSON.stringify(state.result)}` : ''}`);
    console.log(wireLine(stats, secs));
    console.log(`${stats.states} state messages`);
  },
  verdict: (state, stats, secs) => state.stars.length >= 1 && stats.snaps / secs > 20,
});
