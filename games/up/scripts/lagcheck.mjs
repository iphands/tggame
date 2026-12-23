// The lag run for Purrpendicular: plays the real page (one player and bots) in a headless Chrome on
// a pretend slow line, and fails when our own cat was put right more than six times a minute (with
// stalls: by more than a cat's width, or cut at all). Usage, and what to start first: see
// base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18103/?lag=125&jitter=20' [seconds] [bots]
import { lagcheck } from '@tggame/base/lagcheck';

/** What the page knows; it works out the way up itself (`climb`), and this presses the keys. */
const LOOK = `(() => {
  const s = window.up?.look;
  if (!s) return null;
  const w = (window.__up ??= { best: 0 });
  w.best = Math.max(w.best, s.height);
  return { phase: s.phase, riding: s.riding, put: s.net.corrections, round: s.round, net: { ...s.net, best: w.best }, hold: [s.b & 1 && 'KeyA', s.b & 2 && 'KeyD', s.b & 4 && 'Space'].filter(Boolean) };
})()`;

await lagcheck({
  name: 'up',
  defaultAddress: 'http://localhost:18103/?lag=125&jitter=20',
  look: LOOK,
  pollMs: 12,
  again: /lobby/i,
  verdict: (seen, t) => {
    const stalls = /[?&]stall=/.test(t.address);
    const perMin = (stalls ? seen.net.big : seen.net.corrections) / Math.max(1 / 60, t.ridingSeconds / 60);
    const ok = perMin <= t.maxPerMin && seen.net.cuts === 0 && seen.net.best > 400;
    return { ok, why: `${stalls ? 'put right by more than a cat' : 'put right'} ${perMin.toFixed(1)} times a minute (limit ${t.maxPerMin}), cut ${seen.net.cuts} times, climbed to ${seen.net.best}` };
  },
});
