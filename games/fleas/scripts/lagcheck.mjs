// The lag run for Fleas!: plays the cat, the dog and a flea in turn (one player and bots) in a
// headless Chrome on a pretend slow line, and fails when our own body was put right more than six
// times a minute (with stalls: by more than a body's width, or cut at all). Being knocked off is news, not a wrong guess, and is not counted. Usage, and
// what to start first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18101/?lag=125&jitter=20' [seconds] [bots]
//
// 200 seconds is all three rounds.
import { lagcheck } from '@tggame/base/lagcheck';

/**
 * What the page knows, and what to do. A flea drinks until its patch is dry, crawls on, runs from
 * a red ring and holds on in a yellow one, and jumps back on when it is off. An animal walks at
 * its friend and grooms, scratches now and then, and wanders off so as to come at them again.
 */
const LOOK = `(() => {
  const p = window.fleas;
  if (!p) return null;
  const out = { phase: p.phase, riding: p.riding, put: p.net.put, round: p.round, net: { ...p.net } };
  const o = p.own;
  if (!out.riding || !o || !p.me) return out;
  const w = (window.__fl ??= { until: 0, dx: 0, dy: 0, roles: {} });
  w.roles[o.r === 'pet' ? (o.kind ? 'dog' : 'cat') : 'flea'] = 1;
  out.net.roles = Object.keys(w.roles).join('+');
  const now = Date.now();
  const keys = (dx, dy) => {
    const k = [];
    const d = Math.hypot(dx, dy) || 1;
    if (dx / d < -0.38) k.push('KeyA');
    if (dx / d > 0.38) k.push('KeyD');
    if (dy / d < -0.38) k.push('KeyW');
    if (dy / d > 0.38) k.push('KeyS');
    return k;
  };
  const wander = (ms) => {
    if (now > w.until) {
      const a = Math.random() * Math.PI * 2;
      [w.dx, w.dy, w.until] = [Math.cos(a), Math.sin(a), now + ms * (0.6 + Math.random())];
    }
    return keys(w.dx, w.dy);
  };
  const me = p.me;
  if (o.r === 'pet') {
    const f = p.places[1 - o.kind];
    if (Math.random() < 0.01) out.tap = ['KeyE'];
    if (p.help === 'groom' && now > w.until) {
      if (Math.random() < 0.02) wander(900);
      out.hold = ['Space'];
    } else out.hold = now < w.until ? wander(900) : keys(f.x - me.x, f.y - me.y);
    return out;
  }
  if (o.on === 0) {
    const f = p.places.slice().sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    out.hold = keys(f.x - me.x, f.y - me.y);
    if (o.wait <= 0) out.tap = ['KeyE'];
    return out;
  }
  if (/RUN/.test(p.hint)) out.hold = wander(600);
  else if (/HOLD|Holding/.test(p.hint)) out.hold = [];
  else if (/JUMP/.test(p.hint)) out.tap = ['KeyE'];
  else if (p.dry || now < w.until) {
    out.hold = wander(500);
    if (Math.random() < 0.02) out.tap = ['KeyE'];
  } else out.hold = ['Space'];
  return out;
})()`;

await lagcheck({
  name: 'fleas',
  defaultAddress: 'http://localhost:18101/?lag=125&jitter=20',
  look: LOOK,
  // On a steady line nothing should be put right at all. A stall holds a change of the stick for
  // longer than any lead covers, so a small putting right is owed there; a big one is not.
  verdict: (seen, t) => {
    const stalls = /[?&]stall=/.test(t.address);
    const perMin = (stalls ? seen.net.big : seen.net.put) / Math.max(1 / 60, t.ridingSeconds / 60);
    const ok = perMin <= t.maxPerMin && (!stalls || seen.net.cuts === 0);
    return { ok, why: `${stalls ? 'put right by more than a body' : 'put right'} ${perMin.toFixed(1)} times a minute (limit ${t.maxPerMin}), cut ${seen.net.cuts} times` };
  },
});
