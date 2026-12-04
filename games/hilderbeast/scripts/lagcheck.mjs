// The lag run for Hilder Beast: walks a body round the house in a headless Chrome on a pretend
// slow line, from pill to pill, with a boost and a dash now and then, and fails when the body was
// put right too often. Usage, and what to start first: see base/scripts/lagcheck.mjs.
//
//   node scripts/lagcheck.mjs 'http://localhost:18097/?lag=125&jitter=20' [seconds] [bots]
import { lagcheck } from '@tggame/base/lagcheck';

/**
 * What the page knows, and which keys to hold: the way to the next pill of a tour, found square by
 * square (a breadth-first walk from the pill over the map both sides share). Now and then it
 * picks another pill, so there are real turns, and taps the two buttons.
 */
const LOOK = `(() => {
  const H = window.hilderbeast;
  if (!H) return null;
  const s = H.store.state, own = H.live.own, phase = document.body.dataset.phase;
  const out = { phase, riding: phase === 'play' && own.ready && H.live.hold <= 0, put: H.pred.net.corrections, round: s && s.round ? s.round.seq : -1,
    net: { leadMs: Math.round(H.pred.leadMs), late: H.pred.late, ...H.pred.net }, hold: [], tap: [] };
  if (!out.riding) return out;
  const map = H.MAPS[s.round.map], T = 40;
  // a new round may be in another house: start the tour over
  if (!H.tour || H.tour.round !== out.round) H.tour = { round: out.round, pill: 0, at: 0, field: null };
  const k = H.tour;
  const c = Math.floor(own.x / T), r = Math.floor(own.y / T);
  const goal = map.pills[k.pill];
  if (!k.field || Math.hypot(goal.x - own.x, goal.y - own.y) < 30 || performance.now() - k.at > 9000) {
    // on to another pill: the next but one, so the way there crosses the house
    k.pill = (k.pill + 1 + Math.floor(Math.random() * 3)) % map.pills.length;
    k.at = performance.now();
    const g = map.pills[k.pill], field = new Uint16Array(map.cols * map.lines).fill(65535), queue = [];
    const start = Math.floor(g.y / T) * map.cols + Math.floor(g.x / T);
    field[start] = 0; queue.push(start);
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i], qc = at % map.cols, qr = (at - qc) / map.cols;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = qc + dc, nr = qr + dr, n = nr * map.cols + nc;
        if (H.wallAt(map, nc, nr) || field[n] !== 65535) continue;
        field[n] = field[at] + 1; queue.push(n);
      }
    }
    k.field = field;
  }
  // toward the middle of whichever neighbouring square is nearer the pill
  let best = k.field[r * map.cols + c], gx = map.pills[k.pill].x, gy = map.pills[k.pill].y;
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nc = c + dc, nr = r + dr;
    if (H.wallAt(map, nc, nr)) continue;
    const d = k.field[nr * map.cols + nc];
    if (d < best) { best = d; gx = (nc + 0.5) * T; gy = (nr + 0.5) * T; }
  }
  const dx = gx - own.x, dy = gy - own.y;
  if (dx > 6) out.hold.push('KeyD'); else if (dx < -6) out.hold.push('KeyA');
  if (dy > 6) out.hold.push('KeyS'); else if (dy < -6) out.hold.push('KeyW');
  if (Math.random() < 0.006) out.tap.push('Space');
  if (Math.random() < 0.006) out.tap.push('KeyE');
  return out;
})()`;

await lagcheck({
  name: 'hilderbeast',
  defaultAddress: 'http://localhost:18097/?lag=125&jitter=20',
  look: LOOK,
  // On a steady line the body should never be put right at all. A stall holds a change of the
  // stick back by up to its length, and that is put right when it lands, eased: there only the
  // ones the eye catches count (more than a body's width), and a cut is never all right.
  verdict: (seen, t) => {
    const stalls = /[?&]stall=/.test(t.address);
    const n = stalls ? seen.net.big : seen.net.corrections;
    const perMin = n / Math.max(1 / 60, t.ridingSeconds / 60);
    const ok = perMin <= t.maxPerMin && (!stalls || seen.net.cuts === 0);
    return { ok, why: `${stalls ? 'put right by more than a body' : 'put right'} ${perMin.toFixed(1)} times a minute (limit ${t.maxPerMin}), cut ${seen.net.cuts} times` };
  },
});
