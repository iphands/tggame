// The lag run for Midnight Snack: plays the real page (one player and bots) in a headless Chrome on
// a pretend slow line, and fails when our own mouse was put right more than six times a minute
// (with stalls: by more than two mice's width, or cut at all). Carrying something together with
// others is a guess at what they do next: those are counted apart (`shared`) and not judged. Usage,
// and what to start first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18102/?lag=125&jitter=20' [seconds] [bots]
//
// 60 seconds is most of the first night; 330 is three of them.
import { lagcheck } from '@tggame/base/lagcheck';

/** What the page knows, and what to do: the page works out what a sensible mouse would (`aim`), and this presses the keys. */
const LOOK = `(() => {
  const p = window.snack;
  if (!p) return null;
  const out = { phase: p.phase, riding: p.riding, put: p.net.put, round: p.round, net: { ...p.net } };
  if (!out.riding) return out;
  const w = (window.__ms ??= { at: 0, did: {} });
  const { dx, dy, press, what } = p.aim;
  w.did[what] = 1;
  out.net.did = Object.keys(w.did).join('+');
  const d = Math.hypot(dx, dy);
  out.hold = [];
  if (d > 1) {
    if (dx / d < -0.38) out.hold.push('KeyA');
    if (dx / d > 0.38) out.hold.push('KeyD');
    if (dy / d < -0.38) out.hold.push('KeyW');
    if (dy / d > 0.38) out.hold.push('KeyS');
  }
  if (press && Date.now() - w.at > 600) {
    w.at = Date.now();
    out.tap = ['Space'];
  }
  return out;
})()`;

await lagcheck({
  name: 'snack',
  defaultAddress: 'http://localhost:18102/?lag=125&jitter=20',
  look: LOOK,
  verdict: (seen, t) => {
    const stalls = /[?&]stall=/.test(t.address);
    const perMin = (stalls ? seen.net.big : seen.net.put) / Math.max(1 / 60, t.ridingSeconds / 60);
    const ok = perMin <= t.maxPerMin && (!stalls || seen.net.cuts === 0);
    return { ok, why: `${stalls ? 'put right by more than two mice' : 'put right'} ${perMin.toFixed(1)} times a minute (limit ${t.maxPerMin}), cut ${seen.net.cuts} times` };
  },
});
