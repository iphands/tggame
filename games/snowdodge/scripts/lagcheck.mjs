// The lag run for Snow Dodge: plays one side of a snowball fight among bots in a headless Chrome
// on a pretend slow line, and fails when the kid was put back more than six times a minute (with
// stalls: by more than a body's width), or when a catch made in time on this screen was judged a
// hit by the server. Usage, and what to
// start first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18100/?lag=125&jitter=20' [seconds] [bots]
import { lagcheck } from '@tggame/base/lagcheck';

/**
 * What the page knows, in one small object, and what to do: get out from under a ball coming down
 * on us (or now and then stand and catch it), stand still to pack a snowball, then wander a
 * little and throw it at the nearest of the other side. The keys are turned the way the page
 * turns the court; the throw goes through the same commands a finger makes.
 */
const LOOK = `(() => {
  const p = window.snowdodge;
  if (!p) return null;
  const out = { phase: p.phase, riding: p.riding, put: p.put, round: p.round, net: { ...p.net, ...p.tally } };
  const me = p.self;
  if (!out.riding || !me) return out;
  const w = (window.__sd ??= { until: 0, dx: 0, dy: 0, throwing: 0, catching: 0 });
  const now = Date.now();
  let dx = 0, dy = 0;
  const near = me.jailed ? null : p.threats
    .filter((t) => t.ms > -40 && Math.hypot(t.x - me.x, t.y - me.y) < 105)
    .sort((a, b) => a.ms - b.ms)[0];
  if (near) {
    if (now < w.catching || (near.ms < 220 && near.ms > 60 && me.catchWait <= 0 && Math.random() < 0.3)) {
      if (now >= w.catching) out.tap = ['Space'];
      w.catching = now + 350;
    } else {
      dx = me.x - near.x;
      dy = me.y - near.y;
      if (Math.hypot(dx, dy) < 5) dy = me.y > 0 ? -1 : 1;
      if (near.ms < 260 && Math.random() < 0.3) out.tap = ['ShiftLeft'];
    }
  } else if (me.ball) {
    if (now > w.until) {
      const a = Math.random() * Math.PI * 2;
      [w.dx, w.dy, w.until] = [Math.cos(a), Math.sin(a), now + 500 + Math.random() * 900];
    }
    [dx, dy] = [w.dx, w.dy];
    if (me.live && now > w.throwing) {
      let best = null, bd = Infinity;
      for (const f of p.foes) {
        const d = Math.hypot(f.x - me.x, f.y - me.y);
        if (d < bd) [bd, best] = [d, f];
      }
      if (best) {
        p.throwAt(best.x + (Math.random() - 0.5) * 80, best.y + (Math.random() - 0.5) * 80, 150 + Math.random() * 450);
        w.throwing = now + 1400;
      }
    }
  }
  out.hold = dx || dy ? p.keys(dx, dy) : [];
  return out;
})()`;

await lagcheck({
  name: 'snowdodge',
  defaultAddress: 'http://localhost:18100/?lag=125&jitter=20',
  look: LOOK,
  again: /rematch|again|another/i,
  // On a steady line the kid should never be put right at all. A stall holds a change of the stick
  // back by up to its length, and that is put right when it lands, eased: there only the ones the
  // eye catches count (more than a body's width), and a cut is never all right (Hilder Beast's
  // rule). On any line, a catch made in time here must be a catch on the server.
  verdict: (seen, t) => {
    const missed = seen.net?.missedCatch ?? 0;
    if (missed > 0) return { ok: false, why: `${missed} catch(es) made in time here were judged hits` };
    const stalls = /[?&]stall=/.test(t.address);
    const n = stalls ? seen.net.big : seen.net.put ?? seen.put;
    const perMin = n / Math.max(1 / 60, t.ridingSeconds / 60);
    const ok = perMin <= t.maxPerMin && (!stalls || seen.net.cuts === 0);
    return { ok, why: `${stalls ? 'put right by more than a body' : 'put right'} ${perMin.toFixed(1)} times a minute (limit ${t.maxPerMin}), cut ${seen.net.cuts} times` };
  },
});
