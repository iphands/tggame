// The lag run for Slurp: steers a hole at the nearest bite among bots in a headless Chrome on a
// pretend slow line, and fails when the hole was put back (jumped to where the server has it) more
// than six times a minute. Usage, and what to start first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18095/?lag=125&jitter=20' [seconds] [bots]
//
// `GL=1` in front plays the page's WebGL drawing; `SHOT=file.png` takes a picture a few seconds in.
import { lagcheck } from '@tggame/base/lagcheck';

/** What the page knows, in one small object, and which keys head for the nearest bite our hole can swallow. */
const LOOK = `(() => {
  const p = window.slurp;
  if (!p) return null;
  const out = { phase: p.phase, riding: p.riding, put: p.put, round: p.round, net: { ...p.net } };
  if (!out.riding) return out;
  const me = p.self;
  const to = p.food;
  const hold = [];
  if (to) {
    const dx = to.x - me.x;
    const dy = to.y - me.y;
    const d = Math.hypot(dx, dy) || 1;
    if (dx / d < -0.3) hold.push('KeyA');
    if (dx / d > 0.3) hold.push('KeyD');
    if (dy / d < -0.3) hold.push('KeyW');
    if (dy / d > 0.3) hold.push('KeyS');
  }
  out.hold = hold;
  out.tap = Math.random() < 0.02 ? ['Space'] : [];
  return out;
})()`;

await lagcheck({
  name: 'slurp',
  defaultAddress: 'http://localhost:18095/?lag=125&jitter=20',
  look: LOOK,
  again: /again|another|next/i,
});
