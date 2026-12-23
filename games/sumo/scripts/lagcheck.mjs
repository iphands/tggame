// The lag run for Shove: steers a body among bots in a headless Chrome on a pretend slow line,
// and fails when the body was put back more than six times a minute. Usage, and what to start
// first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18099/?lag=125&jitter=20' [seconds] [bots]
import { lagcheck } from '@tggame/base/lagcheck';

/**
 * What the page knows, in one small object, and which way to head, with the keys that point that way
 * held down. It plays the sumo rule: back to the middle of the ring (600, 600: half of `ARENA`), and
 * from there at the nearest rival, with a dash now and then (Space). It steers through the countdown
 * as well, when the bots already take the middle: a body still out by the rim at the start is gone
 * within a second, and a run needs one to watch.
 */
const LOOK = `(() => {
  const p = window.shove;
  if (!p) return null;
  const phase = p.phase;
  const out = { phase, riding: p.riding, put: p.put, round: p.round, net: { ...p.net } };
  if (!out.riding && phase !== 'countdown') return out;
  const me = p.self;
  const mid = (o) => Math.hypot(o.x - 600, o.y - 600);
  let foe = null, bd = Infinity;
  for (const f of p.foes) {
    const d = Math.hypot(f.x - me.x, f.y - me.y);
    if (d < bd) [bd, foe] = [d, f];
  }
  const charge = foe && mid(me) < p.ringR * 0.35 && mid(me) < mid(foe);
  const to = charge ? foe : { x: 600, y: 600 };
  let dx = to.x - me.x;
  let dy = to.y - me.y;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d;
  dy /= d;
  const hold = [];
  if (dx < -0.3) hold.push('KeyA');
  if (dx > 0.3) hold.push('KeyD');
  if (dy < -0.3) hold.push('KeyW');
  if (dy > 0.3) hold.push('KeyS');
  out.hold = hold;
  out.tap = charge && Math.random() < 0.05 ? ['Space'] : [];
  return out;
})()`;

await lagcheck({
  name: 'sumo',
  defaultAddress: 'http://localhost:18099/?lag=125&jitter=20',
  look: LOOK,
  again: /rematch|again|another/i,
});
