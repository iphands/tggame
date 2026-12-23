// The lag run for Lightbikes: steers a bike among bots in a headless Chrome on a pretend slow
// line, and fails when the bike was put back more than six times a minute. Usage, and what to
// start first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18096/?lag=125&jitter=20' [seconds] [bots]
import { lagcheck } from '@tggame/base/lagcheck';

/**
 * What the page knows, in one small object, and which way to turn if at all: away from whatever
 * is a few cells ahead (toward the longer run), and now and then for no reason, as people do.
 * Q and E turn left and right; the arrow straight back, held for a moment now and then, brakes
 * (the window is wide, so the floor lies as it is).
 */
const LOOK = `(() => {
  const p = window.lightbikes && window.lightbikes.pred;
  if (!p) return null;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const me = p.own;
  const phase = document.body.dataset.phase;
  const out = { phase, riding: !!me && phase === 'play', put: p.net.corrections, net: { ...p.net }, round: p.seq, tap: [], hold: [] };
  if (!out.riding) return out;
  const free = (d) => {
    let n = 0, x = me.x, y = me.y;
    for (; n < 30; n++) {
      x += DX[d]; y += DY[d];
      if (x < 1 || y < 1 || x >= p.w - 1 || y >= p.h - 1 || (p.cells && p.cells[y * p.w + x])) break;
    }
    return n;
  };
  const d = me.queue.length ? me.queue[me.queue.length - 1].d : me.dir;
  const ahead = free(d), right = free((d + 1) % 4), left = free((d + 3) % 4);
  if ((ahead < 6 && Math.max(left, right) > ahead) || (Math.random() < 0.03 && Math.max(left, right) > 8)) out.tap = [right >= left ? 'KeyE' : 'KeyQ'];
  const now = performance.now(), b = (window.__brake ??= { until: 0, key: '' });
  if (now > b.until && Math.random() < 0.02) Object.assign(b, { until: now + 80 + Math.random() * 500, key: ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'][d] });
  if (now < b.until) out.hold = [b.key];
  return out;
})()`;

await lagcheck({ name: 'lightbike', defaultAddress: 'http://localhost:18096/?lag=125&jitter=20', look: LOOK });
