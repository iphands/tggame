// The lag run for Shove: steers a body among bots in a headless Chrome on a pretend slow line,
// and fails when the body was put back more than six times a minute. Usage, and what to start
// first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18099/?lag=125&jitter=20' [seconds] [bots]
//
// Environment: KNOCKBACK=middle (or momentum, sumo, blast) picks the host's rule in the lobby
// first, so a knockback mode can be judged on the slow line too.
import { lagcheck } from '@tggame/base/lagcheck';

/**
 * What the page knows, in one small object, and which way to head: at whatever rival is nearest
 * (the middle of the ring when none is left), with the keys that point that way held down, and a
 * dash now and then. Space dashes.
 */
const LOOK = `(() => {
  const p = window.shove;
  if (!p) return null;
  const phase = p.phase;
  const out = { phase, riding: p.riding, put: p.put, round: p.round, net: { ...p.net } };
  if (!out.riding) return out;
  const me = p.self;
  let tx = 0, ty = 0, bd = Infinity;
  for (const f of p.foes) {
    const d = Math.hypot(f.x - me.x, f.y - me.y);
    if (d < bd) [bd, tx, ty] = [d, f.x, f.y];
  }
  if (!p.foes.length) { tx = 0; ty = 0; }
  let dx = tx - me.x;
  let dy = ty - me.y;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d;
  dy /= d;
  const hold = [];
  if (dx < -0.3) hold.push('KeyA');
  if (dx > 0.3) hold.push('KeyD');
  if (dy < -0.3) hold.push('KeyW');
  if (dy > 0.3) hold.push('KeyS');
  out.hold = hold;
  out.tap = Math.random() < 0.05 ? ['Space'] : [];
  return out;
})()`;

// which rule to play under: the page joins first, so it is the host and the lobby is its to set
const mode = process.env.KNOCKBACK ?? '';

await lagcheck({
  name: 'sumo',
  defaultAddress: 'http://localhost:18099/?lag=125&jitter=20',
  look: LOOK,
  again: /rematch|again|another/i,
  setup: mode
    ? async (page) => {
        for (let i = 0; i < 10; i++) {
          if (await page.click(`(b) => b.dataset.kb === ${JSON.stringify(mode)}`)) return;
          await page.sleep(300); // the lobby takes a moment to come up
        }
        throw new Error(`lagcheck: no ${mode} button in the lobby`);
      }
    : undefined,
});
